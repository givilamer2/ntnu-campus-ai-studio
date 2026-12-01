import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';

/**
 * NPC dialogue only. Players never choose a model: the server picks the
 * provider from config/npc-ai.json (with env overrides). The primary provider
 * is the NTNU IDUN LiteLLM endpoint (reachable through the NTNU VPN tunnel),
 * with the Gemini API as a fallback.
 */

const MOODS = [
  'Lykkelig',
  'Inspirert',
  'Stressa',
  'Kaffetørst',
  'Forelsket',
  'Yr',
  'Grumpy',
  'Koselig',
] as const;

export type NpcAiProvider = 'ntnu' | 'gemini' | 'none';

export interface NpcAiInput {
  speaker: {
    id?: string;
    name: string;
    role: string;
    age?: number;
    mbti: string;
    mbtiVoice?: string;
    mood: string;
    lifeGoal?: string;
    backstory?: string;
    quirk?: string;
    hometown?: string;
    dialect?: string;
    lifeDetail?: string;
    signatureTopic?: string;
    recentMemories: string[];
  };
  partnerName: string;
  playerMessage: string;
  bystander?: { name: string; role: string } | null;
  history?: { who: string; text: string }[];
  romanceTier?: string;
  weather: string;
  simTimeLabel: string;
}

export interface NpcAiReply {
  replyNo: string;
  replyEn: string;
  speakerMood?: string;
  memoryNote: string;
  deltaAffinity: number;
}

export type NpcAiDeltaField = 'replyNo' | 'replyEn';

export interface NpcAiDelta {
  field: NpcAiDeltaField;
  text: string;
}

export interface NpcAiStreamHandlers {
  signal?: AbortSignal;
  onQueued?: (position: number) => void;
  onDelta: (delta: NpcAiDelta) => void;
}

export interface NpcAiStatus {
  configured: boolean;
  provider: NpcAiProvider;
  active: number;
  queued: number;
  maxConcurrency: number;
  planActive: number;
  planQueued: number;
}

export type NpcPlanIntent =
  | 'coffee'
  | 'vending'
  | 'study'
  | 'social'
  | 'fjord'
  | 'bus'
  | 'bench'
  | 'explore'
  | 'sleep';

export interface NpcPlanInput {
  worldId: string;
  simTimeLabel: string;
  weather: string;
  npcs: Array<{
    id: string;
    name: string;
    role: string;
    mbti: string;
    mood: string;
    activity: string;
    hometown?: string;
    dialect?: string;
    lifeDetail?: string;
    signatureTopic?: string;
    backstory?: string;
    quirk?: string;
    x: number;
    z: number;
    needs: {
      energy: number;
      hunger: number;
      social: number;
      knowledge: number;
      nature: number;
      caffeine: number;
    };
  }>;
  pois: Array<{ id: string; kind: string; label: string; x: number; z: number }>;
}

export interface NpcPlan {
  id: string;
  intent: NpcPlanIntent;
  targetEntityId: string | null;
  targetNpcId: string | null;
  willNo: string;
  willEn: string;
  thoughtNo: string;
  thoughtEn: string;
  sayNo?: string;
  sayEn?: string;
  mood?: string;
  durationSec: number;
}

export interface NpcPlanResult {
  provider: Exclude<NpcAiProvider, 'none'>;
  plans: NpcPlan[];
  generatedAt: number;
  validMs: number;
}

interface ResolvedConfig {
  primary: 'ntnu' | 'gemini';
  maxConcurrency: number;
  ntnu: {
    baseUrl: string;
    model: string;
    maxOutputTokens: number;
    temperature: number;
    timeoutMs: number;
    queueTimeoutMs: number;
  };
  fallback: {
    model: string;
    altModel: string;
    maxOutputTokens: number;
    timeoutMs: number;
  };
  planner: {
    enabled: boolean;
    maxOutputTokens: number;
    temperature: number;
    timeoutMs: number;
    validMs: number;
  };
}

const DEFAULT_CONFIG: ResolvedConfig = {
  primary: 'ntnu',
  maxConcurrency: 2,
  ntnu: {
    baseUrl: 'https://llm.hpc.ntnu.no:18443',
    model: 'deepseek-ai/DeepSeek-V4.1-Flash-1017-instant',
    maxOutputTokens: 320,
    temperature: 0.8,
    timeoutMs: 20_000,
    queueTimeoutMs: 25_000,
  },
  fallback: {
    model: 'gemini-3.5-flash-lite',
    altModel: 'gemini-3.1-flash-lite',
    maxOutputTokens: 768,
    timeoutMs: 60_000,
  },
  planner: {
    enabled: true,
    maxOutputTokens: 4096,
    temperature: 0.75,
    timeoutMs: 60_000,
    validMs: 120_000,
  },
};

export class NpcAiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'NpcAiError';
    this.status = status;
    this.code = code;
  }
}

