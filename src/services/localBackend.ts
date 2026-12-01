/**
 * Client SDK for the local campus backend.
 *
 * This replaces the Firebase SDK. It exposes the same shape the sync hook
 * already uses (documents, queries, live subscriptions, auth state) so the
 * game logic did not have to be rewritten around a different data model.
 *
 * Auth: a session token is kept in localStorage and sent as a Bearer header.
 * Google sign-in, when configured, is a plain OAuth redirect handled by the
 * server; the browser only ever sees a single-use code.
 */

export interface LocalUser {
  uid: string;
  email: string;
  username: string | null;
  displayName: string;
  provider: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

export interface LocalDoc<T = Record<string, unknown>> {
  id: string;
  data: T;
}

export interface DocFilter {
  field: string;
  op: '==' | '!=' | '>' | '>=' | '<' | '<=';
  value: string | number | boolean;
}

export interface DocQuery {
  collection: string;
  filters?: DocFilter[];
  limit?: number;
}

export class BackendError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isRetryableRequestError(err: unknown): boolean {
  if (!(err instanceof BackendError)) return false;
  return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
}

const TOKEN_KEY = 'campus.session.token';
const AUTH_CODE_PARAM = 'authCode';
const AUTH_ERROR_PARAM = 'authError';

type AuthListener = (user: LocalUser | null) => void;
type DocListener = (docs: LocalDoc[]) => void;
export type PlayerSocketListener = (message: Record<string, unknown>) => void;

export interface PasswordResetResponse {
  sent?: boolean;
  provider?: string;
  devLink?: string;
  note?: string;
}

export interface VerificationResponse {
  sent?: boolean;
  provider?: string;
  alreadyVerified?: boolean;
  devLink?: string;
}

interface Subscription {
  query: DocQuery;
  listener: DocListener;
  lastSerialized: string;
  refreshing: boolean;
  dirty: boolean;
}

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Private browsing can block storage; the session then lasts for this tab only.
  }
}

class LocalBackend {
  private token: string | null = readStoredToken();
  private user: LocalUser | null = null;
  private authListeners = new Set<AuthListener>();
  private playerListeners = new Set<PlayerSocketListener>();
  private subscriptions = new Set<Subscription>();
  private socket: WebSocket | null = null;
  private reconnectTimer = 0;
  private authReady = false;
  private readyPromise: Promise<void> | null = null;
  pendingResetToken: string | null = null;

  // ------------------------------------------------------------------ transport

