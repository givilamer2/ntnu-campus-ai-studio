import { NpcAiService, type NpcPlanInput, type NpcPlanResult } from './npc-ai.ts';

interface CachedPlan {
  result: NpcPlanResult;
  expiresAt: number;
  signature: string;
  input: NpcPlanInput;
}

interface Snapshot {
  input: NpcPlanInput;
  signature: string;
  seenAt: number;
}

interface InflightPlan {
  promise: Promise<NpcPlanResult>;
}

interface RetryEntry {
  signature: string;
  untilMs: number;
}

const DEFAULT_IDLE_TTL_MS = 3 * 60_000;
const DEFAULT_REFRESH_MARGIN_MS = 25_000;
const DEFAULT_RETRY_DELAY_MS = 30_000;

export interface NpcPlanDirectorOptions {
  idleTtlMs?: number;
  refreshMarginMs?: number;
  retryDelayMs?: number;
}

function planSignature(input: NpcPlanInput): string {
  return input.npcs.map((npc) => npc.id).join(',');
}

function inflightKey(worldId: string, signature: string): string {
  return JSON.stringify([worldId, signature]);
}

/**
 * Serialized bulk-routine lane. Live conversations have their own limiter in
 * NpcAiService, so planning 36 NPCs can never steal one of the three chat slots.
 * The interval refreshes the last snapshot before it expires, but snapshots and
 * their cache are dropped once no client has asked for that world for a while.
 */
export class NpcPlanDirector {
  private readonly cache = new Map<string, CachedPlan>();
  private readonly inflight = new Map<string, InflightPlan>();
  private readonly snapshots = new Map<string, Snapshot>();
  private readonly retryAfter = new Map<string, RetryEntry>();
  private readonly idleTtlMs: number;
  private readonly refreshMarginMs: number;
  private readonly retryDelayMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastGeneratedAt = 0;

  constructor(
    private readonly ai: NpcAiService,
    options: NpcPlanDirectorOptions = {},
  ) {
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.refreshMarginMs = options.refreshMarginMs ?? DEFAULT_REFRESH_MARGIN_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  }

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
    const signature = planSignature(input);
    this.snapshots.set(input.worldId, { input, signature, seenAt: now });
    const cached = this.cache.get(input.worldId);
    if (cached && cached.expiresAt > now && cached.signature === signature) {
      return cached.result;
    }
    return this.generate(input, signature);
  }

  private generate(input: NpcPlanInput, signature: string): Promise<NpcPlanResult> {
    const key = inflightKey(input.worldId, signature);
    const existing = this.inflight.get(key);
    if (existing) return existing.promise;

    const promise = this.ai
      .planRoutines(input)
      .then((result) => {
        const current = this.snapshots.get(input.worldId);
        // A prefetch for an older snapshot can finish after a newer request.
        // Only publish results for the snapshot the client currently wants.
        if (current?.signature === signature) {
          this.lastGeneratedAt = Date.now();
          this.retryAfter.delete(input.worldId);
          this.cache.set(input.worldId, {
            result,
            // Refresh well before the 2-minute plan becomes stale.
            expiresAt: Date.now() + Math.min(90_000, result.validMs),
            signature,
            input,
          });
        }
        return result;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, { promise });
    return promise;
  }

  private prefetch(): void {
    const now = Date.now();
    for (const [worldId, snapshot] of this.snapshots) {
      if (now - snapshot.seenAt > this.idleTtlMs) {
        this.snapshots.delete(worldId);
        this.cache.delete(worldId);
        this.retryAfter.delete(worldId);
        continue;
      }
      const cached = this.cache.get(worldId);
      if (
        cached &&
        cached.signature === snapshot.signature &&
        cached.expiresAt - now > this.refreshMarginMs
      ) {
        continue;
      }
      if (this.inflight.has(inflightKey(worldId, snapshot.signature))) continue;
      const retry = this.retryAfter.get(worldId);
      if (retry?.signature === snapshot.signature && retry.untilMs > now) continue;
      void this.generate(snapshot.input, snapshot.signature).catch((err) => {
        if (!this.snapshots.has(worldId)) return;
        this.retryAfter.set(worldId, {
          signature: snapshot.signature,
          untilMs: Date.now() + this.retryDelayMs,
        });
        const message = err instanceof Error ? err.message : 'unknown planner error';
        console.warn(`[npc-planner] background refresh for ${worldId} failed: ${message}`);
      });
    }
  }
}
