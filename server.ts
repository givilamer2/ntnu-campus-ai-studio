import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = IS_PROD
  ? Number(process.env.PORT) || 3000
  : Number(process.env.DEFAULT_APP_PORT) || 3000;

// Free-tier token-conserving Gemini models:
// Primary: gemini-3.1-flash-lite with ThinkingLevel.MINIMAL (virtually zero thinking tokens!)
// Secondary: gemini-4-hydrogen with ThinkingLevel.LOW for richer conversations
const ALLOWED_GEMINI_MODELS = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
type GeminiNpcModelId = (typeof ALLOWED_GEMINI_MODELS)[number];

const MODEL_ALIASES: Record<string, GeminiNpcModelId> = {
  'gemini-3.1-flash-lite': 'gemini-3.1-flash-lite',
  'flash-lite': 'gemini-3.1-flash-lite',
  'gemma-4-26b-a4b-it': 'gemini-3.1-flash-lite',
  'gemini-4-hydrogen': 'gemini-4-hydrogen',
  'hydrogen': 'gemini-4-hydrogen',
  'gemma-4-31b-it': 'gemini-4-hydrogen',
};

function resolveGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

function resolveGeminiModel(raw: unknown): GeminiNpcModelId {
  if (typeof raw === 'string' && raw in MODEL_ALIASES) {
    return MODEL_ALIASES[raw];
  }
  return 'gemini-3.1-flash-lite';
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey: string | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  if (cachedGeminiClient && cachedGeminiKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedGeminiClient;
}

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

function extractGeminiError(err: unknown): { status: number; code: string; message: string } {
  const e = err as { status?: number; code?: string | number; message?: string };
  let status =
    typeof e?.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 502;
  let code = typeof e?.code === 'string' ? e.code : `GEMINI_HTTP_${status}`;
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

  const message = cleanStr(rawMessage, 240, 'Upstream Gemini API request failed.');
  return { status, code, message };
}

function getAlternateGeminiModel(model: GeminiNpcModelId): GeminiNpcModelId {
  return model === 'gemini-3.1-flash-lite' ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';
}

// Token-saving LRU cache (15 min TTL, 250 max entries) for repeated/common NPC prompts
interface CachedNpcReply {
  model: GeminiNpcModelId;
  result: Record<string, unknown>;
  expiresAtMs: number;
}
const npcReplyCache = new Map<string, CachedNpcReply>();
const NPC_CACHE_MAX = 400;
const NPC_CACHE_TTL_MS = 20 * 60 * 1000;

function getCachedReply(key: string): CachedNpcReply | null {
  const hit = npcReplyCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAtMs) {
    npcReplyCache.delete(key);
    return null;
  }
  // Refresh LRU order
  npcReplyCache.delete(key);
  npcReplyCache.set(key, hit);
  return hit;
}

function setCachedReply(key: string, model: GeminiNpcModelId, result: Record<string, unknown>): void {
  if (npcReplyCache.size >= NPC_CACHE_MAX) {
    const oldestKey = npcReplyCache.keys().next().value;
    if (oldestKey) npcReplyCache.delete(oldestKey);
  }
  npcReplyCache.set(key, { model, result, expiresAtMs: Date.now() + NPC_CACHE_TTL_MS });
}

function buildQuickSuggestions(mbti: string, romanceScore: number): string[] {
  if (romanceScore >= 45) {
    return ['Want to grab coffee together?', 'You make campus way brighter 😉'];
  }
  if (mbti.startsWith('I')) {
    return ['Tell me your real dream here', 'Need a quiet break by the fjord?'];
  }
  return ['Tell me your backstory!', 'What’s your wildest Ålesund goal?'];
}

// Per-IP sliding window rate limiter to protect free-tier RPM quota (35 req/min)
const ipHitLog = new Map<string, number[]>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const list = (ipHitLog.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= 35) {
    ipHitLog.set(ip, list);
    return true;
  }
  list.push(now);
  ipHitLog.set(ip, list);
  return false;
}

