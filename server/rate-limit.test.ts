import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from './rate-limit.ts';

test('fixed-window limiter allows the limit then blocks with a retry hint', () => {
  const limiter = new RateLimiter();
  const rule = { name: 'test', limit: 2, windowMs: 1000 };
  const first = limiter.check('ip', rule);
  const second = limiter.check('ip', rule);
  const third = limiter.check('ip', rule);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterMs > 0);
  assert.equal(limiter.check('other-ip', rule).allowed, true);
});

test('limiter reset clears a bucket', () => {
  const limiter = new RateLimiter();
  const rule = { name: 'test', limit: 1, windowMs: 1000 };
  limiter.check('ip', rule);
  assert.equal(limiter.check('ip', rule).allowed, false);
  limiter.reset('ip', 'test');
  assert.equal(limiter.check('ip', rule).allowed, true);
});
