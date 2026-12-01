import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { formatSimTime } from '../sim/campusEngine';
import {
  MOOD_TRANSLATIONS,
  type MoodType,
  type NpcAiIntent,
  type NpcAiPlan,
  type SimulationState,
} from '../sim/types';
import { getSkyState } from '../services/astronomy';
import { requestNpcPlans } from '../services/npcPlanService';
import { getNpcLore, getNpcStudentLife } from '../sim/npcBackstories';

const PLAN_POI_KINDS = new Set([
  'building',
  'house',
  'boathouse',
  'boat',
  'bus_stop',
  'vending',
  'bench',
  'terrace',
  'plaza',
  'build_prop',
]);

const MOODS = new Set(Object.keys(MOOD_TRANSLATIONS));
const INTENTS = new Set<NpcAiIntent>([
  'coffee',
  'vending',
  'study',
  'social',
  'fjord',
  'bus',
  'bench',
  'explore',
  'sleep',
]);

interface NpcRoutineDirectorOptions {
  simRef: MutableRefObject<SimulationState>;
  enabled: boolean;
  onTick: () => void;
  worldId?: string;
}

/**
 * Client half of the bulk NPC director. Every ~100 seconds it sends the current
 * campus snapshot to the serialized planner and applies one AI-authored goal
 * per NPC. Live player conversations set aiInteractionUntil and are skipped.
 */
export function useNpcRoutineDirector({
  simRef,
  enabled,
  onTick,
  worldId = 'ntnu-campus',
}: NpcRoutineDirectorOptions): void {
  const inFlightRef = useRef(false);
  const lastRequestAtRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let retryTimer: number | null = null;

    function scheduleRetry() {
      if (cancelled || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void refresh();
      }, 30_000);
    }

    async function refresh() {
      if (cancelled || inFlightRef.current || document.visibilityState === 'hidden') return;
      const sim = simRef.current;
      if (!sim || sim.npcs.length === 0) return;

      const npcs = sim.npcs.map((npc) => {
        const life = getNpcStudentLife(npc.id);
        const lore = getNpcLore(npc.id);
        return {
        id: npc.id,
        name: npc.name,
        role: npc.role,
        mbti: npc.personality.mbti,
        mood: npc.mood,
        activity: npc.state,
        hometown: life.hometown,
        dialect: life.dialect,
        lifeDetail: life.lifeDetail,
        signatureTopic: life.signatureTopic,
        backstory: lore.backstoryEn,
        quirk: lore.quirk,
        x: Math.round(npc.x * 10) / 10,
        z: Math.round(npc.z * 10) / 10,
        needs: {
          energy: Math.round(npc.needs.energy),
          hunger: Math.round(npc.needs.hunger),
          social: Math.round(npc.needs.social),
          knowledge: Math.round(npc.needs.knowledge),
          nature: Math.round(npc.needs.nature),
          caffeine: Math.round(npc.needs.caffeine),
        },
        };
      });
      const pois = sim.hitboxes
        .filter((h) => h.interactable && PLAN_POI_KINDS.has(h.kind))
        .slice(0, 60)
        .map((h) => ({
          id: h.id,
          kind: h.kind,
          label: h.label,
          x: Math.round(h.interactionSpotX * 10) / 10,
          z: Math.round(h.interactionSpotZ * 10) / 10,
        }));
      if (pois.length === 0) return;

      inFlightRef.current = true;
      lastRequestAtRef.current = Date.now();
      try {
        const sky = getSkyState(new Date());
        const weather =
          sim.weather === 'sun' && sky.sun.altitude < -2 ? 'clear night' : sim.weather;
        const response = await requestNpcPlans({
          worldId,
          simTimeLabel: formatSimTime(sim.simMinuteOfDay),
          weather,
          npcs,
          pois,
        });
        if (cancelled) return;
        if (!response.ok || !response.plans?.length) {
          if (!response.ok) {
            console.warn('[npc-director] planner unavailable:', response.error || response.code);
          }
          // Retry sooner than the 100s cadence, but never hammer a down provider.
          scheduleRetry();
          return;
        }
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }

        const now = Date.now();
        const validMs = Math.max(30_000, Math.min(120_000, response.validMs || 120_000));
        let applied = 0;
        for (const plan of response.plans) {
          if (
            !plan ||
            typeof plan.id !== 'string' ||
            typeof plan.willNo !== 'string' ||
            typeof plan.willEn !== 'string'
          ) {
            continue;
          }
          const willNo = plan.willNo.trim();
          const willEn = plan.willEn.trim();
          if (!willNo || !willEn) continue;
          const npc = sim.npcs.find((n) => n.id === plan.id);
          if (!npc) continue;
          // A live player conversation always wins over the background plan.
          if (
            (npc.pauseForPlayerTimer ?? 0) > 0 ||
            (npc.aiInteractionUntil ?? 0) > now ||
            npc.speechTimer > 0
          ) {
            continue;
          }
          const intent = INTENTS.has(plan.intent) ? plan.intent : 'explore';
          const mood = plan.mood && MOODS.has(plan.mood) ? (plan.mood as MoodType) : undefined;
          const thoughtNo =
            typeof plan.thoughtNo === 'string' && plan.thoughtNo.trim()
              ? plan.thoughtNo.trim()
              : willNo;
          const thoughtEn =
            typeof plan.thoughtEn === 'string' && plan.thoughtEn.trim()
              ? plan.thoughtEn.trim()
              : willEn;
          const aiPlan: NpcAiPlan = {
            intent,
            targetEntityId: plan.targetEntityId || null,
            targetNpcId: plan.targetNpcId || null,
            willNo,
            willEn,
            thoughtNo,
            thoughtEn,
            sayNo: typeof plan.sayNo === 'string' ? plan.sayNo : undefined,
            sayEn: typeof plan.sayEn === 'string' ? plan.sayEn : undefined,
            mood,
            durationSec: Math.max(60, Math.min(120, Math.round(plan.durationSec || 100))),
            expiresAt: now + validMs,
            generatedAt: response.generatedAt || now,
            source: 'bulk',
          };
          npc.aiPlan = aiPlan;
          npc.currentWillNo = willNo.slice(0, 95);
          npc.currentWillEn = willEn.slice(0, 95);
          npc.thoughtNo = thoughtNo.slice(0, 95);
          npc.thoughtEn = thoughtEn.slice(0, 95);
          npc.thoughtTimer = Math.max(npc.thoughtTimer, 120);
          if (mood) npc.mood = mood;
          npc.willSource = 'gemma4';
          npc.aiBrainUpdatedMs = now;
          if (
            npc.state !== 'inside_building' &&
            npc.state !== 'riding_bus' &&
            npc.state !== 'driving_car' &&
            npc.state !== 'riding_bike'
          ) {
            npc.stateTimer = Math.min(npc.stateTimer, 1.5);
          }
          applied += 1;
        }
        if (applied > 0) onTick();
      } catch (err) {
        console.warn('[npc-director] plan request failed:', err instanceof Error ? err.message : err);
        scheduleRetry();
      } finally {
        inFlightRef.current = false;
      }
    }

    const initial = window.setTimeout(() => void refresh(), 5_000);
    const interval = window.setInterval(() => void refresh(), 100_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRequestAtRef.current > 65_000) {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(initial);
      window.clearInterval(interval);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, onTick, simRef, worldId]);
}
