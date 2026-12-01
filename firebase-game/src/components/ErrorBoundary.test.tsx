import test from 'node:test';
import assert from 'node:assert/strict';
import { ErrorBoundary } from './ErrorBoundary';

test('ErrorBoundary: keeps rendering the fallback for non-Error throws', () => {
  for (const thrown of [null, undefined, 'plain string failure', { message: 'not an Error' }]) {
    const state = ErrorBoundary.getDerivedStateFromError(thrown);
    assert.equal(state.hasError, true);
    assert.ok(state.message.length > 0);
    assert.equal(typeof state.message, 'string');
  }
});

test('ErrorBoundary: preserves real error messages', () => {
  const state = ErrorBoundary.getDerivedStateFromError(new Error('WebGL context lost'));
  assert.equal(state.hasError, true);
  assert.equal(state.message, 'WebGL context lost');
});
