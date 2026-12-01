/**
 * REST API mirroring the Firestore operations the client used to perform.
 *
 * Authorization is enforced here, server-side, using the session token. The
 * client can no longer claim an ownerUid or an admin flag.
 */

import type { Express, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { CampusDatabase, QueryFilter } from './db';
import { AuthError, AuthService, readBearerToken } from './auth';
import { isMailConfigured, Mailer, resetEmail, verificationEmail } from './mailer';
import { clientAddress, RateLimiter, type RateLimitRule } from './rate-limit';
import type { ChangeFeed } from './realtime';

/** Collections the client may read and write through the generic document API. */
const WRITABLE_COLLECTIONS = new Set([
  'campus_builds',
  'campus_chats',
  'campus_friendships',
  'campus_inbox',
  'campus_notes',
  'campus_players',
  'campus_stories',
  'campus_worlds',
]);

/** Collections only an admin may write. */
const ADMIN_ONLY_COLLECTIONS = new Set(['campus_roles', 'campus_bans', 'campus_kicks']);

/** Public sandbox content a player may create without registering. */
const GUEST_WRITE_COLLECTIONS = new Set([
  'campus_builds',
  'campus_chats',
  'campus_notes',
  'campus_players',
  'campus_stories',
  'campus_worlds',
]);

const GUEST_OWNER_UID = 'guest';

const READABLE_COLLECTIONS = new Set([...WRITABLE_COLLECTIONS, ...ADMIN_ONLY_COLLECTIONS]);

const MAX_BODY_BYTES = 96 * 1024;
const AUTH_RATE: Record<string, RateLimitRule> = {
  signup: { name: 'auth-signup', limit: 8, windowMs: 60_000 },
  signin: { name: 'auth-signin', limit: 30, windowMs: 60_000 },
  reset: { name: 'auth-reset', limit: 8, windowMs: 60_000 },
  verify: { name: 'auth-verify', limit: 20, windowMs: 60_000 },
  resend: { name: 'auth-resend', limit: 5, windowMs: 60_000 },
  guestWrite: { name: 'guest-write', limit: 180, windowMs: 60_000 },
};

export interface ApiOptions {
  mailer: Mailer;
  publicOrigin: string;
  /** Development-only convenience: return the email link in the JSON response. */
  exposeDevLinks?: boolean;
  limiter?: RateLimiter;
  onBackup?: () => Promise<string | null>;
  onAdminMovePlayer?: (playerId: string, x: number, z: number) => void;
}

function isValidId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isParticipant(data: Record<string, unknown>, uid: string): boolean {
  return data.userAUid === uid || data.userBUid === uid;
}

function canReadDoc(
  collection: string,
  data: Record<string, unknown>,
  uid: string | null,
  isAdmin: boolean,
): boolean {
  if (isAdmin) return true;
  if (collection === 'campus_inbox') {
    return Boolean(uid) && (data.recipientUid === uid || data.senderUid === uid);
  }
  if (collection === 'campus_friendships') {
    return Boolean(uid) && isParticipant(data, uid as string);
  }
  return true;
}

function canMutateDoc(
  collection: string,
  existing: Record<string, unknown> | null,
  next: Record<string, unknown>,
  uid: string,
  isAdmin: boolean,
): boolean {
  if (isAdmin) return true;
  if (collection === 'campus_worlds') return true;
  if (collection === 'campus_chats') {
    return !existing || existing.ownerUid === uid;
  }
  if (collection === 'campus_friendships') return isParticipant(next, uid);
  if (collection === 'campus_inbox') {
    return next.senderUid === uid || next.recipientUid === uid || Boolean(existing && canMutateDoc('', existing, existing, uid, isAdmin));
  }
  if (!existing) return true;
  const owner = String(existing.ownerUid ?? '');
  return !owner || owner === uid;
}

function canAcceptFriendship(
  collection: string,
  existing: Record<string, unknown> | null,
  next: Record<string, unknown>,
  uid: string,
  isAdmin: boolean,
): boolean {
  if (collection !== 'campus_friendships' || isAdmin) return true;
  if (next.status !== 'accepted') return true;
  // New friendships always start pending; only the recipient of an existing
  // pending request may accept it. `requestedBy` is server-managed below, so
  // the requester cannot rewrite it and accept their own request.
  if (!existing) return false;
  if (existing.status === 'accepted') return true;
  return existing.requestedBy !== uid;
}

export function registerApi(
  app: Express,
  db: CampusDatabase,
  auth: AuthService,
  feed: ChangeFeed,
  options: ApiOptions,
): void {
  const limiter = options.limiter ?? new RateLimiter();
  // Auth responses can contain session tokens or account state. Never let a
  // browser or intermediary cache them, including OAuth provider discovery.
  app.use('/api/auth', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  const requireUser = (req: Request): NonNullable<ReturnType<AuthService['authenticate']>> => {
    const user = auth.authenticate(readBearerToken(req.headers.authorization));
    if (!user) {
      const token = readBearerToken(req.headers.authorization);
      const ban = auth.getBanForToken(token);
      if (ban) {
        throw new AuthError(403, 'banned', `This account has been banned: ${ban.reason}`);
      }
      throw new AuthError(401, 'unauthenticated', 'Sign in to continue.');
    }
    return user;
  };

  const optionalUser = (req: Request) =>
    auth.authenticate(readBearerToken(req.headers.authorization));

  const rateLimit = (
    req: Request,
    res: Response,
    rule: RateLimitRule,
    keySuffix = '',
  ): boolean => {
    const key = `${clientAddress(req)}:${keySuffix}`;
    const result = limiter.check(key, rule);
    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({
        error: {
          code: 'rate-limited',
          message: 'Too many attempts. Please wait a moment and try again.',
          retryAfterMs: result.retryAfterMs,
        },
      });
      return false;
    }
    return true;
  };

  const sendVerification = async (uid: string, user: { email: string; displayName: string }) => {
    const token = auth.createEmailVerification(uid);
    const link = `${options.publicOrigin}/?verifyToken=${encodeURIComponent(token)}`;
    const mail = verificationEmail(link, user.displayName || user.email);
    const delivery = await options.mailer.send({
      to: user.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      previewUrl: link,
    });
    return { delivery, link };
  };

  const sendReset = async (email: string) => {
    const reset = auth.createPasswordReset(email);
    if (!reset) return null;
    const link = `${options.publicOrigin}/?resetToken=${encodeURIComponent(reset.token)}`;
    const mail = resetEmail(link, reset.user.displayName || reset.user.email);
    const delivery = await options.mailer.send({
      to: reset.user.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      previewUrl: link,
    });
    return { delivery, link };
  };

  const handle =
    (fn: (req: Request, res: Response) => void | Promise<void>) =>
    async (req: Request, res: Response): Promise<void> => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof AuthError) {
          res.status(err.status).json({ error: { code: err.code, message: err.message } });
          return;
        }
        const message = err instanceof Error ? err.message : 'Unexpected server error';
        res.status(500).json({ error: { code: 'internal', message } });
      }
    };

  // --------------------------------------------------------------------- auth

  app.post(
    '/api/auth/signup',
    handle(async (req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.signup)) return;
      const body = asRecord(req.body);
      const email = String(body.email ?? '');
      const result = auth.signUp({
        email,
        password: String(body.password ?? ''),
        username: body.username ? String(body.username) : undefined,
        displayName: body.displayName ? String(body.displayName) : undefined,
      });
      const verification = await sendVerification(result.user.uid, result.user);
      res.status(201).json({
        ...result,
        verification: {
          sent: verification.delivery.delivered,
          provider: verification.delivery.provider,
          ...(options.exposeDevLinks ? { devLink: verification.link } : {}),
        },
      });
    }),
  );

  app.post(
    '/api/auth/signin',
    handle((req, res) => {
      const body = asRecord(req.body);
      const identifier = String(body.identifier ?? body.email ?? '');
      if (!rateLimit(req, res, AUTH_RATE.signin)) return;
      const result = auth.signIn({
        identifier,
        password: String(body.password ?? ''),
      });
      res.json(result);
    }),
  );

  app.post(
    '/api/auth/signout',
    handle((req, res) => {
      auth.signOut(readBearerToken(req.headers.authorization));
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/auth/me',
    handle((req, res) => {
      const token = readBearerToken(req.headers.authorization);
      const user = auth.authenticate(token);
      if (!user) {
        const ban = auth.getBanForToken(token);
        res.json({ user: null, ...(ban ? { banned: true, ban: { reason: ban.reason } } : {}) });
        return;
      }
      res.json({ user });
    }),
  );

  app.post(
    '/api/auth/resend-verification',
    handle(async (req, res) => {
      const user = requireUser(req);
      if (!rateLimit(req, res, AUTH_RATE.resend, user.uid)) return;
      if (user.emailVerified) {
        res.json({ ok: true, alreadyVerified: true });
        return;
      }
      const verification = await sendVerification(user.uid, user);
      res.json({
        ok: true,
        sent: verification.delivery.delivered,
        provider: verification.delivery.provider,
        ...(options.exposeDevLinks ? { devLink: verification.link } : {}),
      });
    }),
  );

  app.post(
    '/api/auth/verify-email',
    handle((req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.verify)) return;
      const body = asRecord(req.body);
      const result = auth.verifyEmail(String(body.token ?? ''));
      res.json({ ok: true, ...result });
    }),
  );

  app.post(
    '/api/auth/reset',
    handle(async (req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.reset)) return;
      const body = asRecord(req.body);
      const email = String(body.email ?? body.identifier ?? '');
      const reset = await sendReset(email);
      // Production always returns the same response, whether or not the
      // account exists. Local development may expose the link for testing.
      if (!options.exposeDevLinks) {
        res.json({ ok: true });
        return;
      }
      res.json({
        ok: true,
        sent: Boolean(reset?.delivery.delivered),
        provider: reset?.delivery.provider ?? 'none',
        ...(reset ? { devLink: reset.link } : {}),
        ...(reset && !isMailConfigured(options.mailer.config)
          ? { note: 'Email delivery is not configured; use devLink locally.' }
          : {}),
      });
    }),
  );

  app.post(
    '/api/auth/reset/confirm',
    handle((req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.reset)) return;
      const body = asRecord(req.body);
      const result = auth.resetPasswordWithToken(
        String(body.token ?? ''),
        String(body.password ?? ''),
      );
      res.json({ ok: true, user: result.user });
    }),
  );

  app.post(
    '/api/auth/exchange',
    handle((req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.signin)) return;
      const body = asRecord(req.body);
      const result = auth.exchangeOAuthCode(String(body.code ?? ''));
      res.json(result);
    }),
  );

  app.post(
    '/api/auth/google/exchange',
    handle((req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.signin)) return;
      const body = asRecord(req.body);
      const result = auth.exchangeOAuthCode(String(body.code ?? ''));
      res.json(result);
    }),
  );

  app.post(
    '/api/auth/apple/exchange',
    handle((req, res) => {
      if (!rateLimit(req, res, AUTH_RATE.signin)) return;
      const body = asRecord(req.body);
      const result = auth.exchangeOAuthCode(String(body.code ?? ''));
      res.json(result);
    }),
  );

  // ---------------------------------------------------------------- documents

  app.get(
    '/api/docs/:collection',
    handle((req, res) => {
      const { collection } = req.params;
      if (!READABLE_COLLECTIONS.has(collection)) {
        throw new AuthError(404, 'unknown-collection', 'Unknown collection.');
      }
      const user = optionalUser(req);
      if (ADMIN_ONLY_COLLECTIONS.has(collection) && !user?.isAdmin) {
        throw new AuthError(403, 'forbidden', 'Admins only.');
      }
      if (collection === 'campus_inbox' && !user) {
        throw new AuthError(401, 'unauthenticated', 'Sign in to read your inbox.');
      }
      if (collection === 'campus_inbox' && user && !user.isAdmin && !req.query.filter) {
        throw new AuthError(403, 'forbidden', 'Inbox queries must be scoped to your account.');
      }
      if (collection === 'campus_friendships' && !user) {
        throw new AuthError(401, 'unauthenticated', 'Sign in to read friendships.');
      }

      const filters: QueryFilter[] = [];
      const rawFilters = req.query.filter;
      if (typeof rawFilters === 'string' && rawFilters) {
        for (const part of rawFilters.split(',')) {
          const [field, op, ...rest] = part.split(':');
          const value = rest.join(':');
          if (!field || !op) continue;
          if (!['==', '!=', '>', '>=', '<', '<='].includes(op)) continue;
          filters.push({
            field,
            op: op as QueryFilter['op'],
            value: value === 'true' ? true : value === 'false' ? false : value,
          });
        }
      }

      if (collection === 'campus_friendships' && user && !user.isAdmin) {
        const scoped = filters.some(
          (filter) =>
            (filter.field === 'userAUid' || filter.field === 'userBUid') &&
            filter.value === user.uid,
        );
        if (!scoped) {
          throw new AuthError(403, 'forbidden', 'Friendship queries must be scoped to your account.');
        }
      }

      if (collection === 'campus_inbox' && user && !user.isAdmin) {
        const scoped = filters.some(
          (filter) => filter.field === 'recipientUid' && filter.value === user.uid,
        );
        if (!scoped) {
          filters.push({ field: 'recipientUid', op: '==', value: user.uid });
        }
      }

      const limitRaw = Number(req.query.limit);
      const limit =
        Number.isFinite(limitRaw) && limitRaw >= 1
          ? Math.min(Math.floor(limitRaw), 500)
          : undefined;
      const newestFirst =
        collection === 'campus_chats' ||
        collection === 'campus_stories' ||
        collection === 'campus_notes' ||
        collection === 'campus_inbox';
      const docs = db.queryDocs(collection, {
        filters,
        limit,
        ...(newestFirst
          ? { orderBy: { field: 'updatedMs', direction: 'desc' as const } }
          : collection === 'campus_builds'
            ? { orderBy: { field: 'createdMs', direction: 'asc' as const } }
            : {}),
      });
      res.json({ docs });
    }),
  );

  app.get(
    '/api/docs/:collection/:id',
    handle((req, res) => {
      const { collection, id } = req.params;
      if (!READABLE_COLLECTIONS.has(collection) || !isValidId(id)) {
        throw new AuthError(404, 'not-found', 'Document not found.');
      }
      const user = optionalUser(req);
      if (ADMIN_ONLY_COLLECTIONS.has(collection) && !user?.isAdmin) {
        throw new AuthError(403, 'forbidden', 'Admins only.');
      }
      const doc = db.getDoc(collection, id);
      if (!doc) {
        res.status(404).json({ error: { code: 'not-found', message: 'Document not found.' } });
        return;
      }
      if (!canReadDoc(collection, doc.data, user?.uid ?? null, Boolean(user?.isAdmin))) {
        throw new AuthError(403, 'forbidden', 'You cannot read that document.');
      }
      res.json({ doc });
    }),
  );

  app.put(
    '/api/docs/:collection/:id',
    handle((req, res) => {
      const { collection, id } = req.params;
      if (!isValidId(id)) throw new AuthError(400, 'invalid-id', 'Invalid document id.');
      if (!WRITABLE_COLLECTIONS.has(collection) && !ADMIN_ONLY_COLLECTIONS.has(collection)) {
        throw new AuthError(404, 'unknown-collection', 'Unknown collection.');
      }

      const authenticated = optionalUser(req);
      const bearer = readBearerToken(req.headers.authorization);
      if (!authenticated && bearer) {
        const ban = auth.getBanForToken(bearer);
        if (ban) throw new AuthError(403, 'banned', `This account has been banned: ${ban.reason}`);
        throw new AuthError(401, 'unauthenticated', 'Sign in again to continue.');
      }
      if (ADMIN_ONLY_COLLECTIONS.has(collection) && !authenticated?.isAdmin) {
        throw new AuthError(403, 'forbidden', 'Admins only.');
      }
      if (!authenticated && !GUEST_WRITE_COLLECTIONS.has(collection)) {
        throw new AuthError(401, 'unauthenticated', 'Sign in to continue.');
      }
      if (!authenticated && !rateLimit(req, res, AUTH_RATE.guestWrite)) return;
      const user = authenticated ?? {
        uid: GUEST_OWNER_UID,
        email: '',
        username: null,
        displayName: 'Campus Guest',
        provider: 'guest',
        emailVerified: false,
        isAdmin: false,
      };

      const body = asRecord(req.body);
      const data = asRecord(body.data);
      if (JSON.stringify(data).length > MAX_BODY_BYTES) {
        throw new AuthError(413, 'too-large', 'Document is too large.');
      }

      const existing = db.getDoc(collection, id);
      const now = Date.now();
      const sanitized = { ...data };
      delete sanitized.ownerUid;
      delete sanitized.createdMs;
      delete sanitized.updatedMs;
      if (collection === 'campus_friendships') delete sanitized.requestedBy;

      const merged: Record<string, unknown> = {
        ...(existing?.data ?? {}),
        ...sanitized,
        ownerUid: existing ? (existing.data.ownerUid ?? user.uid) : user.uid,
        updatedMs: now,
      };
      if (!existing) merged.createdMs = now;

      if (collection === 'campus_inbox') {
        merged.senderUid = existing ? (existing.data.senderUid ?? user.uid) : user.uid;
        if (typeof merged.recipientUid !== 'string' || !merged.recipientUid) {
          throw new AuthError(400, 'invalid-recipient', 'A recipient is required.');
        }
      }
      if (collection === 'campus_chats') {
        merged.senderUid = existing ? (existing.data.senderUid ?? user.uid) : user.uid;
      }
      if (collection === 'campus_friendships') {
        if (!isParticipant(merged, user.uid) && !user.isAdmin) {
          throw new AuthError(403, 'forbidden', 'Friendships must involve your account.');
        }
        if (!existing) merged.requestedBy = user.uid;
        if (!canAcceptFriendship(collection, existing?.data ?? null, merged, user.uid, user.isAdmin)) {
          throw new AuthError(403, 'forbidden', 'Only the recipient can accept a friend request.');
        }
      }

      if (JSON.stringify(merged).length > MAX_BODY_BYTES) {
        throw new AuthError(413, 'too-large', 'Document is too large.');
      }
      if (!canMutateDoc(collection, existing?.data ?? null, merged, user.uid, user.isAdmin)) {
        throw new AuthError(403, 'forbidden', 'You do not own this document.');
      }

      db.setDoc(collection, id, merged);
      feed.publish(collection, id, merged);
      res.json({ doc: { id, data: merged } });
    }),
  );

  app.patch(
    '/api/docs/:collection/:id',
    handle((req, res) => {
      const { collection, id } = req.params;
      if (!isValidId(id)) throw new AuthError(400, 'invalid-id', 'Invalid document id.');
      if (!WRITABLE_COLLECTIONS.has(collection) && !ADMIN_ONLY_COLLECTIONS.has(collection)) {
        throw new AuthError(404, 'unknown-collection', 'Unknown collection.');
      }

      const authenticated = optionalUser(req);
      const bearer = readBearerToken(req.headers.authorization);
      if (!authenticated && bearer) {
        const ban = auth.getBanForToken(bearer);
        if (ban) throw new AuthError(403, 'banned', `This account has been banned: ${ban.reason}`);
        throw new AuthError(401, 'unauthenticated', 'Sign in again to continue.');
      }
      if (ADMIN_ONLY_COLLECTIONS.has(collection) && !authenticated?.isAdmin) {
        throw new AuthError(403, 'forbidden', 'Admins only.');
      }
      if (!authenticated && !GUEST_WRITE_COLLECTIONS.has(collection)) {
        throw new AuthError(401, 'unauthenticated', 'Sign in to continue.');
      }
      if (!authenticated && !rateLimit(req, res, AUTH_RATE.guestWrite)) return;
      const user = authenticated ?? {
        uid: GUEST_OWNER_UID,
        email: '',
        username: null,
        displayName: 'Campus Guest',
        provider: 'guest',
        emailVerified: false,
        isAdmin: false,
      };

      const existing = db.getDoc(collection, id);
      if (!existing) {
        res.status(404).json({ error: { code: 'not-found', message: 'Document not found.' } });
        return;
      }
      const patch = asRecord(req.body);
      delete patch.ownerUid;
      delete patch.createdMs;
      delete patch.updatedMs;
      if (collection === 'campus_friendships') {
        const requestedBy = patch.requestedBy;
        delete patch.requestedBy;
        if (
          requestedBy !== undefined &&
          requestedBy !== existing.data.requestedBy &&
          !user.isAdmin
        ) {
          throw new AuthError(403, 'forbidden', 'Friend request ownership cannot be changed.');
        }
      }
      const merged = { ...existing.data, ...patch, updatedMs: Date.now() };
      if (!canAcceptFriendship(collection, existing.data, merged, user.uid, user.isAdmin)) {
        throw new AuthError(403, 'forbidden', 'Only the recipient can accept a friend request.');
      }
      if (JSON.stringify(merged).length > MAX_BODY_BYTES) {
        throw new AuthError(413, 'too-large', 'Document is too large.');
      }
      if (!canMutateDoc(collection, existing.data, merged, user.uid, user.isAdmin)) {
        throw new AuthError(403, 'forbidden', 'You do not own this document.');
      }
      db.setDoc(collection, id, merged);
      feed.publish(collection, id, merged);
      res.json({ doc: { id, data: merged } });
    }),
  );

  app.delete(
    '/api/docs/:collection/:id',
    handle((req, res) => {
      const { collection, id } = req.params;
      if (!isValidId(id)) throw new AuthError(400, 'invalid-id', 'Invalid document id.');
      if (!WRITABLE_COLLECTIONS.has(collection) && !ADMIN_ONLY_COLLECTIONS.has(collection)) {
        throw new AuthError(404, 'unknown-collection', 'Unknown collection.');
      }

      const authenticated = optionalUser(req);
      const bearer = readBearerToken(req.headers.authorization);
      if (!authenticated && bearer) {
        const ban = auth.getBanForToken(bearer);
        if (ban) throw new AuthError(403, 'banned', `This account has been banned: ${ban.reason}`);
        throw new AuthError(401, 'unauthenticated', 'Sign in again to continue.');
      }
      if (!authenticated && !GUEST_WRITE_COLLECTIONS.has(collection)) {
        throw new AuthError(401, 'unauthenticated', 'Sign in to continue.');
      }
      if (!authenticated && !rateLimit(req, res, AUTH_RATE.guestWrite)) return;
      const user = authenticated ?? {
        uid: GUEST_OWNER_UID,
        email: '',
        username: null,
        displayName: 'Campus Guest',
        provider: 'guest',
        emailVerified: false,
        isAdmin: false,
      };
      const existing = db.getDoc(collection, id);
      if (!existing) {
        res.json({ ok: true });
        return;
      }
      const owner = String(existing.data.ownerUid ?? '');
      if (
        !user.isAdmin &&
        !canMutateDoc(collection, existing.data, existing.data, user.uid, false) &&
        owner &&
        owner !== user.uid
      ) {
        throw new AuthError(403, 'forbidden', 'You do not own this document.');
      }

      db.deleteDoc(collection, id);
      // Keep participant scoping for the change event: a tombstone carrying the
      // old document tells scoped listeners to refresh and observe the removal.
      feed.publish(collection, id, { ...existing.data, __deleted: true });
      res.json({ ok: true });
    }),
  );

  // -------------------------------------------------------------------- admin

  const requireAdmin = (req: Request) => {
    const user = requireUser(req);
    if (!user.isAdmin) throw new AuthError(403, 'forbidden', 'Admins only.');
    return user;
  };

  const findUser = (uid: string) => auth.listUsers().find((row) => row.uid === uid) ?? null;

  app.post(
    '/api/admin/users/:uid/role',
    handle((req, res) => {
      const user = requireAdmin(req);
      const targetUid = req.params.uid;
      const target = findUser(targetUid);
      if (!target) throw new AuthError(404, 'not-found', 'Account not found.');
      const body = asRecord(req.body);
      const grant = Boolean(body.isAdmin);
      auth.setAdmin(targetUid, grant);
      const docId = targetUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      if (grant) {
        const role = {
          uid: targetUid,
          email: target.email,
          role: 'admin',
          grantedBy: user.uid,
          updatedMs: Date.now(),
        };
        db.setDoc('campus_roles', docId, role);
        feed.publish('campus_roles', docId, role);
      } else {
        db.deleteDoc('campus_roles', docId);
        feed.publish('campus_roles', docId, null);
      }
      res.json({ ok: true, uid: targetUid, isAdmin: grant });
    }),
  );

  app.post(
    '/api/admin/users/:uid/ban',
    handle((req, res) => {
      const user = requireAdmin(req);
      const targetUid = req.params.uid;
      const target = findUser(targetUid);
      if (!target) throw new AuthError(404, 'not-found', 'Account not found.');
      if (targetUid === user.uid) {
        throw new AuthError(400, 'cannot-ban-self', 'You cannot ban your own account.');
      }
      const body = asRecord(req.body);
      const reason = String(body.reason ?? 'Campus rules violation').slice(0, 200);
      auth.banUser(targetUid, reason, user.uid);
      feed.disconnectUser(targetUid, reason);
      const docId = targetUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const ban = {
        uid: targetUid,
        email: target.email,
        reason,
        bannedBy: user.uid,
        bannedAtMs: Date.now(),
      };
      db.setDoc('campus_bans', docId, ban);
      feed.publish('campus_bans', docId, ban);
      res.json({ ok: true, uid: targetUid, reason });
    }),
  );

  app.post(
    '/api/admin/users/:uid/unban',
    handle((req, res) => {
      requireAdmin(req);
      const targetUid = req.params.uid;
      const removed = auth.unbanUser(targetUid);
      const docId = targetUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      db.deleteDoc('campus_bans', docId);
      feed.publish('campus_bans', docId, null);
      res.json({ ok: true, uid: targetUid, removed });
    }),
  );

  app.post(
    '/api/admin/kick',
    handle((req, res) => {
      const user = requireAdmin(req);
      const body = asRecord(req.body);
      const playerId = String(body.playerId ?? '').slice(0, 80);
      if (!isValidId(playerId)) {
        throw new AuthError(400, 'invalid-player', 'A valid player id is required.');
      }
      const reason = String(body.reason ?? 'Removed from Play Mode by an administrator.').slice(0, 200);
      const player = db.getDoc('campus_players', playerId);
      const ownerUid = String(player?.data.ownerUid ?? 'guest');
      db.kickPlayer(playerId, ownerUid, reason, user.uid, 10 * 60 * 1000);
      if (player) {
        const updated = {
          ...player.data,
          isHumanControlled: false,
          activity: 'npc_takeover',
          updatedMs: Date.now(),
        };
        db.setDoc('campus_players', playerId, updated);
        feed.publish('campus_players', playerId, updated);
      }
      const kick = {
        playerId,
        uid: ownerUid,
        reason,
        kickedBy: user.uid,
        kickedAtMs: Date.now(),
      };
      db.setDoc('campus_kicks', playerId, kick);
      feed.publish('campus_kicks', playerId, kick);
      res.json({ ok: true, playerId, reason });
    }),
  );

  app.post(
    '/api/admin/move-player',
    handle((req, res) => {
      requireAdmin(req);
      const body = asRecord(req.body);
      const playerId = String(body.playerId ?? '').slice(0, 80);
      if (!isValidId(playerId)) {
        throw new AuthError(400, 'invalid-player', 'A valid player id is required.');
      }
      const x = Math.max(-135, Math.min(135, Number(body.x) || 0));
      const z = Math.max(-135, Math.min(135, Number(body.z) || 0));
      const player = db.getDoc('campus_players', playerId);
      if (player) {
        const updated = {
          ...player.data,
          x: Math.round(x * 100) / 100,
          z: Math.round(z * 100) / 100,
          activity: 'walking',
          updatedMs: Date.now(),
        };
        db.setDoc('campus_players', playerId, updated);
        feed.publish('campus_players', playerId, updated);
      }
      options.onAdminMovePlayer?.(playerId, x, z);
      res.json({ ok: true, playerId, x, z });
    }),
  );

  app.get(
    '/api/admin/users',
    handle((req, res) => {
      requireAdmin(req);
      const bans = new Map(auth.listBans().map((ban) => [ban.uid, ban]));
      res.json({
        users: auth.listUsers().map((row) => ({
          uid: row.uid,
          email: row.email,
          username: row.username,
          displayName: row.display_name,
          provider: row.provider,
          emailVerified: row.email_verified === 1,
          isAdmin: row.is_admin === 1,
          createdMs: row.created_ms,
          banned: bans.has(row.uid),
          banReason: bans.get(row.uid)?.reason ?? null,
        })),
      });
    }),
  );

  app.post(
    '/api/admin/backup',
    handle(async (req, res) => {
      requireAdmin(req);
      if (!options.onBackup) {
        throw new AuthError(501, 'backup-unavailable', 'Backups are not configured on this server.');
      }
      const file = await options.onBackup();
      res.json({ ok: Boolean(file), file });
    }),
  );

  app.post(
    '/api/admin/purge-guests',
    handle((req, res) => {
      const user = requireUser(req);
      if (!user.isAdmin) throw new AuthError(403, 'forbidden', 'Admins only.');
      const players = db.queryDocs('campus_players');
      let removed = 0;
      for (const player of players) {
        const owner = String(player.data.ownerUid ?? '');
        if (!owner || owner === 'guest') {
          db.deleteDoc('campus_players', player.id);
          feed.publish('campus_players', player.id, null);
          removed += 1;
        }
      }
      res.json({ removed });
    }),
  );

  app.post(
    '/api/admin/clear-builds',
    handle((req, res) => {
      const user = requireUser(req);
      if (!user.isAdmin) throw new AuthError(403, 'forbidden', 'Admins only.');
      const builds = db.queryDocs('campus_builds');
      for (const build of builds) {
        db.deleteDoc('campus_builds', build.id);
        feed.publish('campus_builds', build.id, null);
      }
      res.json({ removed: builds.length });
    }),
  );

  // --------------------------------------------------------------- diagnostics

  app.get(
    '/api/admin/stats',
    handle((req, res) => {
      const user = requireUser(req);
      if (!user.isAdmin) throw new AuthError(403, 'forbidden', 'Admins only.');
      const counts: Record<string, number> = {};
      for (const collection of READABLE_COLLECTIONS) {
        counts[collection] = db.queryDocs(collection).length;
      }
      res.json({ counts, generatedId: randomUUID() });
    }),
  );
}