  private async request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const method = (init.method ?? 'GET').toUpperCase();
    // Reads are idempotent: ride out a brief API rollout or proxy 502/503/504.
    const attempts = method === 'GET' ? 3 : 1;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await this.requestOnce<T>(path, init);
      } catch (err) {
        if (attempt === attempts - 1 || !isRetryableRequestError(err)) throw err;
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
      }
    }
    throw new BackendError(500, 'request-failed', 'Request failed.');
  }

  private async requestOnce<T>(
    path: string,
    init: RequestInit,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (this.token) headers.set('Authorization', `Bearer ${this.token}`);

    let res: Response;
    try {
      res = await fetch(path, { ...init, headers });
    } catch {
      throw new BackendError(
        0,
        'network-error',
        'Could not reach the campus server. Check your connection and try again.',
      );
    }

    const text = await res.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        const retryable = res.status === 502 || res.status === 503 || res.status === 504;
        throw new BackendError(
          res.status,
          retryable ? 'server-unavailable' : 'invalid-response',
          retryable
            ? `Campus server is restarting (HTTP ${res.status}). Please try again in a moment.`
            : `Campus server returned an invalid response (HTTP ${res.status}).`,
        );
      }
    }

    if (!res.ok) {
      const err = (payload as { error?: { code?: string; message?: string } } | null)?.error;
      throw new BackendError(
        res.status,
        err?.code || 'request-failed',
        err?.message || `Request failed (${res.status})`,
      );
    }
    return payload as T;
  }

  // ----------------------------------------------------------------------- auth

  /** Resolves once the initial session check (and any OAuth callback) is done. */
  init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.bootstrap();
    return this.readyPromise;
  }

  private async bootstrap(): Promise<void> {
    // Complete OAuth / email-link round trips the server redirected us into.
    const params = new URLSearchParams(window.location.search);
    const code = params.get(AUTH_CODE_PARAM);
    const authError = params.get(AUTH_ERROR_PARAM);
    const verifyToken = params.get('verifyToken');
    const resetToken = params.get('resetToken');
    const verified = params.get('verified');
    const passwordReset = params.get('passwordReset');

    if (code) {
      try {
        const result = await this.request<{ token: string; user: LocalUser }>(
          '/api/auth/exchange',
          { method: 'POST', body: JSON.stringify({ code }) },
        ).catch(async () => {
          // Older links used the Google-specific endpoint; both codes are ours.
          return this.request<{ token: string; user: LocalUser }>(
            '/api/auth/google/exchange',
            { method: 'POST', body: JSON.stringify({ code }) },
          );
        });
        this.setSession(result.token, result.user);
      } catch (err) {
        this.lastAuthError = err instanceof Error
          ? `Sign-in failed: ${err.message}`
          : 'Sign-in failed. Please try again.';
      }
    } else if (authError) {
      this.lastAuthError = authError;
    }

    if (verifyToken) {
      try {
        const result = await this.request<{ user: LocalUser }>('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ token: verifyToken }),
        });
        this.lastAuthNotice = result.user.emailVerified
          ? 'Email verified. Your account is ready.'
          : 'Email verified.';
      } catch (err) {
        this.lastAuthError = err instanceof Error ? err.message : 'Email verification failed.';
      }
    }

    if (resetToken) this.pendingResetToken = resetToken;
    if (verified) this.lastAuthNotice = 'Email verified. Your account is ready.';
    if (passwordReset) this.lastAuthNotice = 'Password updated. Sign in with your new password.';

    if (code || authError || verifyToken || resetToken || verified || passwordReset) {
      this.stripAuthParams();
    }

    if (this.token) {
      try {
        const me = await this.request<{ user: LocalUser | null; banned?: boolean; ban?: { reason: string } }>(
          '/api/auth/me',
        );
        this.user = me.user;
        if (me.banned) {
          this.lastAuthError = me.ban?.reason
            ? `This account has been banned: ${me.ban.reason}`
            : 'This account has been banned from campus.';
        }
        if (!me.user) {
          this.token = null;
          writeStoredToken(null);
        }
      } catch {
        // Offline: keep the token and retry on the next request.
      }
    }

    this.authReady = true;
    this.emitAuth();
    this.connectSocket();
  }

  private stripAuthParams(): void {
    const url = new URL(window.location.href);
    for (const key of [
      AUTH_CODE_PARAM,
      AUTH_ERROR_PARAM,
      'verifyToken',
      'resetToken',
      'verified',
      'passwordReset',
    ]) {
      url.searchParams.delete(key);
    }
    window.history.replaceState({}, '', url.toString());
  }

  lastAuthError: string | null = null;
  lastAuthNotice: string | null = null;

  private setSession(token: string, user: LocalUser): void {
    this.token = token;
    this.user = user;
    writeStoredToken(token);
    this.emitAuth();
    this.reconnectSocket();
  }

  private reconnectSocket(): void {
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.close();
      } catch {
        // already closed
      }
    }
    this.connectSocket();
  }

  private emitAuth(): void {
    for (const listener of this.authListeners) listener(this.user);
  }

  onAuthStateChanged(listener: AuthListener): () => void {
    this.authListeners.add(listener);
    if (this.authReady) listener(this.user);
    return () => this.authListeners.delete(listener);
  }

  get currentUser(): LocalUser | null {
    return this.user;
  }

  get isAuthReady(): boolean {
    return this.authReady;
  }

  async signUp(input: {
    email: string;
    password: string;
    username?: string;
    displayName?: string;
  }): Promise<LocalUser> {
    const result = await this.request<{
      token: string;
      user: LocalUser;
      verification?: VerificationResponse;
    }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    this.setSession(result.token, result.user);
    const verification = result.verification;
    if (verification?.devLink) {
      this.lastAuthNotice = `Email delivery is not configured. Verify locally: ${verification.devLink}`;
    } else if (verification?.sent) {
      this.lastAuthNotice = 'Account created. Check your inbox to verify your email address.';
    } else {
      this.lastAuthNotice = 'Account created. Email verification is not configured on this server.';
    }
    return result.user;
  }

  async signIn(identifier: string, password: string): Promise<LocalUser> {
    const result = await this.request<{ token: string; user: LocalUser }>('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    this.setSession(result.token, result.user);
    return result.user;
  }

  async signOut(): Promise<void> {
    try {
      await this.request('/api/auth/signout', { method: 'POST' });
    } catch {
      // Signing out locally is what matters.
    }
    this.token = null;
    this.user = null;
    writeStoredToken(null);
    this.emitAuth();
    this.reconnectSocket();
  }

  async requestPasswordReset(email: string): Promise<PasswordResetResponse> {
    return this.request<PasswordResetResponse>('/api/auth/reset', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async confirmPasswordReset(token: string, password: string): Promise<LocalUser> {
    const result = await this.request<{ user: LocalUser }>('/api/auth/reset/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    });
    this.pendingResetToken = null;
    this.lastAuthNotice = 'Password updated. Sign in with your new password.';
    // The server invalidates every session on reset, including this one.
    this.token = null;
    this.user = null;
    writeStoredToken(null);
    this.emitAuth();
    return result.user;
  }

  async resendVerification(): Promise<VerificationResponse> {
    const result = await this.request<VerificationResponse>('/api/auth/resend-verification', {
      method: 'POST',
    });
    if (result.devLink) {
      this.lastAuthNotice = `Email delivery is not configured. Verify locally: ${result.devLink}`;
    } else {
      this.lastAuthNotice = 'Verification email sent. Check your inbox and spam folder.';
    }
    return result;
  }

  async verifyEmail(token: string): Promise<LocalUser> {
    const result = await this.request<{ user: LocalUser }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    this.lastAuthNotice = 'Email verified. Your account is ready.';
    return result.user;
  }

  clearPendingResetToken(): void {
    this.pendingResetToken = null;
  }

  async refreshUser(): Promise<LocalUser | null> {
    if (!this.token) return null;
    const me = await this.request<{ user: LocalUser | null }>('/api/auth/me');
    this.user = me.user;
    if (!me.user) {
      this.token = null;
      writeStoredToken(null);
    }
    this.emitAuth();
    return this.user;
  }

  async getProviders(): Promise<{ password: boolean; google: boolean; apple: boolean; emailDelivery: boolean }> {
    return this.request('/api/auth/providers');
  }

  /** Full-page redirect to Google. Returns false when the server has no OAuth configured. */
  async startGoogleSignIn(): Promise<boolean> {
    const providers = await this.request<{ google: boolean }>('/api/auth/providers');
    if (!providers.google) return false;
    window.location.href = '/api/auth/google/start';
    return true;
  }

  /** Full-page redirect to Apple. Returns false when the server has no Apple OAuth configured. */
  async startAppleSignIn(): Promise<boolean> {
    const providers = await this.request<{ apple: boolean }>('/api/auth/providers');
    if (!providers.apple) return false;
    window.location.href = '/api/auth/apple/start';
    return true;
  }

  async setUserAdmin(uid: string, isAdmin: boolean): Promise<void> {
    await this.request(`/api/admin/users/${encodeURIComponent(uid)}/role`, {
      method: 'POST',
      body: JSON.stringify({ isAdmin }),
    });
  }

  async banUser(uid: string, reason: string): Promise<void> {
    await this.request(`/api/admin/users/${encodeURIComponent(uid)}/ban`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async unbanUser(uid: string): Promise<void> {
    await this.request(`/api/admin/users/${encodeURIComponent(uid)}/unban`, { method: 'POST' });
  }

  async movePlayer(playerId: string, x: number, z: number): Promise<void> {
    await this.request('/api/admin/move-player', {
      method: 'POST',
      body: JSON.stringify({ playerId, x, z }),
    });
  }

  async kickPlayer(playerId: string, reason: string): Promise<void> {
    await this.request('/api/admin/kick', {
      method: 'POST',
      body: JSON.stringify({ playerId, reason }),
    });
  }

  async runBackup(): Promise<{ ok: boolean; file: string | null }> {
    return this.request('/api/admin/backup', { method: 'POST' });
  }

  // ------------------------------------------------------------------ documents

  async getDoc<T = Record<string, unknown>>(
    collection: string,
    id: string,
  ): Promise<LocalDoc<T> | null> {
    try {
      const res = await this.request<{ doc: LocalDoc<T> }>(
        `/api/docs/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
      );
      return res.doc;
    } catch (err) {
      if (err instanceof BackendError && err.status === 404) return null;
      throw err;
    }
  }

  async setDoc(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
    await this.request(`/api/docs/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ data }),
    });
  }

  async updateDoc(collection: string, id: string, patch: Record<string, unknown>): Promise<void> {
    await this.request(`/api/docs/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  async deleteDoc(collection: string, id: string): Promise<void> {
    await this.request(`/api/docs/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async queryDocs<T = Record<string, unknown>>(query: DocQuery): Promise<LocalDoc<T>[]> {
    const params = new URLSearchParams();
    if (query.filters?.length) {
      params.set(
        'filter',
        query.filters.map((f) => `${f.field}:${f.op}:${String(f.value)}`).join(','),
      );
    }
    if (query.limit) params.set('limit', String(query.limit));
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request<{ docs: LocalDoc<T>[] }>(
      `/api/docs/${encodeURIComponent(query.collection)}${suffix}`,
    );
    return res.docs;
  }

  // ------------------------------------------------------------------- realtime

  /**
   * Subscribes to a query. The callback fires immediately with current data and
   * again whenever a matching document changes, mirroring onSnapshot.
   */
  subscribe(query: DocQuery, listener: DocListener): () => void {
    const sub: Subscription = {
      query,
      listener,
      lastSerialized: '',
      refreshing: false,
      dirty: false,
    };
    this.subscriptions.add(sub);
    const socket = this.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'subscribe', collections: [query.collection] }));
    }
    void this.refreshSubscription(sub);
    return () => {
      this.subscriptions.delete(sub);
    };
  }

  private async refreshSubscription(sub: Subscription): Promise<void> {
    if (sub.refreshing) {
      sub.dirty = true;
      return;
    }
    sub.refreshing = true;
    try {
      const docs = await this.queryDocs(sub.query);
      const serialized = JSON.stringify(docs);
      if (serialized === sub.lastSerialized) return;
      sub.lastSerialized = serialized;
      if (this.subscriptions.has(sub)) sub.listener(docs);
    } catch {
      // Transient failures are retried on the next change notification or reconnect.
    } finally {
      sub.refreshing = false;
      if (sub.dirty) {
        sub.dirty = false;
        if (this.subscriptions.has(sub)) void this.refreshSubscription(sub);
      }
    }
  }

  private connectSocket(): void {
    if (typeof window === 'undefined') return;
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const query = this.token ? `?token=${encodeURIComponent(this.token)}` : '';
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${proto}//${window.location.host}/ws${query}`);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      const collections = Array.from(
        new Set(Array.from(this.subscriptions).map((s) => s.query.collection)),
      );
      if (collections.length > 0) {
        socket.send(JSON.stringify({ type: 'subscribe', collections }));
      }
      // The socket does not replay changes missed while it was offline.
      for (const sub of this.subscriptions) void this.refreshSubscription(sub);
      // A reconnecting banned session is still holding a token locally.
      if (this.token) void this.refreshUser().catch(() => {});
    };

    socket.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === 'session:banned') {
        this.lastAuthError = `This account has been banned: ${String(msg.reason ?? 'Campus rules violation')}`;
        this.token = null;
        this.user = null;
        writeStoredToken(null);
        this.emitAuth();
        for (const listener of this.playerListeners) {
          listener({ type: 'player:banned', reason: msg.reason });
        }
        return;
      }
      if (msg.type === 'doc:change') {
        const collection = String(msg.collection ?? '');
        for (const sub of this.subscriptions) {
          if (sub.query.collection === collection) void this.refreshSubscription(sub);
        }
        return;
      }
      if (typeof msg.type === 'string' && msg.type.startsWith('player:')) {
        for (const listener of this.playerListeners) listener(msg);
        return;
      }
      if (msg.type === 'snapshot') {
        // Legacy relay packet name; normalize it for the current hook.
        const normalized = { ...msg, type: 'player:snapshot' };
        for (const listener of this.playerListeners) listener(normalized);
      }
    };

    socket.onclose = () => {
      if (this.socket === socket) this.socket = null;
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      // onclose handles the retry.
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = 0;
      this.connectSocket();
    }, 3000);
  }

  /** Raw socket access for the high-frequency player movement relay. */
  get rawSocket(): WebSocket | null {
    return this.socket;
  }

  onPlayerEvent(listener: PlayerSocketListener): () => void {
    this.playerListeners.add(listener);
    return () => {
      this.playerListeners.delete(listener);
    };
  }

  sendPlayerMessage(message: Record<string, unknown>): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  requestPlayerSnapshot(): void {
    this.sendPlayerMessage({ type: 'player:snapshot:request' });
  }
}

export const backend = new LocalBackend();

/** Admin email used by the UI to show admin affordances. */
export const ADMIN_EMAIL = 'givilamer2@gmail.com';

export function isRootAdminEmail(email: string | null | undefined, verified = false): boolean {
  return Boolean(email && email.toLowerCase() === ADMIN_EMAIL && verified);
}
