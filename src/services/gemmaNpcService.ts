import type { MoodType, NpcAgent } from '../sim/types';
import { getNpcLore, getNpcStudentLife, MBTI_VOICE_HINTS } from '../sim/npcBackstories';
import type { RomanceTier } from '../sim/gameplayStore';

export type GemmaModelId = 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';

export interface GemmaConversationResult {
  replyNo: string;
  replyEn: string;
  speakerMood?: MoodType;
  memoryNote: string;
  chimeInNo?: string;
  chimeInEn?: string;
  deltaAffinity: number;
  romanceDelta?: number;
  suggestedReplies?: string[];
}

export interface GemmaServiceResponse<T> {
  ok: boolean;
  model?: string;
  cached?: boolean;
  usage?: { promptTokens: number; outputTokens: number };
  result?: T;
  error?: string;
  code?: string;
}

export interface GemmaHealthStatus {
  configured: boolean;
  defaultModel: GemmaModelId;
  models: GemmaModelId[];
}

export interface NpcConversationParams {
  speaker: NpcAgent;
  partnerName: string;
  playerMessage: string;
  bystander?: NpcAgent | null;
  weather: string;
  simTimeLabel: string;
  model?: GemmaModelId;
  romanceTier?: RomanceTier;
  romanceScore?: number;
  history?: { who: string; text: string }[];
}

export interface NpcStreamHandlers {
  onDelta?: (field: 'replyNo' | 'replyEn', text: string) => void;
  onQueued?: (position: number) => void;
  signal?: AbortSignal;
}

export async function fetchGemmaHealth(): Promise<GemmaHealthStatus> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) {
      return {
        configured: false,
        defaultModel: 'gemini-3.1-flash-lite',
        models: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
      };
    }
    const data = (await res.json()) as {
      gemmaConfigured?: boolean;
      defaultGemmaModel?: GemmaModelId;
      gemmaModels?: GemmaModelId[];
    };
    return {
      configured: Boolean(data.gemmaConfigured),
      defaultModel: data.defaultGemmaModel || 'gemini-3.1-flash-lite',
      models:
        Array.isArray(data.gemmaModels) && data.gemmaModels.length > 0
          ? data.gemmaModels
          : ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
    };
  } catch {
    return {
      configured: false,
      defaultModel: 'gemini-3.1-flash-lite',
      models: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
    };
  }
}

function buildNpcPayload(params: NpcConversationParams) {
  const lore = getNpcLore(params.speaker.id);
  const life = getNpcStudentLife(params.speaker.id);
  const mbtiVoice = MBTI_VOICE_HINTS[params.speaker.personality.mbti] || 'friendly student';
  return {
    model: params.model || 'gemini-3.1-flash-lite',
    weather: params.weather,
    simTimeLabel: params.simTimeLabel,
    partnerName: params.partnerName,
    playerMessage: params.playerMessage,
    romanceTier: params.romanceTier || 'Stranger',
    romanceScore: params.romanceScore ?? 0,
    history: (params.history || []).slice(-3),
    speaker: {
      id: params.speaker.id,
      name: params.speaker.name,
      role: params.speaker.role,
      age: params.speaker.age,
      mbti: params.speaker.personality.mbti,
      mbtiVoice,
      mood: params.speaker.mood,
      lifeGoalEn: params.speaker.lifeGoalEn,
      backstoryEn: lore.backstoryEn,
      quirk: lore.quirk,
      hometown: life.hometown,
      dialect: life.dialect,
      lifeDetail: life.lifeDetail,
      signatureTopic: life.signatureTopic,
      recentMemories: (params.speaker.lifeMemories || []).slice(0, 2),
    },
    bystander: params.bystander
      ? {
          id: params.bystander.id,
          name: params.bystander.name,
          role: params.bystander.role,
          mbti: params.bystander.personality.mbti,
        }
      : null,
  };
}

