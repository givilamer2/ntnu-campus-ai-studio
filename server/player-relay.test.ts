import test from 'node:test';
import assert from 'node:assert/strict';
import { isMovementAllowed } from './player-relay.ts';

test('movement validation accepts walking speed and rejects teleports', () => {
  const previous = { x: 0, z: 0, updatedMs: 1_000 };
  assert.equal(isMovementAllowed(previous, { x: 3, z: 0 }, 1_050), true);
  assert.equal(isMovementAllowed(previous, { x: 80, z: 0 }, 1_050), false);
  assert.equal(isMovementAllowed(undefined, { x: 80, z: 80 }, 1_050), true);
});

test('movement tolerance grows with elapsed time', () => {
  const previous = { x: 0, z: 0, updatedMs: 1_000 };
  assert.equal(isMovementAllowed(previous, { x: 20, z: 0 }, 2_000), true);
  assert.equal(isMovementAllowed(previous, { x: 30, z: 0 }, 2_000), false);
});
