/**
 * Authoritative realtime player relay.
 *
 * The browser sends its desired pose at ~20 Hz. The server validates movement
 * against a maximum speed, stores the last accepted state, and publishes
 * area-of-interest snapshots at 10 Hz. That removes the O(n^2) per-message
 * fan-out of the old in-memory relay while keeping avatar interpolation smooth.
 */

import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import type { AuthService } from './auth';
import type { CampusDatabase } from './db';

export interface LivePlayerPacket {
  playerId: string;
  sessionId?: string;
  name?: string;
  gender?: string;
  age?: number;
  birthday?: string;
  orientation?: string;
  role?: string;
  roleNo?: string;
  lifeGoalEn?: string;
  lifeGoalNo?: string;
  mbti?: string;
  ownerUid?: string;
  isHumanControlled: boolean;
  x: number;
  z: number;
  facing: number;
  jumpY?: number;
  carSpeed?: number;
  activity: string;
  activityTargetId?: string | null;
  insideFloor?: number;
  arrivalProgress?: number;
  chatMessage?: string | null;
  chatSentAtMs?: number;
  outfitId?: string;
  appearance?: Record<string, unknown>;
  personality?: Record<string, unknown>;
  needs?: Record<string, number>;
  updatedMs: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_\-]{1,80}$/;
const MAX_SPEED_UNITS_PER_SECOND = 22;
const MOVEMENT_TOLERANCE = 4;
const TICK_MS = 100;
const INTEREST_RADIUS = 115;
const CELL_SIZE = 32;
const SEARCH_CELLS = Math.ceil(INTEREST_RADIUS / CELL_SIZE);
const MAX_MESSAGES_PER_SECOND = 45;
const KICK_TTL_MS = 10 * 60 * 1000;

export const clampCoord = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-135, Math.min(135, v)) : fallback;
const clampAngle = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-7, Math.min(7, v)) : fallback;
const clampFloor = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-2, Math.min(4, Math.round(v))) : fallback;

function cleanText(value: unknown, maxLength: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLength) || fallback;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function cellId(x: number, z: number): string {
  return `${Math.floor(x / CELL_SIZE)}:${Math.floor(z / CELL_SIZE)}`;
}

/** Only the fields needed for smooth remote rendering are sent every tick. */
function wirePacket(packet: LivePlayerPacket): Record<string, unknown> {
  return {
    playerId: packet.playerId,
    name: packet.name,
    isHumanControlled: packet.isHumanControlled,
    x: Math.round(packet.x * 100) / 100,
    z: Math.round(packet.z * 100) / 100,
    facing: Math.round(packet.facing * 100) / 100,
    jumpY: Math.round((packet.jumpY ?? 0) * 100) / 100,
    carSpeed: Math.round((packet.carSpeed ?? 0) * 100) / 100,
    activity: packet.activity,
    activityTargetId: packet.activityTargetId ?? null,
    insideFloor: packet.insideFloor ?? 0,
    arrivalProgress: packet.arrivalProgress ?? 1,
    chatMessage: packet.chatMessage ?? null,
    chatSentAtMs: packet.chatSentAtMs ?? 0,
    outfitId: packet.outfitId,
    updatedMs: packet.updatedMs,
  };
}

/** Returns true when a proposed position is reachable since the last packet. */
export function isMovementAllowed(
  previous: Pick<LivePlayerPacket, 'x' | 'z' | 'updatedMs'> | undefined,
  next: { x: number; z: number },
  nowMs = Date.now(),
): boolean {
  if (!previous) return true;
  const elapsedMs = Math.max(1, nowMs - previous.updatedMs);
  const maxDistance =
    MAX_SPEED_UNITS_PER_SECOND * (elapsedMs / 1000) + MOVEMENT_TOLERANCE;
  const dx = next.x - previous.x;
  const dz = next.z - previous.z;
  return dx * dx + dz * dz <= maxDistance * maxDistance;
}