function cleanStr(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function loadConfig(): ResolvedConfig {
  const config: ResolvedConfig = {
    ...DEFAULT_CONFIG,
    ntnu: { ...DEFAULT_CONFIG.ntnu },
    fallback: { ...DEFAULT_CONFIG.fallback },
    planner: { ...DEFAULT_CONFIG.planner },
  };

  for (const candidate of [
    path.join(process.cwd(), 'config', 'npc-ai.json'),
    path.join(process.cwd(), 'config', 'npc-ai.example.json'),
  ]) {
    try {
      const raw = JSON.parse(fs.readFileSync(candidate, 'utf8')) as Record<string, unknown>;
      if (raw.primary === 'ntnu' || raw.primary === 'gemini') config.primary = raw.primary;
      config.maxConcurrency = Math.round(readNumber(raw.maxConcurrency, config.maxConcurrency, 1, 10));
      const ntnu = (raw.ntnu && typeof raw.ntnu === 'object' ? raw.ntnu : {}) as Record<string, unknown>;
      config.ntnu.baseUrl = readString(ntnu.baseUrl, config.ntnu.baseUrl);
      config.ntnu.model = readString(ntnu.model, config.ntnu.model);
      config.ntnu.maxOutputTokens = Math.round(readNumber(ntnu.maxOutputTokens, config.ntnu.maxOutputTokens, 80, 2048));
      config.ntnu.temperature = readNumber(ntnu.temperature, config.ntnu.temperature, 0, 2);
      config.ntnu.timeoutMs = Math.round(readNumber(ntnu.timeoutMs, config.ntnu.timeoutMs, 2000, 120_000));
      config.ntnu.queueTimeoutMs = Math.round(
        readNumber(ntnu.queueTimeoutMs, config.ntnu.queueTimeoutMs, 1000, 120_000),
      );
      const fallback = (raw.fallback && typeof raw.fallback === 'object' ? raw.fallback : {}) as Record<string, unknown>;
      config.fallback.model = readString(fallback.model, config.fallback.model);
      config.fallback.altModel = readString(fallback.altModel, config.fallback.altModel);
      config.fallback.maxOutputTokens = Math.round(
        readNumber(fallback.maxOutputTokens, config.fallback.maxOutputTokens, 80, 4096),
      );
      config.fallback.timeoutMs = Math.round(
        readNumber(fallback.timeoutMs, config.fallback.timeoutMs, 2000, 120_000),
      );
      const planner = (raw.planner && typeof raw.planner === 'object' ? raw.planner : {}) as Record<string, unknown>;
      config.planner.enabled = planner.enabled !== false;
      config.planner.maxOutputTokens = Math.round(
        readNumber(planner.maxOutputTokens, config.planner.maxOutputTokens, 256, 8192),
      );
      config.planner.temperature = readNumber(planner.temperature, config.planner.temperature, 0, 2);
      config.planner.timeoutMs = Math.round(
        readNumber(planner.timeoutMs, config.planner.timeoutMs, 5000, 180_000),
      );
      config.planner.validMs = Math.round(
        readNumber(planner.validMs, config.planner.validMs, 30_000, 300_000),
      );
      break;
    } catch {
      // Try the next config path, then keep defaults.
    }
  }

  const primary = process.env.NPC_AI_PRIMARY?.trim().toLowerCase();
  if (primary === 'ntnu' || primary === 'gemini') config.primary = primary;
  config.maxConcurrency = Math.round(
    readNumber(process.env.NPC_AI_MAX_CONCURRENCY, config.maxConcurrency, 1, 10),
  );
  config.ntnu.baseUrl = readString(process.env.NTNU_LLM_BASE_URL, config.ntnu.baseUrl).replace(/\/+$/, '');
  config.ntnu.model = readString(process.env.NTNU_LLM_MODEL, config.ntnu.model);
  config.ntnu.timeoutMs = Math.round(
    readNumber(process.env.NTNU_LLM_TIMEOUT_MS, config.ntnu.timeoutMs, 2000, 120_000),
  );
  config.fallback.model = readString(process.env.NPC_FALLBACK_MODEL, config.fallback.model);
  config.fallback.altModel = readString(process.env.NPC_FALLBACK_ALT_MODEL, config.fallback.altModel);
  config.planner.maxOutputTokens = Math.round(
    readNumber(process.env.NPC_PLAN_MAX_OUTPUT_TOKENS, config.planner.maxOutputTokens, 256, 8192),
  );
  config.planner.timeoutMs = Math.round(
    readNumber(process.env.NPC_PLAN_TIMEOUT_MS, config.planner.timeoutMs, 5000, 180_000),
  );
  config.planner.validMs = Math.round(
    readNumber(process.env.NPC_PLAN_VALID_MS, config.planner.validMs, 30_000, 300_000),
  );
  return config;
}

interface Waiter {
  resolve: (release: () => void) => void;
  reject: (error: NpcAiError) => void;
  timer: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  onAbort?: () => void;
}

/** Hard global cap on simultaneous upstream NPC conversations. */
class ConversationLimiter {
  private activeCount = 0;
  private readonly waiters: Waiter[] = [];

  constructor(
    private readonly max: number,
    private readonly maxQueue = 24,
  ) {}

  get active(): number {
    return this.activeCount;
  }

  get queued(): number {
    return this.waiters.length;
  }

  acquire(signal: AbortSignal | undefined, timeoutMs: number, onQueued?: (position: number) => void): Promise<() => void> {
    if (this.activeCount < this.max) {
      this.activeCount += 1;
      return Promise.resolve(this.makeRelease());
    }

    if (this.waiters.length >= this.maxQueue) {
      return Promise.reject(
        new NpcAiError('All NPC conversations are busy. Try again in a moment.', 503, 'ai-busy'),
      );
    }

    return new Promise<() => void>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          this.remove(waiter);
          reject(new NpcAiError('The NPC is still busy. Try again in a moment.', 503, 'ai-queue-timeout'));
        }, timeoutMs),
        signal,
      };
      if (signal) {
        waiter.onAbort = () => {
          this.remove(waiter);
          reject(new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted'));
        };
        if (signal.aborted) {
          waiter.onAbort();
          return;
        }
        signal.addEventListener('abort', waiter.onAbort, { once: true });
      }
      this.waiters.push(waiter);
      onQueued?.(this.waiters.length);
    });
  }

  private remove(waiter: Waiter): void {
    const index = this.waiters.indexOf(waiter);
    if (index >= 0) this.waiters.splice(index, 1);
    clearTimeout(waiter.timer);
    if (waiter.signal && waiter.onAbort) {
      waiter.signal.removeEventListener('abort', waiter.onAbort);
    }
  }

  private makeRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiters.shift();
      if (next) {
        clearTimeout(next.timer);
        if (next.signal && next.onAbort) {
          next.signal.removeEventListener('abort', next.onAbort);
        }
        next.resolve(this.makeRelease());
      } else {
        this.activeCount = Math.max(0, this.activeCount - 1);
      }
    };
  }
}

