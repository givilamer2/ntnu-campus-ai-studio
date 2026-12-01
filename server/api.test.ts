import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { AuthService } from './auth.ts';
import { CampusDatabase } from './db.ts';
import { Mailer, type MailConfig } from './mailer.ts';
import { RateLimiter } from './rate-limit.ts';
import { ChangeFeed } from './realtime.ts';
import { registerApi } from './api.ts';

const MAIL_CONFIG: MailConfig = {
  from: 'test@example.com',
  resendApiKey: null,
  smtpUrl: null,
  smtpHost: null,
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: null,
  smtpPass: null,
};

interface ApiContext {
  db: CampusDatabase;
  auth: AuthService;
  request: (
    token: string | null,
    url: string,
    init?: RequestInit,
  ) => Promise<{ status: number; body: any }>;
}

async function withApi(run: (ctx: ApiContext) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-api-'));
  const db = new CampusDatabase(path.join(dir, 'campus.sqlite'));
  const auth = new AuthService(db, []);
  const app = express();
  app.use(express.json({ limit: '128kb' }));
  registerApi(app, db, auth, new ChangeFeed(), {
    mailer: new Mailer(MAIL_CONFIG, () => {}),
    publicOrigin: 'http://127.0.0.1',
    exposeDevLinks: true,
    limiter: new RateLimiter(),
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request: ApiContext['request'] = async (token, url, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${base}${url}`, { ...init, headers });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };

  try {
    await run({ db, auth, request });
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('friend requests can only be accepted by the recipient', async () => {
  await withApi(async ({ db, auth, request }) => {
    const alice = auth.signUp({
      email: 'alice@example.com',
      password: 'password123',
      username: 'alice',
    });
    const bob = auth.signUp({
      email: 'bob@example.com',
      password: 'password123',
      username: 'bob',
    });

    const create = await request(alice.token, '/api/docs/campus_friendships/friend_ab', {
      method: 'PUT',
      body: JSON.stringify({
        data: {
          userAUid: alice.user.uid,
          userBUid: bob.user.uid,
          status: 'pending',
          requestedBy: alice.user.uid,
        },
      }),
    });
    assert.equal(create.status, 200);

    const rewrite = await request(alice.token, '/api/docs/campus_friendships/friend_ab', {
      method: 'PATCH',
      body: JSON.stringify({ requestedBy: bob.user.uid }),
    });
    assert.equal(rewrite.status, 403);

    const selfAccept = await request(alice.token, '/api/docs/campus_friendships/friend_ab', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'accepted' }),
    });
    assert.equal(selfAccept.status, 403);
    assert.equal(db.getDoc('campus_friendships', 'friend_ab')?.data.status, 'pending');

    const accept = await request(bob.token, '/api/docs/campus_friendships/friend_ab', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'accepted' }),
    });
    assert.equal(accept.status, 200);
    assert.equal(db.getDoc('campus_friendships', 'friend_ab')?.data.status, 'accepted');

    const directAccepted = await request(
      alice.token,
      '/api/docs/campus_friendships/friend_direct',
      {
        method: 'PUT',
        body: JSON.stringify({
          data: {
            userAUid: alice.user.uid,
            userBUid: bob.user.uid,
            status: 'accepted',
          },
        }),
      },
    );
    assert.equal(directAccepted.status, 403);
    assert.equal(db.getDoc('campus_friendships', 'friend_direct'), null);
  });
});

test('PATCH enforces the document size cap as well as PUT', async () => {
  await withApi(async ({ db, auth, request }) => {
    const alice = auth.signUp({
      email: 'alice@example.com',
      password: 'password123',
      username: 'alice',
    });
    const create = await request(alice.token, '/api/docs/campus_notes/note_1', {
      method: 'PUT',
      body: JSON.stringify({ data: { body: 'small' } }),
    });
    assert.equal(create.status, 200);

    const patch = await request(alice.token, '/api/docs/campus_notes/note_1', {
      method: 'PATCH',
      body: JSON.stringify({ body: 'x'.repeat(100 * 1024) }),
    });
    assert.equal(patch.status, 413);
    assert.equal(db.getDoc('campus_notes', 'note_1')?.data.body, 'small');
  });
});

test('fractional query limits are floored instead of returning a SQLite error', async () => {
  await withApi(async ({ db, request }) => {
    db.setDoc('campus_notes', 'note_1', { updatedMs: 1 });
    db.setDoc('campus_notes', 'note_2', { updatedMs: 2 });

    const result = await request(null, '/api/docs/campus_notes?limit=1.5');
    assert.equal(result.status, 200);
    assert.equal(result.body.docs.length, 1);
  });
});
