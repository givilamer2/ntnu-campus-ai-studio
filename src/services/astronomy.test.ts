import assert from 'node:assert/strict';
import test from 'node:test';

import { getAlesundMinuteOfDay, getSkyState } from './astronomy';

test('Ålesund early December morning is still astronomical night', () => {
  // 06:15 local (UTC+1) on 1 December: the sun is far below the horizon.
  const morning = new Date('2026-12-01T05:15:00Z');
  assert.equal(getAlesundMinuteOfDay(morning), 6 * 60 + 15);
  assert.ok(
    getSkyState(morning).sun.altitude < -18,
    'the real sky must stay night-dark at 06:15 in December',
  );
});

test('Ålesund December noon sun is above the horizon', () => {
  const noon = new Date('2026-12-01T11:00:00Z');
  assert.ok(
    getSkyState(noon).sun.altitude > 0,
    'the winter noon sun should be above the horizon',
  );
});