/**
 * Reads a JSON string value while the object is still being generated. The
 * decoder is restartable: it returns the full decoded prefix each time, and
 * the caller emits only the newly appended characters.
 */
function readPartialJsonString(raw: string, key: string): { text: string; complete: boolean } {
  const keyToken = `"${key}"`;
  const keyIndex = raw.indexOf(keyToken);
  if (keyIndex < 0) return { text: '', complete: false };

  let i = keyIndex + keyToken.length;
  while (i < raw.length && /\s/.test(raw[i])) i += 1;
  if (raw[i] !== ':') return { text: '', complete: false };
  i += 1;
  while (i < raw.length && /\s/.test(raw[i])) i += 1;
  if (raw[i] !== '"') return { text: '', complete: false };
  i += 1;

  let out = '';
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '"') return { text: out, complete: true };
    if (ch !== '\\') {
      out += ch;
      i += 1;
      continue;
    }

    const next = raw[i + 1];
    if (next === undefined) break;
    if (next === 'u') {
      if (i + 5 >= raw.length) break;
      const hex = raw.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 6;
      continue;
    }
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else out += next;
    i += 2;
  }
  return { text: out, complete: false };
}

class PartialJsonStream {
  private readonly emitted: Record<NpcAiDeltaField, number> = { replyNo: 0, replyEn: 0 };
  private readonly values: Record<NpcAiDeltaField, string> = { replyNo: '', replyEn: '' };

  push(raw: string): NpcAiDelta[] {
    const deltas: NpcAiDelta[] = [];
    for (const field of ['replyNo', 'replyEn'] as const) {
      const partial = readPartialJsonString(raw, field);
      if (partial.text.length > this.emitted[field]) {
        deltas.push({ field, text: partial.text.slice(this.emitted[field]) });
        this.emitted[field] = partial.text.length;
      }
      if (partial.text.length > this.values[field].length) this.values[field] = partial.text;
    }
    return deltas;
  }

