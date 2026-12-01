import { formatSimTime, personalityToMbti } from '../sim/campusEngine';
import type { MoodType, NpcAgent, SimulationState } from '../sim/types';

export type GemmaModelId = 'gemma-4-26b-a4b-it' | 'gemma-4-31b-it';

export interface GemmaHealthStatus {
  /** True when the Gemma API key is present. */
  gemmaConfigured: boolean;
  /** True when NPC dialogue is usable (Gemma or the local fallback brain). */
  dialogueAvailable: boolean;
  provider: 'gemma' | 'local';
  defaultModel: GemmaModelId;
  models: GemmaModelId[];
}

export interface GemmaConverseResult {
  replyNo: string;
  replyEn: string;
  speakerMood?: MoodType;
  memoryNote: string;
  chimeInNo?: string;
  chimeInEn?: string;
  deltaAffinity: number;
}

export class GemmaApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'GemmaApiError';
    this.status = status;
    this.code = code;
  }
}

export async function fetchGemmaHealth(signal?: AbortSignal): Promise<GemmaHealthStatus> {
  const res = await fetch('/api/health', { signal });
  if (!res.ok) {
    throw new GemmaApiError(`Health check failed (${res.status})`, res.status, 'HEALTH_HTTP_ERROR');
  }
  const data = (await res.json()) as {
    gemmaConfigured?: boolean;
    npcDialogue?: boolean;
    localNpcFallback?: boolean;
    defaultGemmaModel?: GemmaModelId;
    gemmaModels?: GemmaModelId[];
  };
  const gemmaConfigured = Boolean(data.gemmaConfigured);
  return {
    gemmaConfigured,
    dialogueAvailable: Boolean(data.npcDialogue) || gemmaConfigured,
    provider: gemmaConfigured ? 'gemma' : 'local',
    defaultModel: data.defaultGemmaModel || 'gemma-4-26b-a4b-it',
    models: Array.isArray(data.gemmaModels) && data.gemmaModels.length > 0
      ? data.gemmaModels
      : ['gemma-4-26b-a4b-it', 'gemma-4-31b-it'],
  };
}

export async function requestGemmaConversation(opts: {
  speaker: NpcAgent;
  partnerName: string;
  playerMessage: string;
  bystander?: NpcAgent | null;
  state: SimulationState;
  model?: GemmaModelId;
  signal?: AbortSignal;
}): Promise<{ model: GemmaModelId; result: GemmaConverseResult; fallback?: boolean; warning?: string }> {
  const { speaker, partnerName, playerMessage, bystander, state, model = 'gemma-4-26b-a4b-it', signal } = opts;

  const res = await fetch('/api/npc/converse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model,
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

  const payload = (await res.json().catch(() => ({}))) as {
    model?: GemmaModelId;
    result?: GemmaConverseResult;
    error?: string;
    code?: string;
    fallback?: boolean;
    warning?: string;
  };
  if (!res.ok || !payload.result) {
    throw new GemmaApiError(
      payload.error || `Gemma 4 Converse HTTP ${res.status}`,
      res.status,
      payload.code || 'GEMMA_CONVERSE_ERROR',
    );
  }
  return {
    model: payload.model || model,
    result: payload.result,
    fallback: Boolean(payload.fallback),
    warning: payload.warning,
  };
}
