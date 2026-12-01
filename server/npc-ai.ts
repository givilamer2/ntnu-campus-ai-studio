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
    name: string;
    role: string;
    mbti: string;
    mood: string;
    recentMemories: string[];
  };
  partnerName: string;
  playerMessage: string;
  bystander?: { name: string; role: string } | null;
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
}

const DEFAULT_CONFIG: ResolvedConfig = {
  primary: 'ntnu',
  maxConcurrency: 3,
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
    'You roleplay a grounded live campus conversation at NTNU Ålesund.',
    'You are the student described by the context, never an assistant.',
    'Return ONLY one compact JSON object, with keys in this exact order:',
    'replyNo (natural everyday Norwegian, at most 25 words),',
    'replyEn (faithful English translation, at most 25 words),',
    'speakerMood (exactly one of Lykkelig, Inspirert, Stressa, Kaffetørst, Forelsket, Yr, Grumpy, Koselig),',
    'memoryNote (short English note about this conversation),',
    'deltaAffinity (integer from -5 to 10).',
    'No markdown, no code fences, no extra keys, no extra text.',
    'Answer the player directly and stay in character.',
  ].join(' ');

  const memories = input.speaker.recentMemories.length
    ? input.speaker.recentMemories.join(' | ')
    : 'Just finished morning coffee at Ankeret.';
  const bystander = input.bystander
    ? ` ${input.bystander.name} (${input.bystander.role}) is standing nearby, but do not write a chime-in line; only reply as yourself.`
    : '';
  const user = [
    `Time: ${input.simTimeLabel}. Weather: ${input.weather}.`,
    `You are ${input.speaker.name} (${input.speaker.role}, MBTI ${input.speaker.mbti}, mood ${input.speaker.mood}).`,
    `Recent memories: ${memories}.`,
    `${input.partnerName} just said to you: "${input.playerMessage}"`,
    bystander,
  ].join(' ');

  return { system, user };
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

export class NpcAiService {
  private readonly config: ResolvedConfig;
  private readonly limiter: ConversationLimiter;
  private readonly ntnuApiKey: string | null;
  private readonly geminiApiKey: string | null;
  private readonly geminiClient: GoogleGenAI | null;

  constructor() {
    this.config = loadConfig();
    this.limiter = new ConversationLimiter(this.config.maxConcurrency);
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
