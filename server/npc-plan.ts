import { NpcAiService, type NpcPlanInput, type NpcPlanResult } from './npc-ai.ts';

interface CachedPlan {
  result: NpcPlanResult;
  expiresAt: number;
  signature: string;
  input: NpcPlanInput;
}

/**
 * Serialized bulk-routine lane. Live conversations have their own limiter in
 * NpcAiService, so planning 36 NPCs can never steal one of the three chat slots.
 * The interval is the "dedicated thread": it refreshes the last snapshot before
 * it expires, which keeps a 2-minute plan ready for the next client tick.
 */
export class NpcPlanDirector {
  private readonly cache = new Map<string, CachedPlan>();
  private readonly inflight = new Map<string, Promise<NpcPlanResult>>();
  private readonly snapshots = new Map<string, { input: NpcPlanInput; seenAt: number }>();
  private readonly retryAfter = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastGeneratedAt = 0;

  constructor(private readonly ai: NpcAiService) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.prefetch(), 15_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  get status(): {
    worlds: number;
    active: number;
    inflight: boolean;
    lastGeneratedAt: number;
  } {
    return {
      worlds: this.snapshots.size,
      active: this.ai.status.planActive,
      inflight: this.inflight.size > 0,
      lastGeneratedAt: this.lastGeneratedAt,
    };
  }

  async request(input: NpcPlanInput): Promise<NpcPlanResult> {
    const now = Date.now();
    this.snapshots.set(input.worldId, { input, seenAt: now });
    const signature = input.npcs.map((n) => n.id).join(',');
    const cached = this.cache.get(input.worldId);
    if (cached && cached.expiresAt > now && cached.signature === signature) {
      return cached.result;
    }
    return this.generate(input, signature);
  }

  private generate(input: NpcPlanInput, signature: string): Promise<NpcPlanResult> {
    const existing = this.inflight.get(input.worldId);
    if (existing) return existing;

    const promise = this.ai
      .planRoutines(input)
      .then((result) => {
        this.lastGeneratedAt = Date.now();
        this.retryAfter.delete(input.worldId);
        this.cache.set(input.worldId, {
          result,
          // Refresh well before the 2-minute plan becomes stale.
          expiresAt: Date.now() + Math.min(90_000, result.validMs),
          signature,
          input,
        });
        return result;
      })
      .finally(() => {
        this.inflight.delete(input.worldId);
      });

    this.inflight.set(input.worldId, promise);
    return promise;
  }

  private prefetch(): void {
    const now = Date.now();
    for (const [worldId, snapshot] of this.snapshots) {
      if (now - snapshot.seenAt > 10 * 60_000) {
        this.snapshots.delete(worldId);
        continue;
      }
      const cached = this.cache.get(worldId);
      if (cached && cached.expiresAt - now > 25_000) continue;
      if (this.inflight.has(worldId)) continue;
      if ((this.retryAfter.get(worldId) ?? 0) > now) continue;
      const signature = snapshot.input.npcs.map((n) => n.id).join(',');
      void this.generate(snapshot.input, signature).catch((err) => {
        const message = err instanceof Error ? err.message : 'unknown planner error';
        this.retryAfter.set(worldId, Date.now() + 30_000);
        console.warn(`[npc-planner] background refresh for ${worldId} failed: ${message}`);
      });
    }
  }
}
