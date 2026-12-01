/**
 * Local authentication: email + password with scrypt, opaque session tokens,
 * email verification / password reset tokens, moderation, and optional OAuth
 * code exchanges for Google and Apple.
 *
 * OAuth is only used to prove "this person owns this external account". The
 * resulting identity, session, and all authorization live in our own database,
 * so nothing about the game depends on Firebase.
 */

import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { CampusDatabase, UserRow } from './db';
import { toPublicUser } from './db';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const OAUTH_CODE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const EMAIL_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const SCRYPT_KEYLEN = 64;

export const EMAIL_TOKEN_VERIFY = 'verify_email';
export const EMAIL_TOKEN_RESET = 'reset_password';

export interface PublicUser {
  uid: string;
  email: string;
  username: string | null;
  displayName: string;
  provider: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

export class AuthError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9_-]{3,32}$/.test(username);
}

export class AuthService {
  constructor(
    private db: CampusDatabase,
    private adminEmails: string[],
  ) {}

  private isAdminEmail(email: string): boolean {
    return this.adminEmails.includes(normalizeEmail(email));
  }

  private issueSession(uid: string): string {
    const token = randomBytes(32).toString('base64url');
    this.db.createSession(token, uid, SESSION_TTL_MS);
    return token;
  }

  private publicUser(row: UserRow): PublicUser {
    return toPublicUser(row);
  }

  signUp(input: {
    email: string;
    password: string;
    username?: string;
    displayName?: string;
  }): { token: string; user: PublicUser } {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw new AuthError(400, 'invalid-email', 'Enter a valid email address.');
    }
    if (typeof input.password !== 'string' || input.password.length < 8) {
      throw new AuthError(400, 'weak-password', 'Passwords need at least 8 characters.');
    }
    if (input.password.length > 200) {
      throw new AuthError(400, 'weak-password', 'That password is too long.');
    }
    const existing = this.db.findUserByEmail(email);
    if (existing) {
      if (this.db.isBanned(existing.uid)) {
        throw new AuthError(403, 'banned', 'This account has been banned from campus.');
      }
      throw new AuthError(409, 'email-in-use', 'An account already exists for that email.');
    }

    let username: string | null = null;
    if (input.username) {
      username = normalizeUsername(input.username);
      if (!isValidUsername(username)) {
        throw new AuthError(
          400,
          'invalid-username',
          'Usernames are 3–32 letters, numbers, underscores, or dashes.',
        );
      }
      if (this.db.findUserByUsername(username)) {
        throw new AuthError(409, 'username-in-use', 'That username is taken.');
      }
    }

    const uid = randomUUID();
    const salt = randomBytes(16).toString('hex');
    this.db.createUser({
      uid,
      email,
      username,
      displayName: (input.displayName || username || email.split('@')[0]).slice(0, 48),
      passwordHash: hashPassword(input.password, salt),
      passwordSalt: salt,
      provider: 'password',
      emailVerified: false,
      // Admin is granted only after the address is verified. Otherwise anyone
      // could claim an admin email before the real owner registers it.
      isAdmin: false,
    });