interface SocketState {
  playerId: string | null;
  ownerUid: string;
  isAdmin: boolean;
  windowStartMs: number;
  windowCount: number;
  lastKickCheckMs: number;
  lastBanCheckMs: number;
  token: string | null;
}

interface RelayOptions {
  tickMs?: number;
  interestRadius?: number;
}

export class PlayerRelay {
  private players = new Map<string, LivePlayerPacket>();
  private sockets = new Map<WebSocket, SocketState>();
  private playerSockets = new Map<string, WebSocket>();
  private tickTimer: NodeJS.Timeout | null = null;
  private lastTickVersion = -1;
  private version = 0;
  private lastPurgeMs = 0;
  private readonly interestRadius: number;

  constructor(
    private wss: WebSocketServer,
    private db: CampusDatabase,
    private auth: AuthService,
    private options: RelayOptions = {},
  ) {
    this.interestRadius = options.interestRadius ?? INTEREST_RADIUS;
  }

  start(): void {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => this.tick(), this.options.tickMs ?? TICK_MS);
    this.tickTimer.unref();
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  get playerCount(): number {
    return this.players.size;
  }

  attach(): void {
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
  }

  private authenticate(req: IncomingMessage) {
    let token: string | null = null;
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      token = url.searchParams.get('token');
    } catch {
      token = null;
    }
    const user = this.auth.authenticate(token);
    if (token && !user) {
      const ban = this.auth.getBanForToken(token);
      if (ban) return { user: null, banned: true, reason: ban.reason };
    }
    return { user, banned: false, reason: '' };
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const identity = this.authenticate(req);
    if (identity.banned) {
      ws.close(4403, 'banned');
      return;
    }
    let token: string | null = null;
    try {
      token = new URL(req.url || '/ws', 'http://localhost').searchParams.get('token');
    } catch {
      token = null;
    }
    const ownerUid = identity.user?.uid ?? 'guest';
    const state: SocketState = {
      playerId: null,
      ownerUid,
      isAdmin: Boolean(identity.user?.isAdmin),
      windowStartMs: Date.now(),
      windowCount: 0,
      lastKickCheckMs: 0,
      lastBanCheckMs: 0,
      token,
    };
    this.sockets.set(ws, state);