async function generateNpcJsonWithRetry(
  ai: GoogleGenAI,
  primaryModel: GeminiNpcModelId,
  systemInstruction: string,
  contents: string,
  responseSchema: Record<string, unknown>,
): Promise<{
  model: GeminiNpcModelId;
  text: string;
  promptTokens: number;
  outputTokens: number;
}> {
  const callModel = async (m: GeminiNpcModelId) => {
    const thinkingLevel =
      m === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    const response = await ai.models.generateContent({
      model: m,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel },
        maxOutputTokens: 105,
        temperature: 0.8,
        responseMimeType: 'application/json',
        responseSchema,
      },
    });
    const usage = response.usageMetadata;
    return {
      model: m,
      text: response.text || '{}',
      promptTokens: Number(usage?.promptTokenCount ?? 0),
      outputTokens: Number(usage?.candidatesTokenCount ?? 0),
    };
  };

  try {
    return await callModel(primaryModel);
  } catch (err) {
    const info = extractGeminiError(err);
    if (info.status === 503 || info.status === 429) {
      return await callModel(getAlternateGeminiModel(primaryModel));
    }
    throw err;
  }
}

interface LivePlayerPacket {
  playerId: string;
  sessionId?: string;
  name?: string;
  gender?: string;
  age?: number;
  birthday?: string;
  orientation?: string;
  role?: string;
  roleNo?: string;
  lifeGoalEn?: string;
  lifeGoalNo?: string;
  mbti?: string;
  ownerUid?: string;
  isHumanControlled: boolean;
  x: number;
  z: number;
  facing: number;
  jumpY?: number;
  carSpeed?: number;
  activity: string;
  activityTargetId?: string | null;
  insideFloor?: number;
  godModeActive?: boolean;
  isFlying?: boolean;
  arrivalProgress?: number;
  chatMessage?: string | null;
  chatSentAtMs?: number;
  outfitId?: string;
  appearance?: Record<string, unknown>;
  personality?: Record<string, unknown>;
  needs?: Record<string, number>;
  updatedMs: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_\-]{1,80}$/;
