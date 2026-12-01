import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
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
import { generateLocalNpcReply } from './server/local-npc.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = IS_PROD
  ? Number(process.env.PORT) || 3000
  : Number(process.env.DEFAULT_APP_PORT) || 3000;

const ALLOWED_GEMMA_MODELS = ['gemma-4-26b-a4b-it', 'gemma-4-31b-it'] as const;
type GemmaModelId = (typeof ALLOWED_GEMMA_MODELS)[number];

function resolveGemmaApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

function resolveGemmaModel(raw: unknown): GemmaModelId {
  if (typeof raw === 'string' && (ALLOWED_GEMMA_MODELS as readonly string[]).includes(raw)) {
    return raw as GemmaModelId;
  }
  return 'gemma-4-26b-a4b-it';
}

function getGemmaClient(): GoogleGenAI | null {
  const apiKey = resolveGemmaApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

function extractGeminiError(err: unknown): { status: number; code: string; message: string } {
  const e = err as { status?: number; code?: string | number; message?: string };
  let status =
    typeof e?.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 502;
  let code = typeof e?.code === 'string' ? e.code : `GEMMA_HTTP_${status}`;
  let rawMessage = typeof e?.message === 'string' ? e.message : '';

  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number' && parsed.error.code >= 400 && parsed.error.code <= 599) {
          status = parsed.error.code;
        }
        if (typeof parsed.error.status === 'string') {
          code = parsed.error.status;
        }
        if (typeof parsed.error.message === 'string') {
          rawMessage = parsed.error.message;
        }
      } else if (typeof parsed?.message === 'string') {
        rawMessage = parsed.message;
      }
    } catch {
      // Keep rawMessage if not valid JSON
    }
  }

  const message = cleanStr(rawMessage, 240, 'Upstream Gemma 4 API request failed.');
  return { status, code, message };
}

function getAlternateGemmaModel(model: GemmaModelId): GemmaModelId {
  return model === 'gemma-4-26b-a4b-it' ? 'gemma-4-31b-it' : 'gemma-4-26b-a4b-it';
}

