import test from 'node:test';
import assert from 'node:assert/strict';
import { BackendError, backend } from './localBackend';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('GET requests ride out transient 502 HTML responses and report persistent ones clearly', async () => {
  const realFetch = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls < 3) {
        return new Response('<html><body>Bad Gateway</body></html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return jsonResponse({ password: true, google: false, apple: false, emailDelivery: false });
    }) as typeof fetch;

    const providers = await backend.getProviders();
    assert.deepEqual(providers, {
      password: true,
      google: false,
      apple: false,
      emailDelivery: false,
    });
    assert.equal(calls, 3, 'two transient 502s should be retried before the successful read');

    calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response('<html><body>Bad Gateway</body></html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () => backend.getProviders(),
      (err: unknown) =>
        err instanceof BackendError &&
        err.status === 502 &&
        /restarting/i.test(err.message),
    );
    assert.equal(calls, 3, 'a persistent 502 should stop after three attempts');
  } finally {
    globalThis.fetch = realFetch;
  }
});
