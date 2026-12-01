/**
 * Optional Google sign-in, self-hosted.
 *
 * This is plain OAuth 2.0 / OpenID Connect against Google's endpoints — no
 * Firebase involved. It is only enabled when GOOGLE_CLIENT_ID,
 * GOOGLE_CLIENT_SECRET, and PUBLIC_ORIGIN are configured; email + password
 * always works without it.
 *
 * Flow:
 *   1. GET /api/auth/google/start  -> redirect to Google
 *   2. Google redirects back to /api/auth/google/callback
 *   3. We verify the ID token, create/link the account, and redirect to the app
 *      with a single-use code
 *   4. The browser POSTs that code to /api/auth/google/exchange for a session
 */

import type { Express, Request, Response } from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AuthService } from './auth';
import { verifyIdToken } from './oidc';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const STATE_TTL_MS = 10 * 60 * 1000;
const STATE_VERSION = 'v1';

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Public origin of this deployment, e.g. https://ntnucampus.duckdns.org */
  publicOrigin: string;
}

export function readGoogleConfig(): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const publicOrigin = process.env.PUBLIC_ORIGIN?.trim();
  if (!clientId || !clientSecret || !publicOrigin) return null;
  return { clientId, clientSecret, publicOrigin: publicOrigin.replace(/\/+$/, '') };
}

function statePayload(createdMs: number, nonce: string): string {
  return `${STATE_VERSION}.${createdMs.toString(36)}.${nonce}`;
}

function stateSignature(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function createState(secret: string): string {
  // Sign the state so a callback still works after a pod restart or a rollout
  // moves the request to another replica. The nonce makes each state unique.
  const payload = statePayload(Date.now(), randomBytes(16).toString('base64url'));
  return `${payload}.${stateSignature(payload, secret)}`;
}

function isValidState(state: string, secret: string): boolean {
  const parts = state.split('.');
  if (parts.length !== 4 || parts[0] !== STATE_VERSION) return false;
  const createdMs = Number.parseInt(parts[1], 36);
  if (!Number.isSafeInteger(createdMs)) return false;
  const ageMs = Date.now() - createdMs;
  if (ageMs < -60_000 || ageMs > STATE_TTL_MS) return false;
  const expected = Buffer.from(stateSignature(parts.slice(0, 3).join('.'), secret));
  const actual = Buffer.from(parts[3]);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function registerGoogleOAuth(
  app: Express,
  auth: AuthService,
  config: GoogleOAuthConfig,
): void {
  const redirectUri = `${config.publicOrigin}/api/auth/google/callback`;

  app.get('/api/auth/google/start', (_req: Request, res: Response) => {
    const state = createState(config.clientSecret);

    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    res.redirect(`${GOOGLE_AUTH_URL}?${params.toString()}`);
  });

  app.get('/api/auth/google/callback', async (req: Request, res: Response) => {
    const fail = (reason: string) => {
      res.redirect(`${config.publicOrigin}/?authError=${encodeURIComponent(reason)}`);
    };

    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!state || !isValidState(state, config.clientSecret)) {
      return fail('Sign-in session expired. Try again.');
    }
    if (!code) return fail('Google did not return an authorization code.');

    try {
      const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      if (!tokenRes.ok) return fail('Google rejected the sign-in attempt.');

      const tokens = (await tokenRes.json()) as { id_token?: string };
      if (!tokens.id_token) return fail('Google did not return an identity token.');

      const profile = await verifyIdToken({
        idToken: tokens.id_token,
        audience: config.clientId,
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        jwksUri: GOOGLE_CERTS_URL,
      });
      if (!profile.email) return fail('Google did not share an email address.');

      const oneTimeCode = auth.signInWithGoogleProfile({
        email: profile.email,
        emailVerified: profile.email_verified === true || profile.email_verified === 'true',
        displayName: profile.name,
        sub: profile.sub,
      });

      res.redirect(
        `${config.publicOrigin}/?authCode=${encodeURIComponent(oneTimeCode)}`,
      );
    } catch {
      return fail('Google sign-in failed. Please try again.');
    }
  });

}

export { GOOGLE_CERTS_URL };