async function generateGemmaJsonWithRetry(
  ai: GoogleGenAI,
  primaryModel: GemmaModelId,
  contents: string,
  responseSchema: Record<string, unknown>,
): Promise<{ model: GemmaModelId; text: string }> {
  try {
    const response = await ai.models.generateContent({
      model: primaryModel,
      contents,
      config: {
        responseMimeType: 'application/json',
        responseSchema,
      },
    });
    return { model: primaryModel, text: response.text || '{}' };
  } catch (err) {
    const info = extractGeminiError(err);
    if (info.status === 503 || info.status === 429) {
      const fallbackModel = getAlternateGemmaModel(primaryModel);
      const retryResponse = await ai.models.generateContent({
        model: fallbackModel,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      return { model: fallbackModel, text: retryResponse.text || '{}' };
    }
    throw err;
  }
}

async function startServer() {
  const app = express();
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
    const gemmaConfigured = Boolean(resolveGemmaApiKey());
    res.json({
      ok: true,
      transport: 'websocket',
      backend: 'local',
      livePlayers: playerRelay?.playerCount ?? 0,
      gemmaConfigured,
      gemmaModels: ALLOWED_GEMMA_MODELS,
      defaultGemmaModel: 'gemma-4-26b-a4b-it',
      // NPC dialogue always works: Gemma when the key is present, local brain otherwise.
      npcDialogue: true,
      localNpcFallback: !gemmaConfigured,
      googleSignIn: Boolean(googleConfig),
      appleSignIn: Boolean(appleConfig),
      emailDelivery: isMailConfigured(mailer.config),
      backups: process.env.BACKUP_DISABLED !== '1',
    });
  });

  const npcRule = { name: 'npc-converse', limit: 30, windowMs: 60_000 };
  app.post('/api/npc/converse', async (req, res) => {
    const rate = limiter.check(clientAddress(req), npcRule);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(rate.retryAfterMs / 1000))));
      return res.status(429).json({
        error: 'Too many conversations. Take a breath and try again shortly.',
        code: 'rate-limited',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const model = resolveGemmaModel(body.model);
    const speaker = (body.speaker && typeof body.speaker === 'object' ? body.speaker : {}) as Record<string, unknown>;
    const partnerName = cleanStr(body.partnerName, 60, 'Student');
    const playerMessage = cleanStr(body.playerMessage, 180, 'Hei!');
    const bystander = (body.bystander && typeof body.bystander === 'object' ? body.bystander : null) as Record<string, unknown> | null;
    const weather = cleanStr(body.weather, 24, 'sun');
    const simTimeLabel = cleanStr(body.simTimeLabel, 12, '10:30');

    const spName = cleanStr(speaker.name, 60, 'Astrid');
    const spRole = cleanStr(speaker.role, 60, 'Student');
    const spMbti = cleanStr(speaker.mbti, 4, 'ENFJ');
    const spMood = cleanStr(speaker.mood, 24, 'Lykkelig');
    const spMemories = Array.isArray(speaker.recentMemories)
      ? speaker.recentMemories.slice(0, 4).map((m) => cleanStr(m, 110)).filter(Boolean)
      : [];

    const ai = getGemmaClient();
    if (!ai) {
      const local = generateLocalNpcReply({
        speakerName: spName,
        speakerRole: spRole,
        speakerMood: spMood,
        partnerName,
        playerMessage,
        bystanderName: bystander ? cleanStr(bystander.name, 50) : undefined,
        weather,
        simTimeLabel,
      });
      return res.json({
        model,
        fallback: true,
        result: local,
      });
    }

    const prompt = [
      `Roleplay a grounded live campus conversation at NTNU Ålesund (${simTimeLabel}, weather: ${weather}).`,
      `You are ${spName} (${spRole}, MBTI ${spMbti}, Mood ${spMood}).`,
      `Your recent memories: ${spMemories.length > 0 ? spMemories.join(' | ') : 'Just finished morning coffee at Ankeret.'}`,
      `${partnerName} just said to you: "${playerMessage}"`,
      bystander
        ? `Also standing nearby is ${cleanStr(bystander.name, 50)} (${cleanStr(bystander.role, 40)}). Optionally include a short chime-in line from them.`
        : 'Respond directly in character with natural everyday student Norwegian + matching English translation.',
    ].join('\n');

    try {
      const { model: activeModel, text } = await generateGemmaJsonWithRetry(ai, model, prompt, {
        type: Type.OBJECT,
        properties: {
          replyNo: { type: Type.STRING },
          replyEn: { type: Type.STRING },
          speakerMood: {
            type: Type.STRING,
            enum: ['Lykkelig', 'Inspirert', 'Stressa', 'Kaffetørst', 'Forelsket', 'Yr', 'Grumpy', 'Koselig'],
          },
          memoryNote: { type: Type.STRING },
          chimeInNo: { type: Type.STRING },
          chimeInEn: { type: Type.STRING },
          deltaAffinity: { type: Type.INTEGER },
        },
        required: ['replyNo', 'replyEn', 'memoryNote', 'deltaAffinity'],
      });

      const parsed = JSON.parse(text || '{}') as Record<string, unknown>;
      const rawDelta = typeof parsed.deltaAffinity === 'number' && Number.isFinite(parsed.deltaAffinity) ? parsed.deltaAffinity : 4;
      return res.json({
        model: activeModel,
        fallback: false,
        result: {
          replyNo: cleanStr(parsed.replyNo, 95, 'Hei! Hyggelig å prate her på campus!'),
          replyEn: cleanStr(parsed.replyEn, 95, 'Hey! Nice chatting here on campus!'),
          speakerMood: cleanStr(parsed.speakerMood, 24) || undefined,
          memoryNote: cleanStr(parsed.memoryNote, 110, `Chatted with ${partnerName}: "${playerMessage.slice(0, 40)}"`),
          chimeInNo: cleanStr(parsed.chimeInNo, 85) || undefined,
          chimeInEn: cleanStr(parsed.chimeInEn, 85) || undefined,
          deltaAffinity: Math.max(-15, Math.min(20, Math.round(rawDelta))),
        },
      });
    } catch (err) {
      // An upstream quota/outage should not break the feature completely.
      const local = generateLocalNpcReply({
        speakerName: spName,
        speakerRole: spRole,
        speakerMood: spMood,
        partnerName,
        playerMessage,
        bystanderName: bystander ? cleanStr(bystander.name, 50) : undefined,
        weather,
        simTimeLabel,
      });
      return res.json({
        model,
        fallback: true,
        result: local,
        warning: extractGeminiError(err).message,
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
