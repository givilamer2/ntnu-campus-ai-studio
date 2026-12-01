import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { CampusDatabase } from './server/db.ts';
import { AuthService } from './server/auth.ts';
import { registerApi } from './server/api.ts';
import { ChangeFeed } from './server/realtime.ts';
import { readGoogleConfig, registerGoogleOAuth } from './server/google-oauth.ts';
import { readAppleConfig, registerAppleOAuth } from './server/apple-oauth.ts';
import { isMailConfigured, Mailer, readMailConfig } from './server/mailer.ts';
import { clientAddress, RateLimiter } from './server/rate-limit.ts';
import { PlayerRelay } from './server/player-relay.ts';
import { BackupService } from './server/backups.ts';
import { NpcAiService } from './server/npc-ai.ts';
import { NpcPlanDirector } from './server/npc-plan.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = IS_PROD
  ? Number(process.env.PORT) || 3000
  : Number(process.env.DEFAULT_APP_PORT) || 3000;

const npcAi = new NpcAiService();
const npcPlanDirector = new NpcPlanDirector(npcAi);

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

function readCampusNumber(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function readNpcConversationInput(body: Record<string, unknown>) {
  const speaker = (body.speaker && typeof body.speaker === 'object' ? body.speaker : {}) as Record<string, unknown>;
  const bystander = (body.bystander && typeof body.bystander === 'object' ? body.bystander : null) as Record<string, unknown> | null;
  const history = Array.isArray(body.history)
    ? body.history.slice(-4).map((item) => {
        const h = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          who: cleanStr(h.who, 40, 'Student'),
          text: cleanStr(h.text, 180),
        };
      }).filter((h) => h.text)
    : [];
  return {
    speaker: {
      id: cleanStr(speaker.id, 48),
      name: cleanStr(speaker.name, 60, 'Astrid'),
      role: cleanStr(speaker.role, 60, 'Student'),
      age: Math.round(readCampusNumber(speaker.age, 22, 18, 90)),
      mbti: cleanStr(speaker.mbti, 8, 'ENFJ'),
      mbtiVoice: cleanStr(speaker.mbtiVoice, 140),
      mood: cleanStr(speaker.mood, 24, 'Lykkelig'),
      lifeGoal: cleanStr(speaker.lifeGoalEn, 140),
      backstory: cleanStr(speaker.backstoryEn ?? speaker.backstory, 260),
      quirk: cleanStr(speaker.quirk, 140),
      hometown: cleanStr(speaker.hometown, 60),
      dialect: cleanStr(speaker.dialect, 60),
      lifeDetail: cleanStr(speaker.lifeDetail, 140),
      signatureTopic: cleanStr(speaker.signatureTopic, 100),
      recentMemories: Array.isArray(speaker.recentMemories)
        ? speaker.recentMemories.slice(0, 4).map((m) => cleanStr(m, 110)).filter(Boolean)
        : [],
    },
    partnerName: cleanStr(body.partnerName, 60, 'Student'),
    playerMessage: cleanStr(body.playerMessage, 180, 'Hei!'),
    bystander: bystander
      ? { name: cleanStr(bystander.name, 50, 'Student'), role: cleanStr(bystander.role, 40, 'Student') }
      : null,
    history,
    romanceTier: cleanStr(body.romanceTier, 24, 'Stranger'),
    weather: cleanStr(body.weather, 24, 'sun'),
    simTimeLabel: cleanStr(body.simTimeLabel, 12, '10:30'),
  };
}

