import type { MoodType, NpcAgent, WeatherType } from '../sim/types';
import { getNpcLore, MBTI_VOICE_HINTS } from '../sim/npcBackstories';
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

export async function requestNpcGemmaConversation(params: {
  speaker: NpcAgent;
  partnerName: string;
  playerMessage: string;
  bystander?: NpcAgent | null;
  weather: WeatherType;
  simTimeLabel: string;
  model?: GemmaModelId;
  romanceTier?: RomanceTier;
  romanceScore?: number;
  history?: { who: string; text: string }[];
}): Promise<GemmaServiceResponse<GemmaConversationResult>> {
  try {
    const lore = getNpcLore(params.speaker.id);
    const mbtiVoice = MBTI_VOICE_HINTS[params.speaker.personality.mbti] || 'friendly student';
    const res = await fetch('/api/npc/converse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
          mbti: params.speaker.personality.mbti,
          mbtiVoice,
          mood: params.speaker.mood,
          lifeGoalEn: params.speaker.lifeGoalEn,
          backstoryEn: lore.backstoryEn,
          quirk: lore.quirk,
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
      }),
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
      error: err instanceof Error ? err.message : 'Network error calling Gemini API',
      code: 'NETWORK_ERROR',
    };
  }
}