  get(field: NpcAiDeltaField): string {
    return this.values[field];
  }
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first < 0 || last <= first) return null;
  try {
    const parsed = JSON.parse(raw.slice(first, last + 1)) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function normaliseResult(parsed: Record<string, unknown> | null, partial: PartialJsonStream, input: NpcAiInput): NpcAiReply {
  const replyNo = cleanStr(parsed?.replyNo, 180, partial.get('replyNo'));
  const replyEn = cleanStr(parsed?.replyEn, 180, partial.get('replyEn'));
  if (!replyNo || !replyEn) {
    throw new NpcAiError('The campus AI returned an incomplete reply. Try again.', 502, 'ai-invalid-response');
  }
  const rawMood = cleanStr(parsed?.speakerMood, 24);
  const speakerMood = (MOODS as readonly string[]).includes(rawMood) ? rawMood : undefined;
  const rawDelta = typeof parsed?.deltaAffinity === 'number' && Number.isFinite(parsed.deltaAffinity)
    ? parsed.deltaAffinity
    : 3;
  return {
    replyNo,
    replyEn,
    speakerMood,
    memoryNote: cleanStr(
      parsed?.memoryNote,
      120,
      `Chatted with ${input.partnerName}: "${input.playerMessage.slice(0, 60)}"`,
    ),
    deltaAffinity: Math.max(-15, Math.min(20, Math.round(rawDelta))),
  };
}

function buildPrompt(input: NpcAiInput): { system: string; user: string } {
  const system = [
    'You roleplay one specific real-feeling person in a live campus conversation at NTNU Ålesund, Norway.',
    'You are never a generic assistant or a generic student; use the supplied biography, quirk, hometown, dialect and current life detail.',
    'Return ONLY one compact JSON object, with keys in this exact order:',
    'replyNo (natural everyday Norwegian, at most 25 words),',
    'replyEn (faithful English translation, at most 25 words),',
    'speakerMood (exactly one of Lykkelig, Inspirert, Stressa, Kaffetørst, Forelsket, Yr, Grumpy, Koselig),',
    'memoryNote (short English note about this conversation),',
    'deltaAffinity (integer from -5 to 10).',
    'No markdown, no code fences, no extra keys, no extra text.',
    'Stay in character and answer the player directly.',
    'Specificity rules: never make coffee, studying or the weather your entire personality. Only mention coffee if the player does, your current life detail is about coffee, or the conversation naturally calls for it.',
    'Bring in concrete details from your biography, hometown, dialect, study programme/role, current life detail or signature topic; prefer one vivid detail over three generic ones.',
    'On a bare greeting, react with something happening in your life right now, not a generic "hei, hvordan går det?".',
    'Vary topics across conversations: exams, group projects, family, money, housing, buses, gym, parties, homesickness, northern lights, football, gaming, music, fjord, food, dating, sleep, work shifts.',
    'Write Norwegian bokmål with light, natural dialect colour (not caricature); code-switch naturally if the player mixes languages.',
    'Do not repeat the player\'s words back or use empty filler like "så hyggelig".',
    'If you are faculty or staff, sound like a knowledgeable adult colleague, not a first-year student.',
    'Never mention that you are an AI, a model or a prompt.',
  ].join(' ');

  const memories = input.speaker.recentMemories.length
    ? input.speaker.recentMemories.join(' | ')
    : /professor|amanuensis|førsteamanuensis/i.test(input.speaker.role)
      ? 'Just finished a supervision meeting and is behind on paperwork.'
      : 'Just came from a lecture; the wind off Borgundfjorden is sharp today.';
  const bystander = input.bystander
    ? ` ${input.bystander.name} (${input.bystander.role}) is standing nearby, but do not write a chime-in line; only reply as yourself.`
    : '';
  const history = input.history?.length
    ? `Conversation so far: ${input.history.map((h) => `${h.who}: ${h.text}`).join(' | ')}.`
    : '';
  const profile = [
    input.speaker.age ? `${input.speaker.age} years old` : '',
    input.speaker.hometown ? `from ${input.speaker.hometown}` : '',
    input.speaker.dialect ? `dialect colour: ${input.speaker.dialect}` : '',
    input.speaker.mbtiVoice ? `voice: ${input.speaker.mbtiVoice}` : '',
  ].filter(Boolean).join(', ');
  const user = [
    `Time: ${input.simTimeLabel}. Weather: ${input.weather}.`,
    `You are ${input.speaker.name} (${input.speaker.role}${profile ? `; ${profile}` : ''}; MBTI ${input.speaker.mbti}; mood ${input.speaker.mood}).`,
    input.speaker.backstory ? `Your life so far: ${input.speaker.backstory}` : '',
    input.speaker.quirk ? `Your quirk: ${input.speaker.quirk}` : '',
    input.speaker.lifeGoal ? `Your life goal: ${input.speaker.lifeGoal}` : '',
    input.speaker.lifeDetail ? `What you are dealing with this week: ${input.speaker.lifeDetail}` : '',
    input.speaker.signatureTopic ? `A topic you naturally bring up: ${input.speaker.signatureTopic}` : '',
    `Recent memories: ${memories}.`,
    history,
    input.romanceTier && input.romanceTier !== 'Stranger' ? `Your relationship with ${input.partnerName}: ${input.romanceTier}.` : '',
    `${input.partnerName} just said to you: "${input.playerMessage}"`,
    bystander,
  ].filter(Boolean).join(' ');

  return { system, user };
}


const PLAN_INTENTS: NpcPlanIntent[] = [
  'coffee',
  'vending',
  'study',
  'social',
  'fjord',
  'bus',
  'bench',
  'explore',
  'sleep',
];

function buildPlanPrompt(input: NpcPlanInput): { system: string; user: string } {
  const system = [
    'You are the autonomous daily-life director for the NTNU Ålesund campus.',
    'Plan the next two minutes for every NPC as if they are real students and staff living their own lives.',
    'Return ONLY one compact JSON object: {"plans":[...]} with no markdown, code fences, or commentary.',
    'Each plan has exactly: id, intent, targetId, targetNpcId, willNo, willEn, thoughtNo, thoughtEn, mood, durationSec.',
    'intent must be one of coffee, vending, study, social, fjord, bus, bench, explore, sleep.',
    'At night (22:00–07:00), most NPCs should use intent sleep, targetId a house or building, and mention sleep in will/thought. Outside that window, never use sleep.',
    'targetId must be one of the provided POI ids, or null. Use the POI that fits the intent.',
    'targetNpcId must be one of the provided NPC ids and only for social plans; otherwise null.',
    'willNo and thoughtNo are everyday Norwegian, at most 12 words. willEn and thoughtEn are faithful English, at most 12 words.',
    'For social plans add sayNo/sayEn: a natural short spoken greeting or remark, at most 10 words each. Omit sayNo/sayEn for non-social plans.',
    'mood must be one of Lykkelig, Inspirert, Stressa, Kaffetørst, Forelsket, Yr, Grumpy, Koselig.',
    'durationSec is an integer from 60 to 120.',
    'Respect the time of day, weather, needs, mood, and current activity. Give different NPCs different plans; pair social NPCs sensibly.',
    'Every NPC gets exactly one plan. Use exact ids from the lists.',
    'Make each willNo/thoughtNo specific to that NPC\'s biography, quirk, hometown, life detail or signature topic; never reuse a generic coffee, study or weather line across NPCs.',
    'Coffee is only appropriate when caffeine is genuinely low or that NPC\'s signature topic is coffee. Do not make it the default.',
    'Use at most two plans with the same intent. Vary moods instead of making everyone Kaffetørst.',
    'The Norwegian should sound like a real NTNU Ålesund student or staff member, with local references and light dialect colour, not fake dialect.',
  ].join(' ');

  const npcLines = input.npcs.map((npc) => {
    const n = npc.needs;
    return [
      npc.id,
      npc.name,
      npc.role,
      npc.mbti,
      npc.mood,
      npc.activity,
      `${npc.x.toFixed(1)},${npc.z.toFixed(1)}`,
      `${Math.round(n.energy)}/${Math.round(n.hunger)}/${Math.round(n.social)}/${Math.round(n.knowledge)}/${Math.round(n.nature)}/${Math.round(n.caffeine)}`,
      npc.hometown ?? '',
      npc.dialect ?? '',
      npc.lifeDetail ?? '',
      npc.signatureTopic ?? '',
      npc.backstory ?? '',
      npc.quirk ?? '',
    ].join('|');
  });
  const poiLines = input.pois.map((poi) =>
    [poi.id, poi.kind, poi.label, `${poi.x.toFixed(1)},${poi.z.toFixed(1)}`].join('|'),
  );
  const user = [
    `Time: ${input.simTimeLabel}. Weather: ${input.weather}.`,
    `Return exactly ${input.npcs.length} plans, one per NPC.`,
    'NPCs (id|name|role|mbti|mood|activity|pos|needs energy/hunger/social/knowledge/nature/caffeine|hometown|dialect|life detail|signature topic|backstory|quirk):',
    ...npcLines,
    'POIs (id|kind|label|interaction pos):',
    ...poiLines,
  ].join('\n');
  return { system, user };
}

function parsePlanPayload(raw: string): unknown {
  const text = raw.trim();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Models sometimes wrap JSON in a sentence or code fence.
  }
  const firstObj = text.indexOf('{');
  const lastObj = text.lastIndexOf('}');
  if (firstObj >= 0 && lastObj > firstObj) {
    try {
      return JSON.parse(text.slice(firstObj, lastObj + 1)) as unknown;
    } catch {
      // Try an array next.
    }
  }
  const firstArr = text.indexOf('[');
  const lastArr = text.lastIndexOf(']');
  if (firstArr >= 0 && lastArr > firstArr) {
    try {
      return JSON.parse(text.slice(firstArr, lastArr + 1)) as unknown;
    } catch {
      // Fall through.
    }
  }
  return null;
}

