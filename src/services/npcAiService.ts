import { formatSimTime, personalityToMbti } from '../sim/campusEngine';
import type { MoodType, NpcAgent, SimulationState } from '../sim/types';

/**
 * Browser client for the server-owned NPC AI. The player never chooses a
 * provider or model; config/npc-ai.json on the server decides. The server
 * streams reply text so the NPC bubble can be typed out at speaking speed.
 */

export type NpcAiProvider = 'ntnu' | 'gemini' | 'none';

export interface NpcAiHealth {
  configured: boolean;
  provider: NpcAiProvider;
  active: number;
  queued: number;
  maxConcurrency: number;
}

export interface NpcReplyResult {
  replyNo: string;
  replyEn: string;
  speakerMood?: MoodType;
  memoryNote: string;
  deltaAffinity: number;
}

export type NpcReplyField = 'replyNo' | 'replyEn';

export interface NpcStreamHandlers {
  onQueued?: (position: number) => void;
  onDelta: (field: NpcReplyField, text: string) => void;
  onDone: (result: NpcReplyResult, provider: Exclude<NpcAiProvider, 'none'>) => void;
}

export class NpcAiApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'NpcAiApiError';
    this.status = status;
    this.code = code;
  }
}

export async function fetchNpcAiHealth(signal?: AbortSignal): Promise<NpcAiHealth> {
  const res = await fetch('/api/health', { signal });
  if (!res.ok) {
    throw new NpcAiApiError(`Health check failed (${res.status})`, res.status, 'HEALTH_HTTP_ERROR');
  }
  const data = (await res.json()) as {
    npcConfigured?: boolean;
    npcProvider?: NpcAiProvider;
    npcActive?: number;
    npcQueued?: number;
    npcMaxConcurrency?: number;
  };
  const provider: NpcAiProvider =
    data.npcProvider === 'ntnu' || data.npcProvider === 'gemini' || data.npcProvider === 'none'
      ? data.npcProvider
      : data.npcConfigured
        ? 'ntnu'
        : 'none';
  return {
    configured: Boolean(data.npcConfigured) || provider !== 'none',
    provider,
    active: Number(data.npcActive) || 0,
    queued: Number(data.npcQueued) || 0,
    maxConcurrency: Number(data.npcMaxConcurrency) || 3,
  };
}

export async function streamNpcConversation(
  opts: {
    speaker: NpcAgent;
    partnerName: string;
    playerMessage: string;
    bystander?: NpcAgent | null;
    state: SimulationState;
    signal?: AbortSignal;
  },
  handlers: NpcStreamHandlers,
): Promise<void> {
  const { speaker, partnerName, playerMessage, bystander, state, signal } = opts;

  const res = await fetch('/api/npc/converse/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      speaker: {
        name: speaker.name,
        role: speaker.role,
        mbti: speaker.personality.mbti || personalityToMbti(speaker.personality),
        mood: speaker.mood,
        recentMemories: (speaker.lifeMemories || []).slice(0, 4),
      },
      partnerName,
      playerMessage,
      bystander: bystander
        ? {
            name: bystander.name,
            role: bystander.role,
          }
        : null,
      weather: state.weather,
      simTimeLabel: formatSimTime(state.simMinuteOfDay),
    }),
  });

  if (!res.ok) {
    const payload = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new NpcAiApiError(
      payload.error || `NPC conversation failed (${res.status})`,
      res.status,
      payload.code || 'NPC_CONVERSE_ERROR',
    );
  }
  if (!res.body) {
    throw new NpcAiApiError('NPC conversation stream was empty.', 502, 'NPC_EMPTY_STREAM');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let eventName = 'message';
  let completed = false;
  let streamError: NpcAiApiError | null = null;

  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline >= 0) {
      const rawLine = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
      const line = rawLine.replace(/\r$/, '');
      if (line === '') {
        eventName = 'message';
        continue;
      }
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;

      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        continue;
      }

      if (eventName === 'delta') {
        const delta = payload as { field?: NpcReplyField; text?: string };
        if ((delta.field === 'replyNo' || delta.field === 'replyEn') && typeof delta.text === 'string') {
          handlers.onDelta(delta.field, delta.text);
        }
      } else if (eventName === 'queued') {
        const queued = payload as { position?: number };
        handlers.onQueued?.(Number(queued.position) || 1);
      } else if (eventName === 'done') {
        const done = payload as { provider?: Exclude<NpcAiProvider, 'none'>; result?: NpcReplyResult };
        if (done.result) {
          completed = true;
          handlers.onDone(done.result, done.provider === 'gemini' ? 'gemini' : 'ntnu');
        }
      } else if (eventName === 'error') {
        const error = payload as { error?: string; code?: string };
        streamError = new NpcAiApiError(
          error.error || 'The campus AI request failed.',
          502,
          error.code || 'NPC_STREAM_ERROR',
        );
      }
    }
  }

  if (streamError) throw streamError;
  if (!completed) {
    throw new NpcAiApiError('The campus AI reply ended early. Try again.', 502, 'NPC_STREAM_INCOMPLETE');
  }
}