export async function requestNpcGemmaConversation(
  params: NpcConversationParams,
): Promise<GemmaServiceResponse<GemmaConversationResult>> {
  try {
    const res = await fetch('/api/npc/converse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildNpcPayload(params)),
    });
    const data = (await res.json()) as {
      model?: string;
      cached?: boolean;
      usage?: { promptTokens: number; outputTokens: number };
      result?: GemmaConversationResult;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.result) {
      return {
        ok: false,
        model: data.model,
        error: data.error || `Request failed (${res.status})`,
        code: data.code || `HTTP_${res.status}`,
      };
    }
    return {
      ok: true,
      model: data.model,
      cached: Boolean(data.cached),
      usage: data.usage,
      result: data.result,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling the NPC AI',
      code: 'NETWORK_ERROR',
    };
  }
}

/**
 * Streams the reply from /api/npc/converse/stream. The server sends partial
 * replyNo/replyEn deltas as the model writes, then one `done` event with the
 * fully parsed result. The UI can therefore type the bubble as it arrives while
 * still using the final structured result for affinity/romance state.
 */
export async function requestNpcGemmaConversationStream(
  params: NpcConversationParams,
  handlers: NpcStreamHandlers = {},
): Promise<GemmaServiceResponse<GemmaConversationResult>> {
  try {
    const res = await fetch('/api/npc/converse/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildNpcPayload(params)),
      signal: handlers.signal,
    });
    if (!res.ok) {
      let error = `Request failed (${res.status})`;
      let code = `HTTP_${res.status}`;
      try {
        const data = (await res.json()) as { error?: string; code?: string; model?: string };
        error = data.error || error;
        code = data.code || code;
      } catch {
        // Non-JSON error body; keep the status text.
      }
      return { ok: false, error, code };
    }
    if (!res.body) {
      return {
        ok: false,
        error: 'This browser cannot read the streamed NPC response.',
        code: 'STREAM_UNAVAILABLE',
      };
    }

    let buffer = '';
    const streamState: {
      done: { provider?: string; result?: GemmaConversationResult } | null;
      error: { error?: string; code?: string } | null;
    } = { done: null, error: null };

    const consume = (block: string) => {
      let event = 'message';
      let data = '';
      for (const rawLine of block.split('\n')) {
        const line = rawLine.replace(/\r$/, '');
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += (data ? '\n' : '') + line.slice(5).trim();
      }
      if (!data) return;
      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        return;
      }
      if (event === 'delta') {
        const delta = payload as { field?: string; text?: string };
        if (
          (delta.field === 'replyNo' || delta.field === 'replyEn') &&
          typeof delta.text === 'string' &&
          delta.text.length > 0
        ) {
          handlers.onDelta?.(delta.field, delta.text);
        }
      } else if (event === 'queued') {
        const queued = payload as { position?: number };
        if (typeof queued.position === 'number') handlers.onQueued?.(queued.position);
      } else if (event === 'done') {
        streamState.done = payload as { provider?: string; result?: GemmaConversationResult };
      } else if (event === 'error') {
        streamState.error = payload as { error?: string; code?: string };
      }
    };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        consume(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    buffer = buffer.replace(/\r\n/g, '\n');
    if (buffer.trim()) consume(buffer);

    if (streamState.error) {
      return {
        ok: false,
        error: streamState.error.error || 'The campus AI stream failed.',
        code: streamState.error.code || 'STREAM_ERROR',
      };
    }
    if (!streamState.done?.result) {
      return {
        ok: false,
        error: 'The campus AI stream ended without a reply.',
        code: 'EMPTY_STREAM',
      };
    }
    return {
      ok: true,
      model: streamState.done.provider,
      result: streamState.done.result,
    };
  } catch (err) {
    if (handlers.signal?.aborted) {
      return { ok: false, error: 'NPC conversation cancelled.', code: 'ABORTED' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling the NPC AI',
      code: 'NETWORK_ERROR',
    };
  }
}