function normalisePlans(payload: unknown, input: NpcPlanInput): NpcPlan[] {
  const rawPlans = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { plans?: unknown }).plans)
      ? ((payload as { plans: unknown[] }).plans)
      : [];
  const poiIds = new Set(input.pois.map((p) => p.id));
  const npcIds = new Set(input.npcs.map((n) => n.id));
  const plans: NpcPlan[] = [];
  const seen = new Set<string>();

  for (const raw of rawPlans) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = cleanStr(item.id, 48);
    if (!npcIds.has(id) || seen.has(id)) continue;
    const rawIntent = cleanStr(item.intent, 24).toLowerCase();
    if (!(PLAN_INTENTS as string[]).includes(rawIntent)) continue;
    const intent = rawIntent as NpcPlanIntent;
    const willNo = cleanStr(item.willNo, 96);
    const willEn = cleanStr(item.willEn, 96);
    if (!willNo || !willEn) continue;
    const thoughtNo = cleanStr(item.thoughtNo, 96, willNo);
    const thoughtEn = cleanStr(item.thoughtEn, 96, willEn);
    const sayNo = intent === 'social' ? cleanStr(item.sayNo, 96) : '';
    const sayEn = intent === 'social' ? cleanStr(item.sayEn, 96) : '';
    const targetEntityId = cleanStr(item.targetEntityId ?? item.targetId, 80);
    const targetNpcId = cleanStr(item.targetNpcId, 48);
    const mood = cleanStr(item.mood, 24);
    plans.push({
      id,
      intent,
      targetEntityId: targetEntityId && poiIds.has(targetEntityId) ? targetEntityId : null,
      targetNpcId:
        intent === 'social' && targetNpcId && targetNpcId !== id && npcIds.has(targetNpcId)
          ? targetNpcId
          : null,
      willNo,
      willEn,
      thoughtNo,
      thoughtEn,
      sayNo: sayNo && sayEn ? sayNo : undefined,
      sayEn: sayNo && sayEn ? sayEn : undefined,
      mood: (MOODS as readonly string[]).includes(mood) ? mood : undefined,
      durationSec: Math.round(readNumber(item.durationSec, 100, 60, 120)),
    });
    seen.add(id);
  }

  if (plans.length === 0) {
    throw new NpcAiError('The campus planner returned no valid NPC plans.', 502, 'plan-invalid-response');
  }
  return plans;
}

