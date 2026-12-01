/**
 * Optional Sign in with Apple, self-hosted.
 *
 * It uses the standard Apple OAuth/OIDC endpoints. The client secret is a short
 * lived ES256 JWT signed with the Apple private key (APPLE_PRIVATE_KEY), unless
 * APPLE_CLIENT_SECRET is supplied directly.
 *
 * Apple only returns the email address on the first authorization. The
 * provider/sub -> account mapping is stored in SQLite so later sign-ins work.
 */

import type { Express, Request, Response } from 'express';
import { randomBytes, sign as cryptoSign } from 'node:crypto';
import type { AuthService } from './auth';
import { verifyIdToken } from './oidc';

const APPLE_AUTH_URL = 'https://appleid.apple.com/auth/authorize';
const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
const APPLE_ISSUER = 'https://appleid.apple.com';

export interface AppleOAuthConfig {
  clientId: string;
  clientSecret: string | null;
  teamId: string | null;
  keyId: string | null;
  privateKey: string | null;
  publicOrigin: string;
}

export function readAppleConfig(): AppleOAuthConfig | null {
  const clientId = process.env.APPLE_CLIENT_ID?.trim();
  const publicOrigin = process.env.PUBLIC_ORIGIN?.trim();
  if (!clientId || !publicOrigin) return null;

  const clientSecret = process.env.APPLE_CLIENT_SECRET?.trim() || null;
  const teamId = process.env.APPLE_TEAM_ID?.trim() || null;
  const keyId = process.env.APPLE_KEY_ID?.trim() || null;
  const privateKey = process.env.APPLE_PRIVATE_KEY?.trim().replace(/\\n/g, '\n') || null;
  if (!clientSecret && !(teamId && keyId && privateKey)) return null;

  return {
    clientId,
    clientSecret,
    teamId,
    keyId,
    privateKey,
    publicOrigin: publicOrigin.replace(/\/+$/, ''),
  };
}

function base64urlJson(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** Builds the ES256 client secret Apple expects. */
export function createAppleClientSecret(config: AppleOAuthConfig, nowMs = Date.now()): string {
  if (config.clientSecret) return config.clientSecret;
  if (!config.teamId || !config.keyId || !config.privateKey) {
    throw new Error('Apple OAuth is missing its team id, key id, or private key.');
  }
  const header = base64urlJson({ alg: 'ES256', kid: config.keyId, typ: 'JWT' });
  const payload = base64urlJson({
    iss: config.teamId,
    iat: Math.floor(nowMs / 1000),
    exp: Math.floor(nowMs / 1000) + 5 * 60,
    aud: APPLE_ISSUER,
    sub: config.clientId,
  });
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign('sha256', Buffer.from(signingInput), {
    key: config.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${signature.toString('base64url')}`;
}

interface AppleUserPayload {
  name?: { firstName?: string; lastName?: string };
  email?: string;
}

function parseAppleUser(raw: unknown): AppleUserPayload | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as AppleUserPayload;
  } catch {
    return null;
  }
}

function displayNameFromPayload(payload: AppleUserPayload | null): string | undefined {
  if (!payload?.name) return undefined;
  const pieces = [payload.name.firstName, payload.name.lastName].filter(
    (piece): piece is string => typeof piece === 'string' && piece.trim().length > 0,
  );
  return pieces.length > 0 ? pieces.join(' ') : undefined;
}

export function registerAppleOAuth(
  app: Express,
  auth: AuthService,
  config: AppleOAuthConfig,
): void {
  const redirectUri = `${config.publicOrigin}/api/auth/apple/callback`;
  const pendingStates = new Map<string, number>();

  const pruneStates = () => {
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [state, created] of pendingStates) {
      if (created < cutoff) pendingStates.delete(state);
    }
  };

  app.get('/api/auth/apple/start', (_req: Request, res: Response) => {
    pruneStates();
    const state = randomBytes(16).toString('base64url');
    pendingStates.set(state, Date.now());

    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'name email',
      state,
      response_mode: 'form_post',
    });
    res.redirect(`${APPLE_AUTH_URL}?${params.toString()}`);
  });

  const callback = async (req: Request, res: Response): Promise<void> => {
    const fail = (reason: string) => {
      res.redirect(`${config.publicOrigin}/?authError=${encodeURIComponent(reason)}`);
    };
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const state =
      typeof req.query.state === 'string'
        ? req.query.state
        : typeof body.state === 'string'
          ? body.state
          : '';
    const code =
      typeof req.query.code === 'string'
        ? req.query.code
        : typeof body.code === 'string'
          ? body.code
          : '';
    if (!state || !pendingStates.has(state)) {
      fail('Apple sign-in session expired. Try again.');
      return;
    }
    pendingStates.delete(state);
    if (!code) {
      fail('Apple did not return an authorization code.');
      return;
    }

    try {
      const tokenRes = await fetch(APPLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: config.clientId,
          client_secret: createAppleClientSecret(config),
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      if (!tokenRes.ok) {
        fail('Apple rejected the sign-in attempt.');
        return;
      }

      const tokens = (await tokenRes.json()) as { id_token?: string };
      if (!tokens.id_token) {
        fail('Apple did not return an identity token.');
        return;
      }

      const profile = await verifyIdToken({
        idToken: tokens.id_token,
        audience: config.clientId,
        issuer: APPLE_ISSUER,
        jwksUri: APPLE_JWKS_URL,
      });

      let codeForBrowser: string;
      if (profile.email) {
        const userPayload = parseAppleUser(body.user);
        codeForBrowser = auth.signInWithOAuthProfile(
          {
            email: profile.email,
            emailVerified: profile.email_verified === true || profile.email_verified === 'true',
            displayName: displayNameFromPayload(userPayload) || profile.name,
            sub: profile.sub,
          },
          'apple',
        );
      } else {
        // Apple omits the email on repeat authorizations; use the stored mapping.
        const uid = auth.findOAuthIdentityUid('apple', profile.sub);
        if (!uid) {
          fail('Apple did not share an email address. Please remove the app from your Apple ID and try again.');
          return;
        }
        codeForBrowser = auth.createOAuthCodeForUid(uid);
      }

      res.redirect(`${config.publicOrigin}/?authCode=${encodeURIComponent(codeForBrowser)}`);
    } catch {
      fail('Apple sign-in failed. Please try again.');
    }
  };

  app.get('/api/auth/apple/callback', (req, res) => void callback(req, res));
  app.post('/api/auth/apple/callback', (req, res) => void callback(req, res));
}