    ws.send(
      JSON.stringify({
        type: 'player:snapshot',
        players: Array.from(this.players.values()).map(wirePacket),
        serverTimeMs: Date.now(),
      }),
    );

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      if (!this.acceptMessage(ws, state)) return;

      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        return;
      }

      if (msg.type === 'player:snapshot:request') {
        const self = state.playerId ? this.players.get(state.playerId) : undefined;
        const players = self
          ? this.nearbyFromGrid(this.buildGrid(), self, state.playerId as string)
          : Array.from(this.players.values()).map(wirePacket);
        ws.send(JSON.stringify({ type: 'player:snapshot', players, serverTimeMs: Date.now() }));
        return;
      }

      if (msg.type === 'player:upsert') this.upsert(ws, state, msg.player);
      else if (msg.type === 'player:move') this.move(ws, state, msg);
      else if (msg.type === 'player:leave') this.leave(ws, state);
      else if (msg.type === 'player:removed') this.remove(ws, state, msg.playerId);
    });

    ws.on('close', () => {
      this.sockets.delete(ws);
      const playerId = state.playerId;
      if (!playerId) return;
      const owned = this.playerSockets.get(playerId) === ws;
      if (!owned) return;
      this.playerSockets.delete(playerId);
      // A disconnected player is gone, not an NPC to take over.
      if (this.players.delete(playerId)) this.version += 1;
      this.markPlayerOffline(playerId);
      this.broadcast({ type: 'player:leave', playerId });
    });
  }

  private acceptMessage(ws: WebSocket, state: SocketState): boolean {
    const now = Date.now();
    if (now - state.windowStartMs >= 1000) {
      state.windowStartMs = now;
      state.windowCount = 0;
    }
    state.windowCount += 1;
    if (state.windowCount > MAX_MESSAGES_PER_SECOND) {
      // Silently drop excess packets instead of disconnecting a lagging client.
      if (state.windowCount === MAX_MESSAGES_PER_SECOND + 1) {
        ws.send(JSON.stringify({ type: 'player:warning', code: 'rate-limited' }));
      }
      return false;
    }
    return true;
  }

  private bind(ws: WebSocket, state: SocketState, playerId: string): boolean {
    if (!VALID_ID_RE.test(playerId)) return false;
    if (state.playerId && state.playerId !== playerId) return false;
    const packet = this.players.get(playerId);
    if (
      packet &&
      packet.ownerUid &&
      packet.ownerUid !== 'guest' &&
      packet.ownerUid !== state.ownerUid &&
      !state.isAdmin
    ) {
      ws.send(JSON.stringify({ type: 'player:warning', code: 'owner-mismatch' }));
      return false;
    }
    const existing = this.playerSockets.get(playerId);
    if (existing && existing !== ws) {
      // Last writer wins for reconnects of the same account.
      this.playerSockets.delete(playerId);
    }
    state.playerId = playerId;
    this.playerSockets.set(playerId, ws);
    return true;
  }

  private upsert(ws: WebSocket, state: SocketState, raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const p = raw as Record<string, unknown>;
    const playerId = typeof p.playerId === 'string' ? p.playerId : '';
    if (!this.bind(ws, state, playerId)) return;
    if (this.maybeKicked(ws, state, playerId)) return;

    const claimedOwner = typeof p.ownerUid === 'string' ? p.ownerUid : '';
    if (state.ownerUid !== 'guest' && claimedOwner && claimedOwner !== state.ownerUid) {
      ws.send(JSON.stringify({ type: 'player:warning', code: 'owner-mismatch' }));
      return;
    }

    const packet: LivePlayerPacket = {
      playerId,
      sessionId: typeof p.activeSessionId === 'string' ? p.activeSessionId.slice(0, 64) : undefined,
      name: cleanText(p.name, 48, 'Campus Player'),
      gender: typeof p.gender === 'string' ? p.gender.slice(0, 20) : 'Non-binary',
      age: typeof p.age === 'number' ? Math.max(18, Math.min(99, Math.round(p.age))) : 22,
      birthday: typeof p.birthday === 'string' ? p.birthday.slice(0, 32) : 'May 17, 2004',
      orientation: typeof p.orientation === 'string' ? p.orientation.slice(0, 24) : 'Straight',
      role: typeof p.role === 'string' ? p.role.slice(0, 60) : 'Campus Student',
      roleNo: typeof p.roleNo === 'string' ? p.roleNo.slice(0, 60) : 'NTNU-student',
      lifeGoalEn: typeof p.lifeGoalEn === 'string' ? p.lifeGoalEn.slice(0, 120) : 'Explore NTNU Ålesund',
      lifeGoalNo: typeof p.lifeGoalNo === 'string' ? p.lifeGoalNo.slice(0, 120) : 'Utforske NTNU Ålesund',
      mbti: typeof p.mbti === 'string' ? p.mbti.slice(0, 4) : undefined,
      ownerUid: state.ownerUid === 'guest' ? 'guest' : state.ownerUid,
      isHumanControlled: Boolean(p.isHumanControlled),
      x: clampCoord(p.x, 4),
      z: clampCoord(p.z, 34),
      facing: clampAngle(p.facing, 0),
      jumpY: typeof p.jumpY === 'number' && Number.isFinite(p.jumpY) ? Math.max(0, Math.min(5, p.jumpY)) : 0,
      carSpeed: typeof p.carSpeed === 'number' && Number.isFinite(p.carSpeed) ? Math.max(-20, Math.min(30, p.carSpeed)) : 0,
      activity: typeof p.activity === 'string' ? p.activity.slice(0, 32) : 'walking',
      activityTargetId: typeof p.activityTargetId === 'string' ? p.activityTargetId.slice(0, 80) : null,
      insideFloor: clampFloor(p.insideFloor, 0),
      arrivalProgress: typeof p.arrivalProgress === 'number' ? Math.max(0, Math.min(1, p.arrivalProgress)) : 1,
      chatMessage: typeof p.chatMessage === 'string' ? p.chatMessage.slice(0, 160) : null,
      chatSentAtMs: typeof p.chatSentAtMs === 'number' ? Math.max(0, p.chatSentAtMs) : 0,
      outfitId: typeof p.outfitId === 'string' ? p.outfitId.slice(0, 48) : undefined,
      appearance: p.appearance && typeof p.appearance === 'object' ? (p.appearance as Record<string, unknown>) : undefined,
      personality: p.personality && typeof p.personality === 'object' ? (p.personality as Record<string, unknown>) : undefined,
      needs: p.needs && typeof p.needs === 'object' ? (p.needs as Record<string, number>) : undefined,
      updatedMs: Date.now(),
    };
    this.players.set(playerId, packet);
    this.version += 1;
  }

  private move(ws: WebSocket, state: SocketState, msg: Record<string, unknown>): void {
    const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
    if (!this.bind(ws, state, playerId)) return;
    if (this.maybeKicked(ws, state, playerId)) return;

    const existing = this.players.get(playerId);
    const proposedX = clampCoord(msg.x, existing?.x ?? 4);
    const proposedZ = clampCoord(msg.z, existing?.z ?? 34);
    const transition =
      !existing ||
      (typeof msg.activity === 'string' && msg.activity !== existing.activity) ||
      (typeof msg.insideFloor === 'number' &&
        clampFloor(msg.insideFloor, 0) !== (existing.insideFloor ?? 0));
    const transitionDistanceSq = existing
      ? (proposedX - existing.x) ** 2 + (proposedZ - existing.z) ** 2
      : 0;
    const invalidMove =
      Boolean(existing) &&
      (transition
        ? transitionDistanceSq > 40 * 40
        : !isMovementAllowed(existing, { x: proposedX, z: proposedZ }));
    if (invalidMove) {
      if (existing) {
        ws.send(
          JSON.stringify({ type: 'player:correction', player: wirePacket(existing) }),
        );
      }
      return;
    }

    const now = Date.now();
    const packet: LivePlayerPacket = {
      ...(existing || {
        playerId,
        name: 'Campus Player',
        isHumanControlled: true,
        x: 4,
        z: 34,
        facing: 0,
        activity: 'walking',
        ownerUid: state.ownerUid,
        updatedMs: now,
      }),
      x: proposedX,
      z: proposedZ,
      facing: clampAngle(msg.facing, existing?.facing ?? 0),
      jumpY: typeof msg.jumpY === 'number' && Number.isFinite(msg.jumpY) ? Math.max(0, Math.min(5, msg.jumpY)) : 0,
      carSpeed:
        typeof msg.carSpeed === 'number' && Number.isFinite(msg.carSpeed)
          ? Math.max(-20, Math.min(30, msg.carSpeed))
          : 0,
      activity:
        typeof msg.activity === 'string' ? msg.activity.slice(0, 32) : (existing?.activity || 'walking'),
      activityTargetId:
        typeof msg.activityTargetId === 'string'
          ? msg.activityTargetId.slice(0, 80)
          : msg.activityTargetId === null
            ? null
            : (existing?.activityTargetId ?? null),
      insideFloor:
        typeof msg.insideFloor === 'number'
          ? clampFloor(msg.insideFloor, 0)
          : (existing?.insideFloor ?? 0),
      arrivalProgress:
        typeof msg.arrivalProgress === 'number'
          ? Math.max(0, Math.min(1, msg.arrivalProgress))
          : (existing?.arrivalProgress ?? 1),
      isHumanControlled:
        typeof msg.isHumanControlled === 'boolean'
          ? msg.isHumanControlled
          : (existing?.isHumanControlled ?? true),
      ownerUid: existing?.ownerUid || state.ownerUid,
      updatedMs: now,
    };
    this.players.set(playerId, packet);
    this.version += 1;
  }

  private leave(ws: WebSocket, state: SocketState): void {
    const playerId = state.playerId;
    if (!playerId) return;
    state.playerId = null;
    if (this.playerSockets.get(playerId) !== ws) return;
    // Logging off removes the live avatar; do not leave a remote NPC behind.
    this.playerSockets.delete(playerId);
    if (this.players.delete(playerId)) this.version += 1;
    this.markPlayerOffline(playerId);
    this.broadcast({ type: 'player:leave', playerId });
  }

  private markPlayerOffline(playerId: string): void {
    try {
      const doc = this.db.getDoc('campus_players', playerId);
      if (!doc) return;
      this.db.setDoc('campus_players', playerId, {
        ...doc.data,
        isHumanControlled: false,
        activity: 'walking',
        updatedMs: Date.now(),
      });
    } catch {
      // Relay cleanup must never fail because the document is unavailable.
    }
  }

  private remove(ws: WebSocket, state: SocketState, rawId: unknown): void {
    const playerId = typeof rawId === 'string' ? rawId : '';
    if (!VALID_ID_RE.test(playerId)) return;
    if (state.playerId !== playerId && !state.isAdmin) return;
    this.players.delete(playerId);
    this.playerSockets.delete(playerId);
    this.version += 1;
    this.broadcast({ type: 'player:removed', playerId });
  }

  private maybeKicked(ws: WebSocket, state: SocketState, playerId: string): boolean {
    const now = Date.now();
    if (now - state.lastKickCheckMs < 2000) return false;
    state.lastKickCheckMs = now;
    return this.isKicked(ws, state, playerId);
  }

  private isKicked(ws: WebSocket, state: SocketState, playerId: string): boolean {
    const kick = this.db.getActiveKick(playerId, state.ownerUid === 'guest' ? undefined : state.ownerUid);
    if (!kick) return false;
    ws.send(JSON.stringify({ type: 'player:kicked', reason: kick.reason }));
    ws.close(4403, 'kicked');
    return true;
  }

  private tick(): void {
    const now = Date.now();
    if (now - this.lastPurgeMs >= 10_000) {
      this.lastPurgeMs = now;
      try {
        this.db.purgeExpiredKicks();
      } catch {
        // Database contention should never stop the relay.
      }
      let pruned = 0;
      for (const [playerId, player] of this.players) {
        if (!this.playerSockets.has(playerId) && now - player.updatedMs > 5 * 60_000) {
          this.players.delete(playerId);
          pruned += 1;
        }
      }
      if (pruned > 0) this.version += 1;
    }

    // An idle player never sends another move, so poll the kick table
    // occasionally instead of querying it on every 10 Hz tick.
    for (const [ws, state] of this.sockets) {
      if (!state.playerId) continue;
      if (now - state.lastBanCheckMs >= 2000) {
        state.lastBanCheckMs = now;
        const ban = state.token ? this.auth.getBanForToken(state.token) : null;
        if (ban) {
          ws.send(JSON.stringify({ type: 'player:banned', reason: ban.reason }));
          ws.close(4403, 'banned');
          this.sockets.delete(ws);
          continue;
        }
      }
      if (now - state.lastKickCheckMs >= 2000) {
        state.lastKickCheckMs = now;
        if (this.isKicked(ws, state, state.playerId)) {
          this.sockets.delete(ws);
        }
      }
    }

    if (this.version === this.lastTickVersion) return;
    this.lastTickVersion = this.version;

    const grid = this.buildGrid();

    for (const ws of this.sockets.keys()) {
      if (ws.readyState !== 1) continue;
      const state = this.sockets.get(ws);
      if (!state) continue;
      if (!state.playerId) {
        // Creator Mode / spectators have no avatar; send the full live roster.
        ws.send(
          JSON.stringify({
            type: 'player:snapshot',
            players: Array.from(this.players.values()).map(wirePacket),
            serverTimeMs: Date.now(),
          }),
        );
        continue;
      }
      const self = this.players.get(state.playerId);
      if (!self) continue;
      const nearby = this.nearbyFromGrid(grid, self, state.playerId);
      ws.send(JSON.stringify({ type: 'player:snapshot', players: nearby, serverTimeMs: Date.now() }));
    }
  }

  private buildGrid(): Map<string, LivePlayerPacket[]> {
    const grid = new Map<string, LivePlayerPacket[]>();
    for (const player of this.players.values()) {
      if (!player.isHumanControlled && Date.now() - player.updatedMs > 60_000) continue;
      const id = cellId(player.x, player.z);
      const bucket = grid.get(id);
      if (bucket) bucket.push(player);
      else grid.set(id, [player]);
    }
    return grid;
  }

  private nearbyFromGrid(
    grid: Map<string, LivePlayerPacket[]>,
    self: LivePlayerPacket,
    selfId: string,
  ): Record<string, unknown>[] {
    const centerX = Math.floor(self.x / CELL_SIZE);
    const centerZ = Math.floor(self.z / CELL_SIZE);
    const radiusSquared = this.interestRadius * this.interestRadius;
    const result: Record<string, unknown>[] = [];
    for (let dx = -SEARCH_CELLS; dx <= SEARCH_CELLS; dx += 1) {
      for (let dz = -SEARCH_CELLS; dz <= SEARCH_CELLS; dz += 1) {
        const bucket = grid.get(`${centerX + dx}:${centerZ + dz}`);
        if (!bucket) continue;
        for (const player of bucket) {
          if (player.playerId === selfId) continue;
          const ddx = player.x - self.x;
          const ddz = player.z - self.z;
          if (ddx * ddx + ddz * ddz <= radiusSquared) result.push(wirePacket(player));
        }
      }
    }
    return result;
  }

  private broadcast(payload: unknown): void {
    const raw = JSON.stringify(payload);
    for (const ws of this.sockets.keys()) {
      if (ws.readyState === 1) {
        try {
          ws.send(raw);
        } catch {
          // close handler cleans up
        }
      }
    }
  }

  /** Moves a player immediately and corrects their client; used by admin tools. */
  teleport(playerId: string, x: number, z: number): void {
    if (!VALID_ID_RE.test(playerId)) return;
    const existing = this.players.get(playerId);
    const packet: LivePlayerPacket = {
      ...(existing || {
        playerId,
        name: 'Campus Player',
        isHumanControlled: true,
        facing: 0,
        activity: 'walking',
        ownerUid: 'guest',
      }),
      x: clampCoord(x, 0),
      z: clampCoord(z, 0),
      activity: 'walking',
      updatedMs: Date.now(),
    };
    this.players.set(playerId, packet);
    this.version += 1;
    const socket = this.playerSockets.get(playerId);
    if (socket && socket.readyState === 1) {
      socket.send(JSON.stringify({ type: 'player:correction', player: wirePacket(packet) }));
    }
  }

  /** Test hook: the last accepted packet for a player. */
  getPlayer(playerId: string): LivePlayerPacket | undefined {
    return this.players.get(playerId);
  }

  /** Test hook: simulate a raw relay packet without a real socket. */
  applyTestMove(playerId: string, x: number, z: number, nowMs = Date.now()): boolean {
    const existing = this.players.get(playerId);
    if (!isMovementAllowed(existing, { x, z }, nowMs)) return false;
    this.players.set(playerId, {
      ...(existing || {
        playerId,
        isHumanControlled: true,
        activity: 'walking',
        facing: 0,
        updatedMs: nowMs,
      }),
      x,
      z,
      updatedMs: nowMs,
    });
    this.version += 1;
    return true;
  }
}