function extractGeminiError(err: unknown): { status: number; code: string; message: string } {
  const e = err as { status?: number; code?: string | number; message?: string };
  let status = typeof e?.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 502;
  let code = typeof e?.code === 'string' ? e.code : `GEMMA_HTTP_${status}`;
  let rawMessage = typeof e?.message === 'string' ? e.message : '';

  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      if (parsed.error) {
        if (typeof parsed.error.code === 'number' && parsed.error.code >= 400 && parsed.error.code <= 599) {
          status = parsed.error.code;
        }
        if (typeof parsed.error.status === 'string') code = parsed.error.status;
        if (typeof parsed.error.message === 'string') rawMessage = parsed.error.message;
      } else if (typeof parsed.message === 'string') {
        rawMessage = parsed.message;
      }
    } catch {
      // Keep the raw message.
    }
  }

  return {
    status,
    code,
    message: cleanStr(rawMessage, 240, 'The campus AI request failed.'),
  };
}

function npcReplySchema(): Record<string, unknown> {
  return {
    type: Type.OBJECT,
    properties: {
      replyNo: { type: Type.STRING },
      replyEn: { type: Type.STRING },
      speakerMood: { type: Type.STRING, enum: [...MOODS] },
      memoryNote: { type: Type.STRING },
      deltaAffinity: { type: Type.INTEGER },
    },
    required: ['replyNo', 'replyEn', 'memoryNote', 'deltaAffinity'],
  };
}


function npcPlanSchema(): Record<string, unknown> {
  return {
    type: Type.OBJECT,
    properties: {
      plans: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            intent: { type: Type.STRING, enum: PLAN_INTENTS },
            targetId: { type: Type.STRING },
            targetNpcId: { type: Type.STRING },
            willNo: { type: Type.STRING },
            willEn: { type: Type.STRING },
            thoughtNo: { type: Type.STRING },
            thoughtEn: { type: Type.STRING },
            sayNo: { type: Type.STRING },
            sayEn: { type: Type.STRING },
            mood: { type: Type.STRING, enum: [...MOODS] },
            durationSec: { type: Type.INTEGER },
          },
          required: ['id', 'intent', 'willNo', 'willEn', 'thoughtNo', 'thoughtEn', 'durationSec'],
        },
      },
    },
    required: ['plans'],
  };
}

export class NpcAiService {
  private readonly config: ResolvedConfig;
  private readonly limiter: ConversationLimiter;
  private readonly plannerLimiter: ConversationLimiter;
  private readonly ntnuApiKey: string | null;
  private readonly geminiApiKey: string | null;
  private readonly geminiClient: GoogleGenAI | null;

  constructor() {
    this.config = loadConfig();
    this.limiter = new ConversationLimiter(this.config.maxConcurrency);
    // Bulk routine planning gets its own serial lane so it never occupies one
    // of the two live conversation slots.
    this.plannerLimiter = new ConversationLimiter(1, 4);
    this.ntnuApiKey = normaliseKey(process.env.NTNU_LLM_API_KEY);
    this.geminiApiKey = normaliseKey(process.env.GEMINI_API_KEY);
    this.geminiClient = this.geminiApiKey
      ? new GoogleGenAI({
          apiKey: this.geminiApiKey,
          httpOptions: {
            headers: { 'User-Agent': 'aistudio-build' },
            timeout: this.config.fallback.timeoutMs,
          },
        })
      : null;
  }

  get status(): NpcAiStatus {
    return {
      configured: this.configured,
      provider: this.provider,
      active: this.limiter.active,
      queued: this.limiter.queued,
      maxConcurrency: this.config.maxConcurrency,
      planActive: this.plannerLimiter.active,
      planQueued: this.plannerLimiter.queued,
    };
  }

  get configured(): boolean {
    return this.provider !== 'none';
  }

  get provider(): NpcAiProvider {
    if (this.config.primary === 'ntnu' && this.ntnuApiKey) return 'ntnu';
    if (this.geminiClient) return 'gemini';
    if (this.ntnuApiKey) return 'ntnu';
    return 'none';
  }


  async planRoutines(input: NpcPlanInput): Promise<NpcPlanResult> {
    if (!this.config.planner.enabled) {
      throw new NpcAiError('The campus routine planner is disabled.', 503, 'planner-disabled');
    }
    if (!this.configured) {
      throw new NpcAiError(
        'The campus routine planner needs an AI provider. Set NTNU_LLM_API_KEY or GEMINI_API_KEY.',
        503,
        'ai-unavailable',
      );
    }
    if (input.npcs.length === 0) {
      throw new NpcAiError('No NPCs to plan.', 400, 'planner-empty');
    }

    // Wait for the serialized planner lane briefly; the execution timeout is
    // separate so a queued request cannot sit behind a full 60s plan run and
    // then spend another 60s generating.
    const release = await this.plannerLimiter.acquire(
      undefined,
      Math.min(10_000, this.config.planner.timeoutMs),
    );
    try {
      let primaryError: NpcAiError | null = null;
      if (this.provider === 'ntnu' && this.ntnuApiKey) {
        try {
          const plans = await this.planWithNtnu(input);
          return {
            provider: 'ntnu',
            plans,
            generatedAt: Date.now(),
            validMs: this.config.planner.validMs,
          };
        } catch (err) {
          primaryError = toNpcAiError(err);
          console.warn(
            `[npc-planner] NTNU plan failed (${primaryError.code}); trying Gemini fallback: ${primaryError.message}`,
          );
        }
      }

      if (this.geminiClient) {
        const plans = await this.planWithGemini(input);
        return {
          provider: 'gemini',
          plans,
          generatedAt: Date.now(),
          validMs: this.config.planner.validMs,
        };
      }

      if (primaryError) throw primaryError;
      throw new NpcAiError(
        'The campus routine planner has no AI provider.',
        503,
        'ai-unavailable',
      );
    } finally {
      release();
    }
  }

