import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { AuthService } from './auth.ts';
import { CampusDatabase } from './db.ts';
import { registerGoogleOAuth } from './google-oauth.ts';

async function startApp(
  secret: string,
  auth: AuthService = {} as AuthService,
  clientId = 'test-client.apps.googleusercontent.com',
) {
  const app = express();
  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  registerGoogleOAuth(app, auth, {
    clientId,
    clientSecret: secret,
    publicOrigin: origin,
  });
  return {
    origin,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}

test('Google OAuth state survives a fresh app instance and rejects tampering', async () => {
  const secret = 'test-client-secret';
  const first = await startApp(secret);
  const second = await startApp(secret);
  try {
    const start = await fetch(`${first.origin}/api/auth/google/start`, { redirect: 'manual' });
    assert.equal(start.status, 302);
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state');
    assert.ok(state);

    // This is a new app/server instance, so the old in-memory state map would
    // have rejected this callback. The signed state must still be valid.
    const callback = await fetch(
      `${second.origin}/api/auth/google/callback?state=${encodeURIComponent(state)}`,
      { redirect: 'manual' },
    );
    assert.equal(callback.status, 302);
    const callbackUrl = new URL(callback.headers.get('location') ?? '');
    assert.equal(
      callbackUrl.searchParams.get('authError'),
      'Google did not return an authorization code.',
    );

    const tampered = await fetch(
      `${second.origin}/api/auth/google/callback?state=${encodeURIComponent(`${state}x`)}`,
      { redirect: 'manual' },
    );
    assert.equal(tampered.status, 302);
    assert.equal(
      new URL(tampered.headers.get('location') ?? '').searchParams.get('authError'),
      'Sign-in session expired. Try again.',
    );
  } finally {
    await first.close();
    await second.close();
  }
});


test('Google OAuth callback verifies a signed ID token and issues a one-time exchange code', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-google-'));
  const db = new CampusDatabase(path.join(dir, 'campus.sqlite'));
  const auth = new AuthService(db, []);
  const clientId = 'test-client.apps.googleusercontent.com';
  const secret = 'test-client-secret';
  const app = await startApp(secret, auth, clientId);
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'test-google-key';
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
  const realFetch = globalThis.fetch;

  try {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: 'https://accounts.google.com',
        aud: clientId,
        sub: 'google-subject-123',
        email: 'google-user@example.com',
        email_verified: true,
        name: 'Google User',
        exp: Math.floor(Date.now() / 1000) + 3_600,
      }),
    ).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const idToken = `${signingInput}.${sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url')}`;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ id_token: idToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
        return new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const start = await fetch(`${app.origin}/api/auth/google/start`, { redirect: 'manual' });
    const state = new URL(start.headers.get('location') ?? '').searchParams.get('state');
    assert.ok(state);

    const callback = await fetch(
      `${app.origin}/api/auth/google/callback?code=test-code&state=${encodeURIComponent(state)}`,
      { redirect: 'manual' },
    );
    assert.equal(callback.status, 302);
    const oneTimeCode = new URL(callback.headers.get('location') ?? '').searchParams.get(
      'authCode',
    );
    assert.ok(oneTimeCode);

    const exchanged = auth.exchangeOAuthCode(oneTimeCode);
    assert.equal(exchanged.user.email, 'google-user@example.com');
    assert.equal(auth.authenticate(exchanged.token)?.email, 'google-user@example.com');
    assert.throws(() => auth.exchangeOAuthCode(oneTimeCode!));
  } finally {
    globalThis.fetch = realFetch;
    await app.close();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
