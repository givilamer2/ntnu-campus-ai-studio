/**
 * Minimal OpenID Connect ID-token verification for the two optional OAuth
 * providers. We verify the RS256 signature against the provider's published
 * JWKS instead of trusting a decoded token from the network.
 */

import { createPublicKey, verify, type JsonWebKey as CryptoJsonWebKey } from 'node:crypto';

interface Jwk {
  kty?: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  x?: string;
  y?: string;
  crv?: string;
}

interface JwksResponse {
  keys?: Jwk[];
}

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

export interface VerifiedIdToken {
  sub: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  aud?: string | string[];
  iss?: string;
  exp?: number;
  iat?: number;
  nbf?: number;
  nonce?: string;
}

interface CacheEntry {
  keys: Jwk[];
  fetchedMs: number;
}

const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;
const jwksCache = new Map<string, CacheEntry>();

function decodePart<T>(part: string): T {
  const json = Buffer.from(part, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

async function fetchJwks(uri: string, forceRefresh: boolean): Promise<Jwk[]> {
  const cached = jwksCache.get(uri);
  const now = Date.now();
  if (!forceRefresh && cached && now - cached.fetchedMs < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }
  const res = await fetch(uri, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Could not load identity keys (HTTP ${res.status}).`);
  const body = (await res.json()) as JwksResponse;
  const keys = Array.isArray(body.keys) ? body.keys : [];
  if (keys.length === 0) throw new Error('The identity provider returned no signing keys.');
  jwksCache.set(uri, { keys, fetchedMs: now });
  return keys;
}

export async function verifyIdToken(opts: {
  idToken: string;
  audience: string;
  issuer: string | string[];
  jwksUri: string;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<VerifiedIdToken> {
  const parts = opts.idToken.split('.');
  if (parts.length !== 3) throw new Error('Malformed identity token.');

  const header = decodePart<JwtHeader>(parts[0]);
  const payload = decodePart<VerifiedIdToken>(parts[1]);
  if (header.alg !== 'RS256') throw new Error('Unsupported identity-token algorithm.');
  if (!header.kid) throw new Error('Identity token is missing a key id.');

  const localFetch = opts.fetchImpl ?? fetch;
  const useLocalFetch = localFetch !== fetch;
  let keys: Jwk[];
  if (useLocalFetch) {
    const res = await localFetch(opts.jwksUri, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Could not load identity keys (HTTP ${res.status}).`);
    keys = (((await res.json()) as JwksResponse).keys ?? []) as Jwk[];
  } else {
    keys = await fetchJwks(opts.jwksUri, false);
  }

  let key = keys.find((candidate) => candidate.kid === header.kid);
  if (!key && !useLocalFetch) {
    keys = await fetchJwks(opts.jwksUri, true);
    key = keys.find((candidate) => candidate.kid === header.kid);
  }
  if (!key) throw new Error('The identity token was signed with an unknown key.');

  let publicKey: ReturnType<typeof createPublicKey>;
  try {
    publicKey = createPublicKey({ key: key as unknown as CryptoJsonWebKey, format: 'jwk' });
  } catch {
    throw new Error('The identity provider returned an unusable signing key.');
  }

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`);
  const signature = Buffer.from(parts[2], 'base64url');
  const valid = verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!valid) throw new Error('Identity token signature verification failed.');

  const issuers = Array.isArray(opts.issuer) ? opts.issuer : [opts.issuer];
  if (!payload.iss || !issuers.includes(payload.iss)) throw new Error('Identity token issuer mismatch.');
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience.includes(opts.audience)) throw new Error('Identity token audience mismatch.');

  const now = opts.nowMs ?? Date.now();
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now) {
    throw new Error('Identity token has expired.');
  }
  if (typeof payload.nbf === 'number' && payload.nbf * 1000 > now + 60_000) {
    throw new Error('Identity token is not valid yet.');
  }
  if (!payload.sub) throw new Error('Identity token is missing a subject.');

  return payload;
}