  private async planWithNtnu(input: NpcPlanInput): Promise<NpcPlan[]> {
    if (!this.ntnuApiKey) throw new NpcAiError('NTNU LLM is not configured.', 503, 'ai-unavailable');
    const { system, user } = buildPlanPrompt(input);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.planner.timeoutMs);
    try {
      const response = await fetch(`${this.config.ntnu.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.ntnuApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.ntnu.model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          stream: false,
          response_format: { type: 'json_object' },
          max_tokens: this.config.planner.maxOutputTokens,
          temperature: this.config.planner.temperature,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw await ntnuHttpError(response);
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content || '';
      return normalisePlans(parsePlanPayload(content), input);
    } catch (err) {
      if (isAbortError(err)) {
        throw new NpcAiError('The campus planner took too long.', 504, 'planner-timeout');
      }
      throw toNpcAiError(err);
    } finally {
      clearTimeout(timeout);
    }
  }

  private async planWithGemini(input: NpcPlanInput): Promise<NpcPlan[]> {
    if (!this.geminiClient) throw new NpcAiError('Gemini is not configured.', 503, 'ai-unavailable');
    const { system, user } = buildPlanPrompt(input);
    const contents = `${system}\n\n${user}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.planner.timeoutMs);
    let model = this.config.fallback.model;
    try {
      const response = await this.geminiClient.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema: npcPlanSchema(),
          maxOutputTokens: this.config.planner.maxOutputTokens,
          abortSignal: controller.signal,
        },
      });
      return normalisePlans(parsePlanPayload(response.text || ''), input);
    } catch (err) {
      if (isAbortError(err)) {
        throw new NpcAiError('The campus planner took too long.', 504, 'planner-timeout');
      }
      const info = extractGeminiError(err);
      if (info.status === 503 || info.status === 429) {
        model = this.config.fallback.altModel;
        try {
          const retry = await this.geminiClient.models.generateContent({
            model,
            contents,
            config: {
              responseMimeType: 'application/json',
              responseSchema: npcPlanSchema(),
              maxOutputTokens: this.config.planner.maxOutputTokens,
              abortSignal: controller.signal,
            },
          });
          return normalisePlans(parsePlanPayload(retry.text || ''), input);
        } catch (retryErr) {
          if (isAbortError(retryErr)) {
            throw new NpcAiError('The campus planner took too long.', 504, 'planner-timeout');
          }
          const retryInfo = extractGeminiError(retryErr);
          throw new NpcAiError(retryInfo.message, retryInfo.status, retryInfo.code);
        }
      }
      throw new NpcAiError(info.message, info.status, info.code);
    } finally {
      clearTimeout(timeout);
    }
  }

  async streamReply(
    input: NpcAiInput,
    handlers: NpcAiStreamHandlers,
  ): Promise<{ provider: Exclude<NpcAiProvider, 'none'>; result: NpcAiReply }> {
    let emitted = false;
    const emit = (delta: NpcAiDelta) => {
      emitted = true;
      handlers.onDelta(delta);
    };

    let primaryError: NpcAiError | null = null;
    if (this.provider === 'ntnu' && this.ntnuApiKey) {
      try {
        const result = await this.streamFromNtnu(input, handlers, emit);
        return { provider: 'ntnu', result };
      } catch (err) {
        if (isAbortError(err) || handlers.signal?.aborted) {
          throw new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted');
        }
        primaryError = toNpcAiError(err);
        if (emitted) throw primaryError;
        console.warn(`[npc-ai] NTNU primary failed (${primaryError.code}); trying Gemini fallback: ${primaryError.message}`);
      }
    }

    if (this.geminiClient) {
      const result = await this.completeWithGeminiFallback(input, handlers);
      emit({ field: 'replyNo', text: result.replyNo });
      emit({ field: 'replyEn', text: result.replyEn });
      return { provider: 'gemini', result };
    }

    if (primaryError) throw primaryError;
    throw new NpcAiError(
      'NPC dialogue needs an AI provider. Set NTNU_LLM_API_KEY or GEMINI_API_KEY on the server.',
      503,
      'ai-unavailable',
    );
  }

  private async streamFromNtnu(
    input: NpcAiInput,
    handlers: NpcAiStreamHandlers,
    emit: (delta: NpcAiDelta) => void,
  ): Promise<NpcAiReply> {
    if (!this.ntnuApiKey) throw new NpcAiError('NTNU LLM is not configured.', 503, 'ai-unavailable');

    const release = await this.limiter.acquire(
      handlers.signal,
      this.config.ntnu.queueTimeoutMs,
      handlers.onQueued,
    );
    const controller = new AbortController();
    const abortFromClient = () => controller.abort();
    if (handlers.signal) {
      if (handlers.signal.aborted) {
        release();
        throw new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted');
      }
      handlers.signal.addEventListener('abort', abortFromClient, { once: true });
    }
    const timeout = setTimeout(() => controller.abort(), this.config.ntnu.timeoutMs);

    try {
      const { system, user } = buildPrompt(input);
      const response = await fetch(`${this.config.ntnu.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.ntnuApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.ntnu.model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          stream: true,
          response_format: { type: 'json_object' },
          max_tokens: this.config.ntnu.maxOutputTokens,
          temperature: this.config.ntnu.temperature,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw await ntnuHttpError(response);
      }
      if (!response.body) {
        throw new NpcAiError('The NTNU LLM returned an empty stream.', 502, 'ai-empty-stream');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const partial = new PartialJsonStream();
      let raw = '';
      let buffer = '';
      let finished = false;

      while (!finished) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            finished = true;
            break;
          }
          if (!data) continue;
          let content = '';
          try {
            const event = JSON.parse(data) as {
              choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
            };
            content = event.choices?.[0]?.delta?.content ?? '';
          } catch {
            continue;
          }
          if (!content) continue;
          raw += content;
          for (const delta of partial.push(raw)) emit(delta);
        }
      }

      if (!raw.trim()) {
        throw new NpcAiError('The NTNU LLM returned no text.', 502, 'ai-empty-response');
      }
      const parsed = parseJsonObject(raw);
      const result = normaliseResult(parsed, partial, input);
      // If the model ignored the requested key order, ensure every character
      // still reaches the client after the stream settles.
      const noDelta = result.replyNo.slice(partial.get('replyNo').length);
      const enDelta = result.replyEn.slice(partial.get('replyEn').length);
      if (noDelta) emit({ field: 'replyNo', text: noDelta });
      if (enDelta) emit({ field: 'replyEn', text: enDelta });
      return result;
    } catch (err) {
      if (isAbortError(err)) {
        if (handlers.signal?.aborted) {
          throw new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted');
        }
        throw new NpcAiError('The campus AI took too long to answer. Try again.', 504, 'ai-timeout');
      }
      throw toNpcAiError(err);
    } finally {
      clearTimeout(timeout);
      handlers.signal?.removeEventListener('abort', abortFromClient);
      release();
    }
  }

  private async completeWithGeminiFallback(input: NpcAiInput, handlers: NpcAiStreamHandlers): Promise<NpcAiReply> {
    if (!this.geminiClient) throw new NpcAiError('Gemini is not configured.', 503, 'ai-unavailable');
    const signal = handlers.signal;
    if (signal?.aborted) throw new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted');

    const release = await this.limiter.acquire(signal, this.config.ntnu.queueTimeoutMs, handlers.onQueued);
    const { system, user } = buildPrompt(input);
    const contents = `${system}\n\n${user}`;
    let model = this.config.fallback.model;
    try {
      const response = await this.geminiClient.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema: npcReplySchema(),
          maxOutputTokens: this.config.fallback.maxOutputTokens,
          abortSignal: signal,
        },
      });
      const parsed = parseJsonObject(response.text || '');
      return normaliseResult(parsed, new PartialJsonStream(), input);
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        throw new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted');
      }
      const info = extractGeminiError(err);
      if (info.status === 503 || info.status === 429) {
        model = this.config.fallback.altModel;
        try {
          const retry = await this.geminiClient.models.generateContent({
            model,
            contents,
            config: {
              responseMimeType: 'application/json',
              responseSchema: npcReplySchema(),
              maxOutputTokens: this.config.fallback.maxOutputTokens,
              abortSignal: signal,
            },
          });
          const parsed = parseJsonObject(retry.text || '');
          return normaliseResult(parsed, new PartialJsonStream(), input);
        } catch (retryErr) {
          if (isAbortError(retryErr) || signal?.aborted) {
            throw new NpcAiError('NPC conversation cancelled.', 499, 'client-aborted');
          }
          const retryInfo = extractGeminiError(retryErr);
          throw new NpcAiError(retryInfo.message, retryInfo.status, retryInfo.code);
        }
      }
      throw new NpcAiError(info.message, info.status, info.code);
    } finally {
      release();
    }
  }
}

function normaliseKey(raw: string | undefined): string | null {
  const key = raw?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

function toNpcAiError(err: unknown): NpcAiError {
  if (err instanceof NpcAiError) return err;
  const e = err as { status?: number; code?: string | number; message?: string };
  const status = typeof e?.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 502;
  return new NpcAiError(
    cleanStr(e?.message, 240, 'The campus AI request failed.'),
    status,
    typeof e?.code === 'string' ? e.code : 'ai-upstream-error',
  );
}

async function ntnuHttpError(response: Response): Promise<NpcAiError> {
  let message = `NTNU LLM HTTP ${response.status}`;
  try {
    const body = (await response.json()) as { error?: { message?: string }; message?: string };
    message = cleanStr(body.error?.message || body.message, 240, message);
  } catch {
    try {
      message = cleanStr(await response.text(), 240, message);
    } catch {
      // Keep the status message.
    }
  }
  return new NpcAiError(message, response.status, `ntnu-http-${response.status}`);
}