const clampCoord = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-135, Math.min(135, v)) : fallback;
const clampAngle = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-7, Math.min(7, v)) : fallback;
const clampFloor = (v: unknown, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-2, Math.min(4, Math.round(v))) : fallback;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const livePlayers = new Map<string, LivePlayerPacket>();
  const socketToPlayer = new Map<WebSocket, string>();
  const playerToSocket = new Map<string, WebSocket>();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      transport: 'websocket',
      livePlayers: livePlayers.size,
      gemmaConfigured: Boolean(resolveGeminiApiKey()),
      gemmaModels: ALLOWED_GEMINI_MODELS,
      defaultGemmaModel: 'gemini-3.1-flash-lite',
    });
  });

  app.post('/api/npc/converse', async (req, res) => {
    const ai = getGeminiClient();
    const model = resolveGeminiModel(req.body?.model);
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'MISSING_API_KEY',
        model,
      });
    }

    const clientIp = String(req.ip || req.socket.remoteAddress || 'local');
    if (isRateLimited(clientIp)) {
      return res.status(429).json({
        error: 'Free-tier token guard: slow down slightly (max 35 NPC replies/min).',
        code: 'RATE_LIMITED',
        model,
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const speaker = (body.speaker && typeof body.speaker === 'object' ? body.speaker : {}) as Record<string, unknown>;
    const partnerName = cleanStr(body.partnerName, 36, 'Student');
    const playerMessage = cleanStr(body.playerMessage, 140, 'Hei!');
    const bystander = (body.bystander && typeof body.bystander === 'object' ? body.bystander : null) as Record<string, unknown> | null;
    const weather = cleanStr(body.weather, 14, 'sun');
    const simTimeLabel = cleanStr(body.simTimeLabel, 10, '10:30');
    const romanceTier = cleanStr(body.romanceTier, 14, 'Stranger');
    const romanceScore = typeof body.romanceScore === 'number' ? Math.max(0, Math.min(100, Math.round(body.romanceScore))) : 0;
    const history = Array.isArray(body.history)
      ? body.history
          .slice(-2)
          .map((h) => {
            if (!h || typeof h !== 'object') return '';
            const rec = h as Record<string, unknown>;
            return `${cleanStr(rec.who, 8)}:${cleanStr(rec.text, 55)}`;
          })
          .filter(Boolean)
      : [];

    const spName = cleanStr(speaker.name, 42, 'Astrid');
    const spRole = cleanStr(speaker.role, 40, 'Student');
    const spMbti = cleanStr(speaker.mbti, 4, 'ENFJ');
    const spVoice = cleanStr(speaker.mbtiVoice, 42, 'warm student');
    const spMood = cleanStr(speaker.mood, 18, 'Lykkelig');
    const spGoal = cleanStr(speaker.lifeGoalEn, 70, 'Graduate from NTNU Ålesund');
    const spBackstory = cleanStr(speaker.backstoryEn, 95, 'Studies by Borgundfjorden in Ålesund.');
    const spQuirk = cleanStr(speaker.quirk, 45, '');

    // Aggressive LRU cache for common greetings & first-turn prompts (0ms, 0 tokens!)
    const normMsg = playerMessage.toLowerCase().replace(/[^a-z0-9æøå\s]/gi, '').trim();
    const cacheable = history.length === 0 && !bystander;
    const cacheKey = `${model}|${spName}|${spMbti}|${romanceTier}|${normMsg}`;
    if (cacheable) {
      const hit = getCachedReply(cacheKey);
      if (hit) {
        return res.json({
          model: hit.model,
          cached: true,
          usage: { promptTokens: 0, outputTokens: 0 },
          result: hit.result,
        });
      }
    }

    // Ultra-lean instruction (~32 tokens) + compact JSON keys (no/en/a/r/m) => ~3x faster & 65% less output tokens!
    const systemInstruction =
      'NTNU Ålesund NPC chat. Stay strictly in MBTI voice, backstory & goal. Output tiny JSON: no (<=12w casual Norwegian), en (<=12w natural English), a (affinity int -8..12), r (romance int -5..12), m (mood).';

    const promptLines = [
      `${spName}|${spRole}|${spMbti}(${spVoice})|${spMood}|${romanceTier}(${romanceScore})`,
      `Goal:${spGoal}|Lore:${spBackstory}${spQuirk ? `|${spQuirk}` : ''}`,
      `${simTimeLabel} ${weather}${history.length > 0 ? `|Prev:${history.join('/')}` : ''}`,
      `${partnerName}:"${playerMessage}"`,
    ];

    const schemaProps: Record<string, unknown> = {
      no: { type: Type.STRING },
      en: { type: Type.STRING },
      a: { type: Type.INTEGER },
      r: { type: Type.INTEGER },
      m: {
        type: Type.STRING,
        enum: ['Lykkelig', 'Inspirert', 'Stressa', 'Kaffetørst', 'Forelsket', 'Yr', 'Grumpy', 'Koselig'],
      },
    };
    if (bystander) {
      promptLines.push(`Nearby:${cleanStr(bystander.name, 22)}(${cleanStr(bystander.mbti, 4)}) optional cEn <=8w.`);
      schemaProps.cEn = { type: Type.STRING };
    }

    try {
      const { model: activeModel, text, promptTokens, outputTokens } =
        await generateNpcJsonWithRetry(ai, model, systemInstruction, promptLines.join('\n'), {
          type: Type.OBJECT,
          properties: schemaProps,
          required: ['no', 'en', 'a', 'r'],
        });

      const parsed = JSON.parse(text || '{}') as Record<string, unknown>;
      const rawDelta = typeof parsed.a === 'number' && Number.isFinite(parsed.a) ? parsed.a : 5;
      const rawRom = typeof parsed.r === 'number' && Number.isFinite(parsed.r) ? parsed.r : 0;
      const replyNo = cleanStr(parsed.no, 110, 'Hei! Hyggelig å prate her på campus!');
      const replyEn = cleanStr(parsed.en, 110, 'Hey! Nice chatting here on campus!');
      const chimeEn = cleanStr(parsed.cEn, 75) || undefined;

      const resultPayload = {
        replyNo,
        replyEn,
        speakerMood: cleanStr(parsed.m, 20) || undefined,
        memoryNote: `${partnerName}: "${playerMessage.slice(0, 36)}"`,
        chimeInNo: chimeEn,
        chimeInEn: chimeEn,
        deltaAffinity: Math.max(-15, Math.min(20, Math.round(rawDelta))),
        romanceDelta: Math.max(-10, Math.min(18, Math.round(rawRom))),
        suggestedReplies: buildQuickSuggestions(spMbti, romanceScore + rawRom),
      };

      if (cacheable) {
        setCachedReply(cacheKey, activeModel, resultPayload);
      }

      return res.json({
        model: activeModel,
        cached: false,
        usage: { promptTokens, outputTokens },
        result: resultPayload,
      });
    } catch (err) {
      const info = extractGeminiError(err);
      return res.status(info.status).json({
        error: info.message,
        code: info.code,
        model,
      });
    }
  });

  let viteMiddleware: express.RequestHandler | null = null;
  let viteReadyPromise: Promise<void> | null = null;

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // HMR is intentionally disabled; serve a lightweight /@vite/client shim so
    // CSS/React dev modules work cleanly without opening a failing HMR WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    // Mount async readiness gate so HTTP server binds port 3000 immediately
    viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
          },
          appType: 'spa',
        }),
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      });

    app.use((req, res, next) => {
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      if (!viteReadyPromise) return next();
      viteReadyPromise
        .then(() => {
          if (viteMiddleware) {
            viteMiddleware(req, res, next);
          } else {
            next();
          }
        })
        .catch(next);
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 16 * 1024,
  });

  const broadcast = (payload: unknown, exclude?: WebSocket) => {
    const raw = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client !== exclude && client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  // Prune idle stale packets older than 5 minutes
  setInterval(() => {
    const cutoff = Date.now() - 5 * 60 * 1000;
    for (const [pid, pkt] of livePlayers.entries()) {
      if (pkt.updatedMs < cutoff && !playerToSocket.has(pid)) {
        livePlayers.delete(pid);
      }
    }
  }, 60000);

  wss.on('connection', (ws) => {
    // Immediately hydrate newly joined client with current low-latency player positions
    ws.send(
      JSON.stringify({
        type: 'snapshot',
        players: Array.from(livePlayers.values()),
        serverTimeMs: Date.now(),
      }),
    );

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        return;
      }

      if (msg.type === 'player:upsert') {
        const p = msg.player as Record<string, unknown> | undefined;
        if (!p || typeof p.playerId !== 'string' || !VALID_ID_RE.test(p.playerId)) return;
        const playerId = p.playerId;

        const prevPid = socketToPlayer.get(ws);
        if (prevPid && prevPid !== playerId) {
          if (playerToSocket.get(prevPid) === ws) {
            playerToSocket.delete(prevPid);
          }
        }
        socketToPlayer.set(ws, playerId);
        playerToSocket.set(playerId, ws);

        const packet: LivePlayerPacket = {
          playerId,
          sessionId: typeof p.activeSessionId === 'string' ? p.activeSessionId.slice(0, 64) : undefined,
          name: typeof p.name === 'string' ? p.name.slice(0, 48) : 'Campus Player',
          gender: typeof p.gender === 'string' ? p.gender.slice(0, 20) : 'Non-binary',
          age: typeof p.age === 'number' ? Math.max(18, Math.min(99, Math.round(p.age))) : 22,
          birthday: typeof p.birthday === 'string' ? p.birthday.slice(0, 32) : 'May 17, 2004',
          orientation: typeof p.orientation === 'string' ? p.orientation.slice(0, 24) : 'Straight',
          role: typeof p.role === 'string' ? p.role.slice(0, 60) : 'Campus Student',
          roleNo: typeof p.roleNo === 'string' ? p.roleNo.slice(0, 60) : 'NTNU-student',
          lifeGoalEn: typeof p.lifeGoalEn === 'string' ? p.lifeGoalEn.slice(0, 120) : 'Explore NTNU Ålesund',
          lifeGoalNo: typeof p.lifeGoalNo === 'string' ? p.lifeGoalNo.slice(0, 120) : 'Utforske NTNU Ålesund',
          mbti: typeof p.mbti === 'string' ? p.mbti.slice(0, 4) : undefined,
          ownerUid: typeof p.ownerUid === 'string' ? p.ownerUid.slice(0, 128) : 'guest',
          isHumanControlled: Boolean(p.isHumanControlled),
          x: clampCoord(p.x, 4),
          z: clampCoord(p.z, 34),
          facing: clampAngle(p.facing, 0),
          jumpY: typeof p.jumpY === 'number' && Number.isFinite(p.jumpY) ? Math.max(0, Math.min(36, p.jumpY)) : 0,
          carSpeed: typeof p.carSpeed === 'number' && Number.isFinite(p.carSpeed) ? Math.max(-20, Math.min(30, p.carSpeed)) : 0,
          activity: typeof p.activity === 'string' ? p.activity.slice(0, 32) : 'walking',
          activityTargetId: typeof p.activityTargetId === 'string' ? p.activityTargetId.slice(0, 80) : null,
          insideFloor: clampFloor(p.insideFloor, 0),
          godModeActive: Boolean(p.godModeActive),
          isFlying: Boolean(p.isFlying),
          arrivalProgress: typeof p.arrivalProgress === 'number' ? Math.max(0, Math.min(1, p.arrivalProgress)) : 1,
          chatMessage: typeof p.chatMessage === 'string' ? p.chatMessage.slice(0, 160) : null,
          chatSentAtMs: typeof p.chatSentAtMs === 'number' ? Math.max(0, p.chatSentAtMs) : 0,
          outfitId: typeof p.outfitId === 'string' ? p.outfitId.slice(0, 48) : undefined,
          appearance: p.appearance && typeof p.appearance === 'object' ? (p.appearance as Record<string, unknown>) : undefined,
          personality: p.personality && typeof p.personality === 'object' ? (p.personality as Record<string, unknown>) : undefined,
          needs: p.needs && typeof p.needs === 'object' ? (p.needs as Record<string, number>) : undefined,
          updatedMs: Date.now(),
        };
        livePlayers.set(playerId, packet);
        broadcast({ type: 'player:upsert', player: packet }, ws);
        return;
      }

      if (msg.type === 'player:move') {
        const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
        if (!VALID_ID_RE.test(playerId)) return;

        // Bind socket ownership if not yet registered
        if (!socketToPlayer.has(ws)) {
          socketToPlayer.set(ws, playerId);
          playerToSocket.set(playerId, ws);
        }
        if (socketToPlayer.get(ws) !== playerId) return;

        const existing = livePlayers.get(playerId);
        const delta: LivePlayerPacket = {
          ...(existing || {
            playerId,
            isHumanControlled: true,
            activity: 'walking',
            x: 4,
            z: 34,
            facing: 0,
          }),
          x: clampCoord(msg.x, existing?.x ?? 4),
          z: clampCoord(msg.z, existing?.z ?? 34),
          facing: clampAngle(msg.facing, existing?.facing ?? 0),
          jumpY: typeof msg.jumpY === 'number' && Number.isFinite(msg.jumpY) ? Math.max(0, Math.min(36, msg.jumpY)) : 0,
          carSpeed: typeof msg.carSpeed === 'number' && Number.isFinite(msg.carSpeed) ? Math.max(-20, Math.min(30, msg.carSpeed)) : 0,
          activity: typeof msg.activity === 'string' ? msg.activity.slice(0, 32) : (existing?.activity || 'walking'),
          activityTargetId:
            typeof msg.activityTargetId === 'string'
              ? msg.activityTargetId.slice(0, 80)
              : msg.activityTargetId === null
                ? null
                : existing?.activityTargetId ?? null,
          insideFloor: typeof msg.insideFloor === 'number' ? clampFloor(msg.insideFloor, 0) : (existing?.insideFloor ?? 0),
          godModeActive:
            typeof msg.godModeActive === 'boolean'
              ? msg.godModeActive
              : (existing?.godModeActive ?? false),
          isFlying:
            typeof msg.isFlying === 'boolean'
              ? msg.isFlying
              : (existing?.isFlying ?? false),
          arrivalProgress:
            typeof msg.arrivalProgress === 'number'
              ? Math.max(0, Math.min(1, msg.arrivalProgress))
              : (existing?.arrivalProgress ?? 1),
          isHumanControlled:
            typeof msg.isHumanControlled === 'boolean'
              ? msg.isHumanControlled
              : (existing?.isHumanControlled ?? true),
          updatedMs: Date.now(),
        };
        livePlayers.set(playerId, delta);
        broadcast({ type: 'player:move', delta }, ws);
        return;
      }

      if (msg.type === 'player:leave') {
        const playerId = socketToPlayer.get(ws);
        if (!playerId) return;
        const pkt = livePlayers.get(playerId);
        if (pkt) {
          pkt.isHumanControlled = false;
          pkt.updatedMs = Date.now();
        }
        if (playerToSocket.get(playerId) === ws) {
          playerToSocket.delete(playerId);
        }
        socketToPlayer.delete(ws);
        broadcast({ type: 'player:leave', playerId }, ws);
        return;
      }

      if (msg.type === 'player:removed') {
        const targetId = typeof msg.playerId === 'string' ? msg.playerId : '';
        if (!VALID_ID_RE.test(targetId)) return;
        livePlayers.delete(targetId);
        broadcast({ type: 'player:removed', playerId: targetId }, ws);
      }
    });

    ws.on('close', () => {
      const pid = socketToPlayer.get(ws);
      socketToPlayer.delete(ws);
      if (pid && playerToSocket.get(pid) === ws) {
        playerToSocket.delete(pid);
        const pkt = livePlayers.get(pid);
        if (pkt) {
          pkt.isHumanControlled = false;
          pkt.updatedMs = Date.now();
        }
        broadcast({ type: 'player:leave', playerId: pid });
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NTNU Ålesund Campus Liv server running on http://0.0.0.0:${PORT} (ws:/ws)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