async function startServer() {
  const app = express();
  npcPlanDirector.start();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));
  // Apple posts its OAuth callback as application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: false, limit: '16kb' }));

  // Local backend: SQLite storage, our own auth, and a realtime change feed.
  // This replaces Firebase entirely; nothing here talks to Google except the
  // optional OAuth handlers and NPC dialogue.
  const dataDir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const database = new CampusDatabase(path.join(dataDir, 'campus.sqlite'));
  const adminEmails = (process.env.ADMIN_EMAILS || 'givilamer2@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const authService = new AuthService(database, adminEmails);

  // Migrate moderation written by the old client-only admin panel. Those writes
  // only created documents; the authoritative users/bans tables are now the
  // source of truth, so replay them once at startup.
  for (const role of database.queryDocs('campus_roles')) {
    if (role.data.role === 'admin' && typeof role.data.uid === 'string') {
      database.setUserAdmin(role.data.uid, true);
    }
  }
  for (const ban of database.queryDocs('campus_bans')) {
    if (typeof ban.data.uid === 'string') {
      database.banUser(
        ban.data.uid,
        typeof ban.data.reason === 'string' ? ban.data.reason : 'Campus rules violation',
        typeof ban.data.bannedBy === 'string' ? ban.data.bannedBy : 'legacy-admin',
      );
    }
  }

  const changeFeed = new ChangeFeed();
  const limiter = new RateLimiter();
  const mailer = new Mailer(readMailConfig());
  const publicOrigin = (
    process.env.PUBLIC_ORIGIN?.trim() || `http://localhost:${PORT}`
  ).replace(/\/+$/, '');
  const exposeDevLinks =
    !IS_PROD || process.env.ALLOW_DEV_AUTH_LINKS === '1';

  const backupService = new BackupService(database, {
    dataDir,
    intervalHours: Number(process.env.BACKUP_INTERVAL_HOURS) || 24,
    retentionDays: Number(process.env.BACKUP_RETENTION_DAYS) || 7,
    runOnStart: process.env.BACKUP_RUN_ON_START !== '0',
  });

  registerApi(app, database, authService, changeFeed, {
    mailer,
    publicOrigin,
    exposeDevLinks,
    limiter,
    onBackup: () => backupService.runOnce(),
    onAdminMovePlayer: (playerId, x, z) => playerRelay?.teleport(playerId, x, z),
  });

  const googleConfig = readGoogleConfig();
  const appleConfig = readAppleConfig();
  if (googleConfig) registerGoogleOAuth(app, authService, googleConfig);
  if (appleConfig) registerAppleOAuth(app, authService, appleConfig);

  app.get('/api/auth/providers', (_req, res) => {
    res.json({
      password: true,
      google: Boolean(googleConfig),
      apple: Boolean(appleConfig),
      emailDelivery: isMailConfigured(mailer.config),
    });
  });

  let playerRelay: PlayerRelay | null = null;

  app.get('/api/health', (_req, res) => {
    const npc = npcAi.status;
    const dbOk = database.ping();
    res.setHeader('Cache-Control', 'no-store');
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      transport: 'websocket',
      backend: 'local',
      database: dbOk ? 'ok' : 'unavailable',
      livePlayers: playerRelay?.playerCount ?? 0,
      npcConfigured: npc.configured,
      npcProvider: npc.provider,
      npcActive: npc.active,
      npcQueued: npc.queued,
      npcMaxConcurrency: npc.maxConcurrency,
      npcPlanActive: npc.planActive,
      npcPlanQueued: npc.planQueued,
      npcPlanWorlds: npcPlanDirector.status.worlds,
      npcPlanLastGeneratedAt: npcPlanDirector.status.lastGeneratedAt,
      // Compatibility fields for the optional AI Studio Firebase frontend
      // (firebase-game/), which reads the older Gemma-shaped health payload.
      // The server still picks the NPC provider and model from config/npc-ai.json.
      gemmaConfigured: npc.configured,
      gemmaModels: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
      defaultGemmaModel: 'gemini-3.1-flash-lite',
      googleSignIn: Boolean(googleConfig),
      appleSignIn: Boolean(appleConfig),
      emailDelivery: isMailConfigured(mailer.config),
      backups: process.env.BACKUP_DISABLED !== '1',
    });
  });

  const npcRule = { name: 'npc-converse', limit: 30, windowMs: 60_000 };
  app.post('/api/npc/converse/stream', async (req, res) => {
    const rate = limiter.check(clientAddress(req), npcRule);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(rate.retryAfterMs / 1000))));
      return res.status(429).json({
        error: 'Too many conversations. Take a breath and try again shortly.',
        code: 'rate-limited',
      });
    }
    if (!npcAi.configured) {
      return res.status(503).json({
        error: 'NPC dialogue is not configured on the server.',
        code: 'ai-unavailable',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const input = readNpcConversationInput(body);

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);

    const send = (event: string, data: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        // The browser went away.
      }
    };

    try {
      const outcome = await npcAi.streamReply(input, {
        signal: controller.signal,
        onQueued: (position) => send('queued', { position }),
        onDelta: (delta) => send('delta', delta),
      });
      send('done', { provider: outcome.provider, result: outcome.result });
    } catch (err) {
      if (!controller.signal.aborted) {
        const e = err as { status?: number; code?: string; message?: string };
        send('error', {
          error: cleanStr(e?.message, 240, 'The campus AI request failed.'),
          code: typeof e?.code === 'string' ? e.code : 'ai-error',
        });
      }
    } finally {
      res.off('close', onClose);
      if (!res.writableEnded) res.end();
    }
  });

  // Non-streaming compatibility endpoint for the optional Firebase frontend.
  app.post('/api/npc/converse', async (req, res) => {
    const rate = limiter.check(clientAddress(req), npcRule);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(rate.retryAfterMs / 1000))));
      return res.status(429).json({
        error: 'Too many conversations. Take a breath and try again shortly.',
        code: 'rate-limited',
      });
    }
    if (!npcAi.configured) {
      return res.status(503).json({
        error: 'NPC dialogue is not configured on the server.',
        code: 'ai-unavailable',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const input = readNpcConversationInput(body);

    try {
      const outcome = await npcAi.streamReply(input, { onDelta: () => {} });
      return res.json({ model: outcome.provider, provider: outcome.provider, result: outcome.result });
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string };
      const status = typeof e?.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 502;
      return res.status(status).json({
        error: cleanStr(e?.message, 240, 'The campus AI request failed.'),
        code: typeof e?.code === 'string' ? e.code : 'ai-error',
      });
    }
  });


  const planRule = { name: 'npc-plans', limit: 20, windowMs: 60_000 };
  app.post('/api/npc/plans', async (req, res) => {
    const rate = limiter.check(clientAddress(req), planRule);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(rate.retryAfterMs / 1000))));
      return res.status(429).json({
        error: 'The campus director is planning too often. Try again shortly.',
        code: 'rate-limited',
      });
    }
    if (!npcAi.configured) {
      return res.status(503).json({
        error: 'NPC routine planning is not configured on the server.',
        code: 'ai-unavailable',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawNpcs = Array.isArray(body.npcs) ? body.npcs.slice(0, 40) : [];
    const rawPois = Array.isArray(body.pois) ? body.pois.slice(0, 60) : [];
    const npcs = rawNpcs
      .map((raw) => {
        if (!raw || typeof raw !== 'object') return null;
        const n = raw as Record<string, unknown>;
        const id = cleanStr(n.id, 48);
        if (!id) return null;
        const needs = (n.needs && typeof n.needs === 'object' ? n.needs : {}) as Record<string, unknown>;
        return {
          id,
          name: cleanStr(n.name, 60, 'Student'),
          role: cleanStr(n.role, 60, 'Student'),
          mbti: cleanStr(n.mbti, 8, 'ENFJ'),
          mood: cleanStr(n.mood, 24, 'Lykkelig'),
          activity: cleanStr(n.activity, 32, 'walking'),
          hometown: cleanStr(n.hometown, 60),
          dialect: cleanStr(n.dialect, 60),
          lifeDetail: cleanStr(n.lifeDetail, 140),
          signatureTopic: cleanStr(n.signatureTopic, 100),
          backstory: cleanStr(n.backstory, 260),
          quirk: cleanStr(n.quirk, 140),
          x: readCampusNumber(n.x, 0, -500, 500),
          z: readCampusNumber(n.z, 0, -500, 500),
          needs: {
            energy: readCampusNumber(needs.energy, 55, 0, 100),
            hunger: readCampusNumber(needs.hunger, 55, 0, 100),
            social: readCampusNumber(needs.social, 55, 0, 100),
            knowledge: readCampusNumber(needs.knowledge, 55, 0, 100),
            nature: readCampusNumber(needs.nature, 55, 0, 100),
            caffeine: readCampusNumber(needs.caffeine, 55, 0, 100),
          },
        };
      })
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    const pois = rawPois
      .map((raw) => {
        if (!raw || typeof raw !== 'object') return null;
        const poi = raw as Record<string, unknown>;
        const id = cleanStr(poi.id, 80);
        if (!id) return null;
        return {
          id,
          kind: cleanStr(poi.kind, 24, 'poi'),
          label: cleanStr(poi.label, 80, id),
          x: readCampusNumber(poi.x, 0, -500, 500),
          z: readCampusNumber(poi.z, 0, -500, 500),
        };
      })
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    if (npcs.length === 0 || pois.length === 0) {
      return res.status(400).json({
        error: 'The planner needs at least one NPC and one point of interest.',
        code: 'planner-empty',
      });
    }

    const input = {
      worldId: cleanStr(body.worldId, 80, 'ntnu-campus'),
      simTimeLabel: cleanStr(body.simTimeLabel, 12, '10:30'),
      weather: cleanStr(body.weather, 24, 'sun'),
      npcs,
      pois,
    };

    try {
      const result = await npcPlanDirector.request(input);
      return res.json({
        ok: true,
        provider: result.provider,
        plans: result.plans,
        generatedAt: result.generatedAt,
        validMs: result.validMs,
        worldId: input.worldId,
      });
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string };
      const status = typeof e?.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 502;
      return res.status(status).json({
        error: cleanStr(e?.message, 240, 'The campus routine planner failed.'),
        code: typeof e?.code === 'string' ? e.code : 'planner-error',
      });
    }
  });

  if (IS_PROD && process.env.SERVE_GAME === '1') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32 * 1024,
  });

  // Document change notifications for the browser (replaces Firestore onSnapshot).
  changeFeed.attach(wss, authService);

  playerRelay = new PlayerRelay(wss, database, authService);
  playerRelay.attach();
  playerRelay.start();

  backupService.start();

  const cleanupTimer = setInterval(() => {
    try {
      database.purgeExpiredSessions();
      database.purgeExpiredEmailTokens();
      database.purgeExpiredOAuthCodes();
    } catch (err) {
      console.error('[cleanup] failed:', err);
    }
  }, 60 * 60 * 1000);
  cleanupTimer.unref();

  const shutdown = (signal: string) => {
    console.log(`[server] ${signal}; closing gracefully`);
    playerRelay?.stop();
    backupService.stop();
    clearInterval(cleanupTimer);
    wss.close();
    server.close(() => {
      database.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NTNU Ålesund Campus Liv server running on http://0.0.0.0:${PORT} (ws:/ws)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
