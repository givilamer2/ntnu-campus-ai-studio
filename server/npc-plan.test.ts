import test from 'node:test';
import assert from 'node:assert/strict';
import type { NpcAiService, NpcPlanInput, NpcPlanResult } from './npc-ai.ts';
import { NpcPlanDirector } from './npc-plan.ts';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakeAi {
  ai: NpcAiService;
  calls: Array<{ input: NpcPlanInput; deferred: Deferred<NpcPlanResult> }>;
}

function fakeAi(): FakeAi {
  const calls: FakeAi['calls'] = [];
  const ai = {
    status: { planActive: 0 },
    planRoutines(input: NpcPlanInput): Promise<NpcPlanResult> {
      const pending = deferred<NpcPlanResult>();
      calls.push({ input, deferred: pending });
      return pending.promise;
    },
  } as unknown as NpcAiService;
  return { ai, calls };
}

function planInput(npcIds: string[], worldId = 'ntnu-campus'): NpcPlanInput {
  return {
    worldId,
    simTimeLabel: '10:30',
    weather: 'sun',
    npcs: npcIds.map((id) => ({
      id,
      name: id,
      role: 'Student',
      mbti: 'ENFJ',
      mood: 'Lykkelig',
      activity: 'walking',
      x: 0,
      z: 0,
      needs: {
        energy: 55,
        hunger: 55,
        social: 55,
        knowledge: 55,
        nature: 55,
        caffeine: 55,
      },
    })),
    pois: [{ id: 'bench_1', kind: 'bench', label: 'Bench', x: 1, z: 1 }],
  };
}

function planResult(): NpcPlanResult {
  return { provider: 'ntnu', plans: [], generatedAt: Date.now(), validMs: 120_000 };
}

test('a changed NPC signature starts a new plan instead of joining the old prefetch', async () => {
  const { ai, calls } = fakeAi();
  const director = new NpcPlanDirector(ai);

  const first = director.request(planInput(['npc-a']));
  const second = director.request(planInput(['npc-b']));

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].input.npcs.map((npc) => npc.id), ['npc-a']);
  assert.deepEqual(calls[1].input.npcs.map((npc) => npc.id), ['npc-b']);

  const resultB = planResult();
  calls[1].deferred.resolve(resultB);
  assert.equal(await second, resultB);

  const resultA = planResult();
  calls[0].deferred.resolve(resultA);
  assert.equal(await first, resultA);
});

test('an older plan finishing late does not replace the newer cached plan', async () => {
  const { ai, calls } = fakeAi();
  const director = new NpcPlanDirector(ai);

  const first = director.request(planInput(['npc-a']));
  const second = director.request(planInput(['npc-b']));

  const resultB = planResult();
  calls[1].deferred.resolve(resultB);
  await second;

  const resultA = planResult();
  calls[0].deferred.resolve(resultA);
  await first;

  const cachedB = await director.request(planInput(['npc-b']));
  assert.equal(cachedB, resultB);
  assert.equal(calls.length, 2);
});

test('prefetch retries a changed signature even when an older cache is still valid', async () => {
  const { ai, calls } = fakeAi();
  const director = new NpcPlanDirector(ai);

  const first = director.request(planInput(['npc-a']));
  calls[0].deferred.resolve(planResult());
  await first;

  const second = director.request(planInput(['npc-b']));
  calls[1].deferred.reject(new Error('planner unavailable'));
  await assert.rejects(second, /planner unavailable/);

  (director as unknown as { prefetch: () => void }).prefetch();
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2].input.npcs.map((npc) => npc.id), ['npc-b']);

  const resultB = planResult();
  calls[2].deferred.resolve(resultB);
  const third = director.request(planInput(['npc-b']));
  assert.equal(await third, resultB);
  assert.equal(calls.length, 3);
});

test('idle worlds are dropped so background prefetch stops after the client leaves', async () => {
  const { ai, calls } = fakeAi();
  const director = new NpcPlanDirector(ai, { idleTtlMs: 1_000 });
  const input = planInput(['npc-a']);

  const first = director.request(input);
  calls[0].deferred.resolve(planResult());
  await first;
  assert.equal(director.status.worlds, 1);

  const internals = director as unknown as {
    snapshots: Map<string, { seenAt: number }>;
    prefetch: () => void;
  };
  internals.snapshots.get(input.worldId)!.seenAt = Date.now() - 2_000;
  internals.prefetch();
  assert.equal(director.status.worlds, 0);

  const again = director.request(input);
  assert.equal(calls.length, 2);
  calls[1].deferred.resolve(planResult());
  await again;
  assert.equal(calls.length, 2);
});
