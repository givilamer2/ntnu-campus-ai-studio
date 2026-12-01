import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import { verifyIdToken } from './oidc.ts';
import { createAppleClientSecret, type AppleOAuthConfig } from './apple-oauth.ts';

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

function makeIdToken(opts: {
  privateKey: string;
  kid: string;
  issuer: string;
  audience: string;
  expiresInMs: number;
}): string {
  const header = base64url(JSON.stringify({ alg: 'RS256', kid: opts.kid, typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      sub: 'subject-1',
      email: 'user@example.com',
      email_verified: true,
      iss: opts.issuer,
      aud: opts.audience,
      exp: Math.floor((Date.now() + opts.expiresInMs) / 1000),
      iat: Math.floor(Date.now() / 1000),
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign('RSA-SHA256', Buffer.from(signingInput), opts.privateKey);
  return `${signingInput}.${signature.toString('base64url')}`;
}

test('ID token signature, issuer, audience, and expiry are verified', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'kid-1', alg: 'RS256', use: 'sig' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
  const idToken = makeIdToken({
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    kid: 'kid-1',
    issuer: 'https://issuer.example',
    audience: 'client-id',
    expiresInMs: 60_000,
  });
  const payload = await verifyIdToken({
    idToken,
    audience: 'client-id',
    issuer: 'https://issuer.example',
    jwksUri: 'https://issuer.example/keys',
    fetchImpl,
  });
  assert.equal(payload.sub, 'subject-1');
  assert.equal(payload.email, 'user@example.com');

  await assert.rejects(
    verifyIdToken({
      idToken,
      audience: 'wrong-client',
      issuer: 'https://issuer.example',
      jwksUri: 'https://issuer.example/keys',
      fetchImpl,
    }),
    /audience/,
  );

  const expired = makeIdToken({
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    kid: 'kid-1',
    issuer: 'https://issuer.example',
    audience: 'client-id',
    expiresInMs: -60_000,
  });
  await assert.rejects(
    verifyIdToken({
      idToken: expired,
      audience: 'client-id',
      issuer: 'https://issuer.example',
      jwksUri: 'https://issuer.example/keys',
      fetchImpl,
    }),
    /expired/,
  );
});

test('Apple client secret is a signed ES256 JWT', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const config: AppleOAuthConfig = {
    clientId: 'com.example.campus',
    clientSecret: null,
    teamId: 'TEAM123456',
    keyId: 'KEY1234567',
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicOrigin: 'https://campus.example',
  };
  const secret = createAppleClientSecret(config, 1_700_000_000_000);
  const [headerPart, payloadPart, signaturePart] = secret.split('.');
  const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  assert.equal(header.alg, 'ES256');
  assert.equal(header.kid, 'KEY1234567');
  assert.equal(payload.iss, 'TEAM123456');
  assert.equal(payload.sub, 'com.example.campus');
  assert.equal(payload.aud, 'https://appleid.apple.com');
  assert.equal(
    cryptoVerify(
      'sha256',
      Buffer.from(`${headerPart}.${payloadPart}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signaturePart, 'base64url'),
    ),
    true,
  );
});
