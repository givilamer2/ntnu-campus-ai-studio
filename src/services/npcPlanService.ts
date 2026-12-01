import type { MoodType } from '../sim/types';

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

export interface NpcPlanRequest {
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
  mood?: MoodType;
  durationSec: number;
}

export interface NpcPlanResponse {
  ok: boolean;
  provider?: string;
  plans?: NpcPlan[];
  generatedAt?: number;
  validMs?: number;
  error?: string;
  code?: string;
}

/**
 * Bulk routine request. This is deliberately separate from the live chat
 * stream: the server gives it a serialized lane, so 36 NPC plans cannot occupy
 * the two slots reserved for player conversations.
 */
export async function requestNpcPlans(input: NpcPlanRequest): Promise<NpcPlanResponse> {
  const controller = new AbortController();
  // The server uses a 10s planner queue plus a 60s execution budget.
  const timer = window.setTimeout(() => controller.abort(), 80_000);
  try {
    const res = await fetch('/api/npc/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    const data = (await res.json()) as NpcPlanResponse;
    if (!res.ok || !data.ok || !Array.isArray(data.plans)) {
      return {
        ok: false,
        error: data.error || `Planner request failed (${res.status})`,
        code: data.code || `HTTP_${res.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling the NPC planner',
      code: 'NETWORK_ERROR',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
