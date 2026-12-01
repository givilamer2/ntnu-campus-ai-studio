/**
 * SQLite storage for the campus backend.
 *
 * Documents are stored as JSON in a single table keyed by (collection, id), which
 * mirrors the Firestore document model the client already speaks. Queries use
 * SQLite's JSON1 functions so no schema migration is needed per collection.
 *
 * Works on both runtimes we deploy with: `node:sqlite` (dev, Node 22+) and
 * `bun:sqlite` (production image).
 */

export interface StoredDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface QueryFilter {
  field: string;
  op: '==' | '!=' | '>' | '>=' | '<' | '<=';
  value: unknown;
}

export interface QueryOptions {
  filters?: QueryFilter[];
  limit?: number;
  orderBy?: { field: string; direction: 'asc' | 'desc' };
}

interface SqliteStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
  collection TEXT NOT NULL,
  id         TEXT NOT NULL,
  data       TEXT NOT NULL,
  updated_ms INTEGER NOT NULL,
  PRIMARY KEY (collection, id)
);
CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents (collection);

CREATE TABLE IF NOT EXISTS users (
  uid            TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  username       TEXT UNIQUE,
  display_name   TEXT NOT NULL,
  password_hash  TEXT,
  password_salt  TEXT,
  provider       TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  is_admin       INTEGER NOT NULL DEFAULT 0,
  created_ms     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  uid         TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  expires_ms  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_uid ON sessions (uid);

CREATE TABLE IF NOT EXISTS oauth_codes (
  code        TEXT PRIMARY KEY,
  uid         TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  expires_ms  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS email_tokens (
  token       TEXT PRIMARY KEY,
  uid         TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  expires_ms  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_tokens_uid ON email_tokens (uid, purpose);

CREATE TABLE IF NOT EXISTS oauth_identities (
  provider    TEXT NOT NULL,
  sub         TEXT NOT NULL,
  uid         TEXT NOT NULL,
  created_ms  INTEGER NOT NULL,
  PRIMARY KEY (provider, sub)
);
CREATE INDEX IF NOT EXISTS idx_oauth_identities_uid ON oauth_identities (uid);

CREATE TABLE IF NOT EXISTS bans (
  uid         TEXT PRIMARY KEY,
  reason      TEXT NOT NULL,
  banned_by   TEXT NOT NULL,
  banned_ms   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kicks (
  player_id   TEXT PRIMARY KEY,
  uid         TEXT NOT NULL,
  reason      TEXT NOT NULL,
  kicked_by   TEXT NOT NULL,
  kicked_ms   INTEGER NOT NULL,
  expires_ms  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kicks_uid ON kicks (uid);
`;

import { createRequire } from 'node:module';

const nodeRequire = createRequire(import.meta.url);

function isBunRuntime(): boolean {
  return typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined';
}

export class CampusDatabase {
  private db: SqliteDatabase;

  constructor(filePath: string) {
    if (isBunRuntime()) {
      const { Database } = nodeRequire('bun:sqlite') as {
        Database: new (path: string) => SqliteDatabase;
      };
      this.db = new Database(filePath);
    } else {
      const { DatabaseSync } = nodeRequire('node:sqlite') as {
        DatabaseSync: new (path: string) => SqliteDatabase;
      };
      this.db = new DatabaseSync(filePath);
    }
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  /** Cheap liveness check used by /api/health. */
  ping(): boolean {
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return true;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------- documents

  getDoc(collection: string, id: string): StoredDoc | null {
    const row = this.db
      .prepare('SELECT id, data FROM documents WHERE collection = ? AND id = ?')
      .get(collection, id) as { id: string; data: string } | undefined;
    if (!row) return null;
    return { id: row.id, data: JSON.parse(row.data) as Record<string, unknown> };
  }

  setDoc(collection: string, id: string, data: Record<string, unknown>): void {
    this.db
      .prepare(
        `INSERT INTO documents (collection, id, data, updated_ms) VALUES (?, ?, ?, ?)
         ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_ms = excluded.updated_ms`,
      )
      .run(collection, id, JSON.stringify(data), Date.now());
  }

  /** Shallow merge, matching Firestore's updateDoc semantics. */
  updateDoc(collection: string, id: string, patch: Record<string, unknown>): boolean {
    const existing = this.getDoc(collection, id);
    if (!existing) return false;
    this.setDoc(collection, id, { ...existing.data, ...patch });
    return true;
  }

  deleteDoc(collection: string, id: string): boolean {
    const before = this.getDoc(collection, id);
    if (!before) return false;
    this.db.prepare('DELETE FROM documents WHERE collection = ? AND id = ?').run(collection, id);
    return true;
  }

  /** Copies the live database to a standalone SQLite file using SQLite's backup primitive. */
  backupTo(filePath: string): void {
    const escaped = filePath.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}'`);
  }

  queryDocs(collection: string, options: QueryOptions = {}): StoredDoc[] {
    const clauses = ['collection = ?'];
    const params: unknown[] = [collection];

    for (const filter of options.filters ?? []) {
      const path = `'$.${filter.field.replace(/[^a-zA-Z0-9_]/g, '')}'`;
      const op = filter.op === '==' ? '=' : filter.op;
      clauses.push(`json_extract(data, ${path}) ${op} ?`);
      // SQLite cannot bind booleans or undefined; normalize to JSON-compatible scalars.
      const value =
        typeof filter.value === 'boolean'
          ? filter.value
            ? 1
            : 0
          : filter.value === null || filter.value === undefined
            ? null
            : filter.value;
      params.push(value);
    }

    let sql = `SELECT id, data FROM documents WHERE ${clauses.join(' AND ')}`;
    if (options.orderBy) {
      const field = options.orderBy.field.replace(/[^a-zA-Z0-9_]/g, '');
      const dir = options.orderBy.direction === 'desc' ? 'DESC' : 'ASC';
      sql += ` ORDER BY json_extract(data, '$.${field}') ${dir}`;
    }
    if (options.limit && options.limit > 0) {
      // SQLite rejects a fractional LIMIT with "datatype mismatch".
      const limit = Math.max(1, Math.floor(options.limit));
      sql += ' LIMIT ?';
      params.push(limit);
    }

    const rows = this.db.prepare(sql).all(...params) as { id: string; data: string }[];
    return rows.map((row) => ({
      id: row.id,
      data: JSON.parse(row.data) as Record<string, unknown>,
    }));
  }

  // -------------------------------------------------------------------- users

  createUser(user: {
    uid: string;
    email: string;
    username: string | null;
    displayName: string;
    passwordHash: string | null;
    passwordSalt: string | null;
    provider: string;
    emailVerified: boolean;
    isAdmin: boolean;
  }): void {
    this.db
      .prepare(
        `INSERT INTO users (uid, email, username, display_name, password_hash, password_salt,
                            provider, email_verified, is_admin, created_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        user.uid,
        user.email.toLowerCase(),
        user.username,
        user.displayName,
        user.passwordHash,
        user.passwordSalt,
        user.provider,
        user.emailVerified ? 1 : 0,
        user.isAdmin ? 1 : 0,
        Date.now(),
      );
  }

  findUserByEmail(email: string): UserRow | null {
    return (
      (this.db
        .prepare('SELECT * FROM users WHERE email = ?')
        .get(email.toLowerCase()) as UserRow | undefined) ?? null
    );
  }

  findUserByUsername(username: string): UserRow | null {
    return (
      (this.db
        .prepare('SELECT * FROM users WHERE username = ?')
        .get(username.toLowerCase()) as UserRow | undefined) ?? null
    );
  }

  findUserByUid(uid: string): UserRow | null {
    return (
      (this.db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as UserRow | undefined) ?? null
    );
  }

  setUserAdmin(uid: string, isAdmin: boolean): void {
    this.db.prepare('UPDATE users SET is_admin = ? WHERE uid = ?').run(isAdmin ? 1 : 0, uid);
  }

  setEmailVerified(uid: string): void {
    this.db.prepare('UPDATE users SET email_verified = 1 WHERE uid = ?').run(uid);
  }

  updatePassword(uid: string, passwordHash: string, passwordSalt: string): void {
    this.db
      .prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE uid = ?')
      .run(passwordHash, passwordSalt, uid);
  }

  listUsers(): UserRow[] {
    return this.db.prepare('SELECT * FROM users ORDER BY created_ms DESC').all() as UserRow[];
  }

  // ----------------------------------------------------------------- sessions

  createSession(token: string, uid: string, ttlMs: number): void {
    const now = Date.now();
    this.db
      .prepare('INSERT INTO sessions (token, uid, created_ms, expires_ms) VALUES (?, ?, ?, ?)')
      .run(token, uid, now, now + ttlMs);
  }

  findSession(token: string): { uid: string; expiresMs: number } | null {
    const row = this.db
      .prepare('SELECT uid, expires_ms FROM sessions WHERE token = ?')
      .get(token) as { uid: string; expires_ms: number } | undefined;
    if (!row) return null;
    if (row.expires_ms < Date.now()) {
      this.deleteSession(token);
      return null;
    }
    return { uid: row.uid, expiresMs: row.expires_ms };
  }

  deleteSession(token: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  deleteSessionsForUser(uid: string): void {
    this.db.prepare('DELETE FROM sessions WHERE uid = ?').run(uid);
  }

  purgeExpiredSessions(): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_ms < ?').run(Date.now());
  }

  // -------------------------------------------------------------- oauth codes

  purgeExpiredOAuthCodes(): void {
    this.db.prepare('DELETE FROM oauth_codes WHERE expires_ms < ?').run(Date.now());
  }

  createOAuthCode(code: string, uid: string, ttlMs: number): void {
    const now = Date.now();
    this.db
      .prepare('INSERT INTO oauth_codes (code, uid, created_ms, expires_ms) VALUES (?, ?, ?, ?)')
      .run(code, uid, now, now + ttlMs);
  }

  // -------------------------------------------------------- oauth identities

  linkOAuthIdentity(provider: string, sub: string, uid: string): void {
    this.db
      .prepare(
        `INSERT INTO oauth_identities (provider, sub, uid, created_ms) VALUES (?, ?, ?, ?)
         ON CONFLICT(provider, sub) DO UPDATE SET uid = excluded.uid`,
      )
      .run(provider, sub, uid, Date.now());
  }

  findOAuthIdentity(provider: string, sub: string): string | null {
    const row = this.db
      .prepare('SELECT uid FROM oauth_identities WHERE provider = ? AND sub = ?')
      .get(provider, sub) as { uid: string } | undefined;
    return row?.uid ?? null;
  }

  // ------------------------------------------------------------- email tokens

  createEmailToken(token: string, uid: string, purpose: string, ttlMs: number): void {
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO email_tokens (token, uid, purpose, created_ms, expires_ms) VALUES (?, ?, ?, ?, ?)',
      )
      .run(token, uid, purpose, now, now + ttlMs);
  }

  /** Single-use: the row is deleted as it is read. */
  consumeEmailToken(token: string, purpose: string): string | null {
    const row = this.db
      .prepare('SELECT uid, expires_ms FROM email_tokens WHERE token = ? AND purpose = ?')
      .get(token, purpose) as { uid: string; expires_ms: number } | undefined;
    if (!row) return null;
    this.db.prepare('DELETE FROM email_tokens WHERE token = ?').run(token);
    if (row.expires_ms < Date.now()) return null;
    return row.uid;
  }

  deleteEmailTokensForUser(uid: string, purpose?: string): void {
    if (purpose) {
      this.db.prepare('DELETE FROM email_tokens WHERE uid = ? AND purpose = ?').run(uid, purpose);
    } else {
      this.db.prepare('DELETE FROM email_tokens WHERE uid = ?').run(uid);
    }
  }

  purgeExpiredEmailTokens(): void {
    this.db.prepare('DELETE FROM email_tokens WHERE expires_ms < ?').run(Date.now());
  }

  // -------------------------------------------------------------------- bans

  isBanned(uid: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 AS present FROM bans WHERE uid = ?').get(uid));
  }

  getBan(uid: string): { uid: string; reason: string; bannedBy: string; bannedMs: number } | null {
    const row = this.db
      .prepare('SELECT uid, reason, banned_by, banned_ms FROM bans WHERE uid = ?')
      .get(uid) as
      | { uid: string; reason: string; banned_by: string; banned_ms: number }
      | undefined;
    if (!row) return null;
    return { uid: row.uid, reason: row.reason, bannedBy: row.banned_by, bannedMs: row.banned_ms };
  }

  banUser(uid: string, reason: string, bannedBy: string): void {
    this.db
      .prepare(
        `INSERT INTO bans (uid, reason, banned_by, banned_ms) VALUES (?, ?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET reason = excluded.reason, banned_by = excluded.banned_by, banned_ms = excluded.banned_ms`,
      )
      .run(uid, reason, bannedBy, Date.now());
  }

  unbanUser(uid: string): boolean {
    const before = this.getBan(uid);
    this.db.prepare('DELETE FROM bans WHERE uid = ?').run(uid);
    return Boolean(before);
  }

  listBans(): { uid: string; reason: string; bannedBy: string; bannedMs: number }[] {
    const rows = this.db
      .prepare('SELECT uid, reason, banned_by, banned_ms FROM bans ORDER BY banned_ms DESC')
      .all() as { uid: string; reason: string; banned_by: string; banned_ms: number }[];
    return rows.map((row) => ({
      uid: row.uid,
      reason: row.reason,
      bannedBy: row.banned_by,
      bannedMs: row.banned_ms,
    }));
  }

  // -------------------------------------------------------------------- kicks

  kickPlayer(playerId: string, uid: string, reason: string, kickedBy: string, ttlMs: number): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO kicks (player_id, uid, reason, kicked_by, kicked_ms, expires_ms) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET reason = excluded.reason, kicked_by = excluded.kicked_by, kicked_ms = excluded.kicked_ms, expires_ms = excluded.expires_ms`,
      )
      .run(playerId, uid, reason, kickedBy, now, now + ttlMs);
  }

  getActiveKick(playerId: string, uid?: string): { reason: string; expiresMs: number } | null {
    const row = uid
      ? (this.db
          .prepare(
            'SELECT reason, expires_ms FROM kicks WHERE player_id = ? OR uid = ? ORDER BY kicked_ms DESC LIMIT 1',
          )
          .get(playerId, uid) as { reason: string; expires_ms: number } | undefined)
      : (this.db
          .prepare('SELECT reason, expires_ms FROM kicks WHERE player_id = ?')
          .get(playerId) as { reason: string; expires_ms: number } | undefined);
    if (!row) return null;
    if (row.expires_ms < Date.now()) {
      this.db.prepare('DELETE FROM kicks WHERE player_id = ?').run(playerId);
      return null;
    }
    return { reason: row.reason, expiresMs: row.expires_ms };
  }

  purgeExpiredKicks(): void {
    this.db.prepare('DELETE FROM kicks WHERE expires_ms < ?').run(Date.now());
  }

  /** Single-use: the row is deleted as it is read. */
  consumeOAuthCode(code: string): string | null {
    const row = this.db
      .prepare('SELECT uid, expires_ms FROM oauth_codes WHERE code = ?')
      .get(code) as { uid: string; expires_ms: number } | undefined;
    if (!row) return null;
    this.db.prepare('DELETE FROM oauth_codes WHERE code = ?').run(code);
    if (row.expires_ms < Date.now()) return null;
    return row.uid;
  }
}

export interface UserRow {
  uid: string;
  email: string;
  username: string | null;
  display_name: string;
  password_hash: string | null;
  password_salt: string | null;
  provider: string;
  email_verified: number;
  is_admin: number;
  created_ms: number;
}

export function toPublicUser(row: UserRow): {
  uid: string;
  email: string;
  username: string | null;
  displayName: string;
  provider: string;
  emailVerified: boolean;
  isAdmin: boolean;
} {
  return {
    uid: row.uid,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    provider: row.provider,
    emailVerified: row.email_verified === 1,
    isAdmin: row.is_admin === 1,
  };
}