    const row = this.db.findUserByUid(uid);
    if (!row) throw new AuthError(500, 'internal', 'Could not create the account.');
    return { token: this.issueSession(uid), user: this.publicUser(row) };
  }

  signIn(input: { identifier: string; password: string }): { token: string; user: PublicUser } {
    const raw = (input.identifier || '').trim();
    if (!raw) throw new AuthError(400, 'invalid-identifier', 'Enter your email or username.');

    const row = raw.includes('@')
      ? this.db.findUserByEmail(normalizeEmail(raw))
      : this.db.findUserByUsername(normalizeUsername(raw));

    // Same message for unknown account and wrong password so the endpoint cannot
    // be used to enumerate which emails have accounts.
    const invalid = new AuthError(401, 'invalid-credential', 'Incorrect email or password.');
    if (!row || !row.password_hash || !row.password_salt) throw invalid;
    if (!verifyPassword(input.password || '', row.password_salt, row.password_hash)) throw invalid;
    if (this.db.isBanned(row.uid)) {
      const ban = this.db.getBan(row.uid);
      throw new AuthError(
        403,
        'banned',
        ban?.reason ? `This account has been banned: ${ban.reason}` : 'This account has been banned from campus.',
      );
    }

    return { token: this.issueSession(row.uid), user: this.publicUser(row) };
  }

  private sessionUser(token: string | null): { row: UserRow; token: string } | null {
    if (!token) return null;
    const session = this.db.findSession(token);
    if (!session) return null;
    const row = this.db.findUserByUid(session.uid);
    if (!row) return null;
    return { row, token };
  }

  /** Resolves a bearer token to a user, or null when it is missing/expired/banned. */
  authenticate(token: string | null): PublicUser | null {
    const session = this.sessionUser(token);
    if (!session || this.db.isBanned(session.row.uid)) return null;
    return this.publicUser(session.row);
  }

  /** Ban details for a still-valid session token, used to explain a 401 on /me. */
  getBanForToken(token: string | null): { uid: string; reason: string } | null {
    const session = this.sessionUser(token);
    if (!session) return null;
    const ban = this.db.getBan(session.row.uid);
    return ban ? { uid: ban.uid, reason: ban.reason } : null;
  }

  signOut(token: string | null): void {
    if (token) this.db.deleteSession(token);
  }

  /**
   * Creates or links an account from a verified Google/Apple profile, then
   * returns a short-lived single-use code. The browser exchanges that code for
   * a session token, so the token never travels through a URL.
   */
  signInWithOAuthProfile(
    profile: {
      email: string;
      emailVerified: boolean;
      displayName?: string;
      sub: string;
    },
    provider: 'google' | 'apple' = 'google',
  ): string {
    const email = normalizeEmail(profile.email);
    if (!isValidEmail(email)) {
      throw new AuthError(400, 'invalid-email', 'The provider did not return a usable email address.');
    }

    let row = this.db.findUserByEmail(email);
    if (row && this.db.isBanned(row.uid)) {
      throw new AuthError(403, 'banned', 'This account has been banned from campus.');
    }
    // A provider can return an unverified email. Only accept that for an
    // identity already linked to this account; otherwise anyone who controls
    // an unverified provider profile could sign into an existing account.
    if (row && !profile.emailVerified) {
      const linkedUid = this.db.findOAuthIdentity(provider, profile.sub);
      if (linkedUid !== row.uid) {
        throw new AuthError(
          403,
          'email-unverified',
          'The sign-in provider has not verified that email address.',
        );
      }
    }

    if (!row) {
      const uid = randomUUID();
      this.db.createUser({
        uid,
        email,
        username: null,
        displayName: (profile.displayName || email.split('@')[0]).slice(0, 48),
        passwordHash: null,
        passwordSalt: null,
        provider,
        emailVerified: profile.emailVerified,
        isAdmin: profile.emailVerified && this.isAdminEmail(email),
      });
      row = this.db.findUserByUid(uid);
    } else if (profile.emailVerified && row.email_verified === 0) {
      this.db.setEmailVerified(row.uid);
      if (this.isAdminEmail(email)) this.db.setUserAdmin(row.uid, true);
      row = this.db.findUserByUid(row.uid);
    }

    if (!row) throw new AuthError(500, 'internal', 'Could not create the account.');
    this.db.linkOAuthIdentity(provider, profile.sub, row.uid);

    const code = randomBytes(24).toString('base64url');
    this.db.createOAuthCode(code, row.uid, OAUTH_CODE_TTL_MS);
    return code;
  }

  /** Creates a one-time browser code for an already-resolved external identity. */
  createOAuthCodeForUid(uid: string): string {
    const row = this.db.findUserByUid(uid);
    if (!row) throw new AuthError(404, 'not-found', 'Account not found.');
    if (this.db.isBanned(uid)) {
      throw new AuthError(403, 'banned', 'This account has been banned from campus.');
    }
    const code = randomBytes(24).toString('base64url');
    this.db.createOAuthCode(code, row.uid, OAUTH_CODE_TTL_MS);
    return code;
  }

  /** Backwards-compatible name used by the original Google handler. */
  signInWithGoogleProfile(profile: {
    email: string;
    emailVerified: boolean;
    displayName?: string;
    sub: string;
  }): string {
    return this.signInWithOAuthProfile(profile, 'google');
  }

  findOAuthIdentityUid(provider: string, sub: string): string | null {
    return this.db.findOAuthIdentity(provider, sub);
  }

  exchangeOAuthCode(code: string): { token: string; user: PublicUser } {
    const uid = this.db.consumeOAuthCode(code);
    if (!uid) {
      throw new AuthError(400, 'invalid-code', 'That sign-in link expired. Please try again.');
    }
    const row = this.db.findUserByUid(uid);
    if (!row) throw new AuthError(400, 'invalid-code', 'That sign-in link is no longer valid.');
    if (this.db.isBanned(uid)) {
      throw new AuthError(403, 'banned', 'This account has been banned from campus.');
    }
    return { token: this.issueSession(uid), user: this.publicUser(row) };
  }

  // --------------------------------------------------------- email lifecycle

  /** Creates a single-use verification token for a signed-in, unverified account. */
  createEmailVerification(uid: string): string {
    const row = this.db.findUserByUid(uid);
    if (!row) throw new AuthError(404, 'not-found', 'Account not found.');
    if (row.email_verified === 1) {
      throw new AuthError(409, 'already-verified', 'That email address is already verified.');
    }
    this.db.deleteEmailTokensForUser(uid, EMAIL_TOKEN_VERIFY);
    const token = randomBytes(32).toString('base64url');
    this.db.createEmailToken(token, uid, EMAIL_TOKEN_VERIFY, EMAIL_TOKEN_TTL_MS);
    return token;
  }

  verifyEmail(token: string): { user: PublicUser; wasAlreadyVerified: boolean } {
    const uid = this.db.consumeEmailToken(token, EMAIL_TOKEN_VERIFY);
    if (!uid) {
      throw new AuthError(400, 'invalid-token', 'That verification link is invalid or has expired.');
    }
    const row = this.db.findUserByUid(uid);
    if (!row) throw new AuthError(404, 'not-found', 'Account not found.');
    const wasAlreadyVerified = row.email_verified === 1;
    if (!wasAlreadyVerified) {
      this.db.setEmailVerified(uid);
      if (this.isAdminEmail(row.email)) this.db.setUserAdmin(uid, true);
    }
    const updated = this.db.findUserByUid(uid);
    if (!updated) throw new AuthError(500, 'internal', 'Could not verify the account.');
    return { user: this.publicUser(updated), wasAlreadyVerified };
  }

  /**
   * Creates a reset token when the account exists. Callers always return the
   * same response so this endpoint cannot be used to enumerate accounts.
   */
  createPasswordReset(email: string): { token: string; user: PublicUser } | null {
    const normalized = normalizeEmail(email);
    const row = normalized.includes('@')
      ? this.db.findUserByEmail(normalized)
      : this.db.findUserByUsername(normalizeUsername(normalized));
    if (!row || this.db.isBanned(row.uid)) return null;
    this.db.deleteEmailTokensForUser(row.uid, EMAIL_TOKEN_RESET);
    const token = randomBytes(32).toString('base64url');
    this.db.createEmailToken(token, row.uid, EMAIL_TOKEN_RESET, RESET_TOKEN_TTL_MS);
    return { token, user: this.publicUser(row) };
  }

  resetPasswordWithToken(token: string, password: string): { user: PublicUser } {
    if (typeof password !== 'string' || password.length < 8) {
      throw new AuthError(400, 'weak-password', 'Passwords need at least 8 characters.');
    }
    if (password.length > 200) {
      throw new AuthError(400, 'weak-password', 'That password is too long.');
    }
    const uid = this.db.consumeEmailToken(token, EMAIL_TOKEN_RESET);
    if (!uid) {
      throw new AuthError(400, 'invalid-token', 'That reset link is invalid or has expired.');
    }
    const salt = randomBytes(16).toString('hex');
    this.db.updatePassword(uid, hashPassword(password, salt), salt);
    this.db.deleteSessionsForUser(uid);
    const row = this.db.findUserByUid(uid);
    if (!row) throw new AuthError(404, 'not-found', 'Account not found.');
    return { user: this.publicUser(row) };
  }

  // -------------------------------------------------------------- moderation

  setAdmin(uid: string, isAdmin: boolean): void {
    if (!this.db.findUserByUid(uid)) {
      throw new AuthError(404, 'not-found', 'Account not found.');
    }
    this.db.setUserAdmin(uid, isAdmin);
  }

  banUser(uid: string, reason: string, bannedBy: string): void {
    if (!this.db.findUserByUid(uid)) {
      throw new AuthError(404, 'not-found', 'Account not found.');
    }
    this.db.banUser(uid, reason.slice(0, 200) || 'Campus rules violation', bannedBy);
    // Keep the session row so /api/auth/me can explain the ban. Every
    // authentication path still rejects banned users while the ban exists.
  }

  unbanUser(uid: string): boolean {
    const removed = this.db.unbanUser(uid);
    if (removed) this.db.deleteSessionsForUser(uid);
    return removed;
  }

  listUsers(): UserRow[] {
    return this.db.listUsers();
  }

  listBans(): { uid: string; reason: string; bannedBy: string; bannedMs: number }[] {
    return this.db.listBans();
  }

  isBanned(uid: string): boolean {
    return this.db.isBanned(uid);
  }

  /** Kept for compatibility with the old reset endpoint. */
  resetPassword(email: string): void {
    this.createPasswordReset(email);
  }
}

export function readBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}
