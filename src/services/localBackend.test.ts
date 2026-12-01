import test from 'node:test';
import assert from 'node:assert/strict';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('localBackend refreshes active subscriptions after a socket reconnect', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalWebSocket = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  const originalFetch = globalThis.fetch;

  const storage = new Map<string, string>();
  let docs = [{ id: 'pl_test', data: { playerId: 'pl_test', x: 1 } }];
  const fetchCalls: string[] = [];

  class FakeSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    static instances: FakeSocket[] = [];

    readyState = FakeSocket.CONNECTING;
    sent: string[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;

    constructor(public url: string) {
      FakeSocket.instances.push(this);
    }

    send(data: string) {
      this.sent.push(data);
    }

    close() {
      this.readyState = FakeSocket.CLOSED;
      this.onclose?.();
    }

    open() {
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    }
  }

  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    location: {
      protocol: 'http:',
      host: 'campus.test',
      search: '',
      href: 'http://campus.test/',
    },
    history: { replaceState: () => undefined },
    setTimeout: (fn: () => void, _ms?: number) => setTimeout(fn, 0),
    clearTimeout: (id: number) => clearTimeout(id),
  };

  Object.defineProperty(globalThis, 'window', {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'WebSocket', {
    value: FakeSocket,
    configurable: true,
    writable: true,
  });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    fetchCalls.push(url);
    if (url.includes('/api/docs/campus_players')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ docs }),
      } as Response;
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ docs: [] }),
    } as Response;
  }) as typeof fetch;

  try {
    const { backend } = await import('./localBackend');
    await backend.init();
    const firstSocket = FakeSocket.instances.at(-1)!;
    firstSocket.open();

    const seen: Array<Array<{ id: string; data: Record<string, unknown> }>> = [];
    const unsubscribe = backend.subscribe(
      { collection: 'campus_players', limit: 10 },
      (nextDocs) => seen.push(nextDocs as typeof seen[number]),
    );
    await delay(20);
    assert.equal(seen.length, 1, 'initial subscription should load once');

    const collectionFetches = () =>
      fetchCalls.filter((url) => url.includes('/api/docs/campus_players')).length;
    const fetchesBeforeReconnect = collectionFetches();

    docs = [{ id: 'pl_test', data: { playerId: 'pl_test', x: 2 } }];
    firstSocket.close();
    await delay(20);

    const secondSocket = FakeSocket.instances.at(-1);
    assert.ok(secondSocket && secondSocket !== firstSocket, 'expected a reconnected socket');
    secondSocket.open();
    await delay(20);

    assert.ok(
      collectionFetches() > fetchesBeforeReconnect,
      'reconnect should refresh the active subscription, not only re-send subscribe',
    );
    assert.equal(seen.at(-1)?.[0]?.data.x, 2, 'missed offline change should be delivered');
    assert.ok(
      secondSocket.sent.some((packet) => packet.includes('"type":"subscribe"')),
      'reconnect should still re-send the collection subscribe packet',
    );

    unsubscribe();
  } finally {
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow);
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
    if (originalWebSocket) {
      Object.defineProperty(globalThis, 'WebSocket', originalWebSocket);
    } else {
      delete (globalThis as { WebSocket?: unknown }).WebSocket;
    }
    globalThis.fetch = originalFetch;
  }
});
