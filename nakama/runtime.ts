interface CampusPlayer {
  playerId: string;
  ownerUid: string;
  name: string;
  isHumanControlled: true;
  x: number;
  z: number;
  facing: number;
  jumpY: number;
  carSpeed: number;
  activity: string;
  activityTargetId: string | null;
  insideFloor: number;
  arrivalProgress: number;
  chatMessage: string | null;
  chatSentAtMs: number;
  updatedMs: number;
  lastTick: number;
}

interface CampusMatchState {
  players: { [userId: string]: CampusPlayer };
  presences: { [userId: string]: nkruntime.Presence };
  cells: { [cellId: string]: string[] };
}

const CAMPUS_WORLD_LABEL = "campus-main";
const CAMPUS_MATCH_NAME = "campus_world";
const WORLD_STORAGE_COLLECTION = "server";
const WORLD_STORAGE_KEY = "campus_main_match";
const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";
const MAX_MATCH_PLAYERS = 500;
const TICK_RATE = 10;
const CELL_SIZE = 32;
const INTEREST_RADIUS = 44;
const SEARCH_CELLS = Math.ceil(INTEREST_RADIUS / CELL_SIZE);
const MAX_SPEED_UNITS_PER_SECOND = 32;
const MOVEMENT_TOLERANCE = 2.5;

const OP_PLAYER_STATE = 1;
const OP_PLAYER_SNAPSHOT = 2;
const OP_PLAYER_REMOVED = 3;
const OP_PLAYER_CORRECTION = 4;

const ALLOWED_ACTIVITIES = [
  "arriving_car",
  "walking",
  "driving_car",
  "riding_bus",
  "riding_bike",
  "sitting",
  "using_vending",
  "drinking_coffee",
  "playing_ping_pong",
  "eating_dumpling",
  "inside_building",
  "npc_takeover",
];

function isRecord(value: unknown): value is { [key: string]: unknown } {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function cleanText(value: unknown, maxLength: number, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLength);
  return cleaned || fallback;
}

function cellId(x: number, z: number): string {
  return Math.floor(x / CELL_SIZE) + ":" + Math.floor(z / CELL_SIZE);
}

function addToCell(state: CampusMatchState, id: string, userId: string): void {
  const occupants = state.cells[id] || (state.cells[id] = []);
  if (occupants.indexOf(userId) === -1) occupants.push(userId);
}

function removeFromCell(state: CampusMatchState, id: string, userId: string): void {
  const occupants = state.cells[id];
  if (!occupants) return;
  const index = occupants.indexOf(userId);
  if (index !== -1) occupants.splice(index, 1);
  if (occupants.length === 0) delete state.cells[id];
}

function nearbyUserIds(
  state: CampusMatchState,
  x: number,
  z: number,
  excludedUserId: string,
): string[] {
  const centerX = Math.floor(x / CELL_SIZE);
  const centerZ = Math.floor(z / CELL_SIZE);
  const radiusSquared = INTEREST_RADIUS * INTEREST_RADIUS;
  const result: string[] = [];

  for (let dx = -SEARCH_CELLS; dx <= SEARCH_CELLS; dx += 1) {
    for (let dz = -SEARCH_CELLS; dz <= SEARCH_CELLS; dz += 1) {
      const occupants = state.cells[(centerX + dx) + ":" + (centerZ + dz)];
      if (!occupants) continue;

      for (let i = 0; i < occupants.length; i += 1) {
        const userId = occupants[i];
        if (userId === excludedUserId) continue;
        const player = state.players[userId];
        if (!player) continue;
        const distanceX = player.x - x;
        const distanceZ = player.z - z;
        if (distanceX * distanceX + distanceZ * distanceZ <= radiusSquared) {
          result.push(userId);
        }
      }
    }
  }

  return result;
}

function presencesFor(
  state: CampusMatchState,
  userIds: string[],
): nkruntime.Presence[] {
  const result: nkruntime.Presence[] = [];
  for (let i = 0; i < userIds.length; i += 1) {
    const presence = state.presences[userIds[i]];
    if (presence) result.push(presence);
  }
  return result;
}

function playersFor(
  state: CampusMatchState,
  userIds: string[],
): CampusPlayer[] {
  const result: CampusPlayer[] = [];
  for (let i = 0; i < userIds.length; i += 1) {
    const player = state.players[userIds[i]];
    if (player) result.push(player);
  }
  return result;
}

function includes(values: string[], value: string): boolean {
  return values.indexOf(value) !== -1;
}

function matchInit(
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  _params: { [key: string]: unknown },
): { state: CampusMatchState; tickRate: number; label: string } {
  return {
    state: { players: {}, presences: {}, cells: {} },
    tickRate: TICK_RATE,
    label: CAMPUS_WORLD_LABEL,
  };
}

function matchJoinAttempt(
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  _dispatcher: nkruntime.MatchDispatcher,
  _tick: number,
  state: CampusMatchState,
  presence: nkruntime.Presence,
  _metadata: { [key: string]: unknown },
): { state: CampusMatchState; accept: boolean; rejectMessage?: string } {
  const existing = state.presences[presence.userId];
  if (existing && existing.sessionId !== presence.sessionId) {
    return {
      state,
      accept: false,
      rejectMessage: "This account is already active in the campus world.",
    };
  }

  if (!existing && Object.keys(state.presences).length >= MAX_MATCH_PLAYERS) {
    return {
      state,
      accept: false,
      rejectMessage: "The campus world is full. Please retry shortly.",
    };
  }

  return { state, accept: true };
}

function matchJoin(
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  _dispatcher: nkruntime.MatchDispatcher,
  _tick: number,
  state: CampusMatchState,
  presences: nkruntime.Presence[],
): { state: CampusMatchState } {
  for (let i = 0; i < presences.length; i += 1) {
    state.presences[presences[i].userId] = presences[i];
  }
  return { state };
}

function matchLeave(
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  dispatcher: nkruntime.MatchDispatcher,
  _tick: number,
  state: CampusMatchState,
  presences: nkruntime.Presence[],
): { state: CampusMatchState } {
  for (let i = 0; i < presences.length; i += 1) {
    const presence = presences[i];
    const player = state.players[presence.userId];
    if (player) {
      const nearby = nearbyUserIds(state, player.x, player.z, presence.userId);
      const recipients = presencesFor(state, nearby);
      if (recipients.length > 0) {
        dispatcher.broadcastMessage(
          OP_PLAYER_REMOVED,
          JSON.stringify({ playerId: presence.userId }),
          recipients,
          null,
          false,
        );
      }
      removeFromCell(state, cellId(player.x, player.z), presence.userId);
      delete state.players[presence.userId];
    }
    delete state.presences[presence.userId];
  }
  return { state };
}

function parsePlayerState(data: string): { [key: string]: unknown } | null {
  try {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? parsed : null;
  } catch (_error) {
    return null;
  }
}

function matchLoop(
  _ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  dispatcher: nkruntime.MatchDispatcher,
  tick: number,
  state: CampusMatchState,
  messages: nkruntime.MatchMessage[],
): { state: CampusMatchState } | null {
  if (Object.keys(state.presences).length === 0) return null;

  const acceptedThisTick: { [userId: string]: boolean } = {};
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (message.opCode !== OP_PLAYER_STATE) continue;
    const userId = message.sender.userId;
    if (!state.presences[userId] || acceptedThisTick[userId]) continue;
    acceptedThisTick[userId] = true;

    const input = parsePlayerState(nk.binaryToString(message.data));
    if (!input || !finiteNumber(input.x) || !finiteNumber(input.z)) continue;

    const x = clamp(input.x, -135, 135);
    const z = clamp(input.z, -135, 135);
    const existing = state.players[userId];
    const oldNearby = existing
      ? nearbyUserIds(state, existing.x, existing.z, userId)
      : [];

    if (existing) {
      const elapsedTicks = Math.max(1, tick - existing.lastTick);
      const maxDistance =
        MAX_SPEED_UNITS_PER_SECOND * (elapsedTicks / TICK_RATE) + MOVEMENT_TOLERANCE;
      const distanceX = x - existing.x;
      const distanceZ = z - existing.z;
      if (distanceX * distanceX + distanceZ * distanceZ > maxDistance * maxDistance) {
        dispatcher.broadcastMessage(
          OP_PLAYER_CORRECTION,
          JSON.stringify({ player: existing }),
          [message.sender],
          null,
          true,
        );
        continue;
      }
    }

    const next: CampusPlayer = {
      playerId: userId,
      ownerUid: userId,
      name: cleanText(input.name, 48, message.sender.username || "Campus Player"),
      isHumanControlled: true,
      x,
      z,
      facing: finiteNumber(input.facing) ? clamp(input.facing, -7, 7) : 0,
      jumpY: finiteNumber(input.jumpY) ? clamp(input.jumpY, 0, 34) : 0,
      carSpeed: finiteNumber(input.carSpeed) ? clamp(input.carSpeed, -20, 30) : 0,
      activity:
        typeof input.activity === "string" && includes(ALLOWED_ACTIVITIES, input.activity)
          ? input.activity
          : "walking",
      activityTargetId:
        typeof input.activityTargetId === "string"
          ? input.activityTargetId.slice(0, 80)
          : null,
      insideFloor: finiteNumber(input.insideFloor)
        ? clamp(Math.round(input.insideFloor), -2, 4)
        : 0,
      arrivalProgress: finiteNumber(input.arrivalProgress)
        ? clamp(input.arrivalProgress, 0, 1)
        : 1,
      chatMessage:
        typeof input.chatMessage === "string" ? input.chatMessage.slice(0, 160) : null,
      chatSentAtMs: finiteNumber(input.chatSentAtMs)
        ? clamp(input.chatSentAtMs, 0, Date.now())
        : 0,
      updatedMs: Date.now(),
      lastTick: tick,
    };

    if (existing && (existing.x !== next.x || existing.z !== next.z)) {
      const oldCell = cellId(existing.x, existing.z);
      const nextCell = cellId(next.x, next.z);
      if (oldCell !== nextCell) {
        removeFromCell(state, oldCell, userId);
        addToCell(state, nextCell, userId);
      }
    } else if (!existing) {
      addToCell(state, cellId(next.x, next.z), userId);
    }

    state.players[userId] = next;
    const newNearby = nearbyUserIds(state, next.x, next.z, userId);

    const departed = oldNearby.filter(function (nearbyId) {
      return !includes(newNearby, nearbyId);
    });
    const departedPresences = presencesFor(state, departed);
    if (departedPresences.length > 0) {
      dispatcher.broadcastMessage(
        OP_PLAYER_REMOVED,
        JSON.stringify({ playerId: userId }),
        departedPresences,
        null,
        false,
      );
    }

    const nearbyPresences = presencesFor(state, newNearby);
    if (nearbyPresences.length > 0) {
      dispatcher.broadcastMessage(
        OP_PLAYER_STATE,
        JSON.stringify({ player: next }),
        nearbyPresences,
        message.sender,
        false,
      );
    }

    const entered = newNearby.some(function (nearbyId) {
      return !includes(oldNearby, nearbyId);
    });
    if (!existing || entered || departed.length > 0) {
      dispatcher.broadcastMessage(
        OP_PLAYER_SNAPSHOT,
        JSON.stringify({ players: playersFor(state, newNearby) }),
        [message.sender],
        null,
        true,
      );
    }
  }

  return { state };
}

function matchTerminate(
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  _dispatcher: nkruntime.MatchDispatcher,
  _tick: number,
  state: CampusMatchState,
  _graceSeconds: number,
): { state: CampusMatchState } {
  return { state };
}

function matchSignal(
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  _dispatcher: nkruntime.MatchDispatcher,
  _tick: number,
  state: CampusMatchState,
  _data: string,
): { state: CampusMatchState } {
  return { state };
}

function findActiveWorldMatch(nk: nkruntime.Nakama): nkruntime.Match | null {
  const objects = nk.storageRead([
    {
      collection: WORLD_STORAGE_COLLECTION,
      key: WORLD_STORAGE_KEY,
      userId: SYSTEM_USER_ID,
    },
  ]);
  if (objects.length === 0) return null;

  const value = objects[0].value;
  if (!isRecord(value) || typeof value.matchId !== "string") return null;
  const matchId = value.matchId;
  const match = nk.matchGet(matchId);
  return match && match.label === CAMPUS_WORLD_LABEL ? match : null;
}

function joinCampusWorld(
  ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  _payload: string,
): string {
  if (!ctx.userId) {
    throw {
      message: "Authenticate before joining the campus world.",
      code: nkruntime.Codes.UNAUTHENTICATED,
    } as nkruntime.Error;
  }

  const currentMatch = findActiveWorldMatch(nk);
  if (currentMatch) {
    if (currentMatch.size >= MAX_MATCH_PLAYERS) {
      throw {
        message: "The campus world is full. Please retry shortly.",
        code: nkruntime.Codes.RESOURCE_EXHAUSTED,
      } as nkruntime.Error;
    }
    return JSON.stringify({ matchId: currentMatch.matchId });
  }

  const storedObjects = nk.storageRead([
    {
      collection: WORLD_STORAGE_COLLECTION,
      key: WORLD_STORAGE_KEY,
      userId: SYSTEM_USER_ID,
    },
  ]);
  const createdMatchId = nk.matchCreate(CAMPUS_MATCH_NAME, {});
  try {
    nk.storageWrite([
      {
        collection: WORLD_STORAGE_COLLECTION,
        key: WORLD_STORAGE_KEY,
        userId: SYSTEM_USER_ID,
        value: { matchId: createdMatchId },
        version: storedObjects.length > 0 ? storedObjects[0].version : "*",
        permissionRead: 0,
        permissionWrite: 0,
      },
    ]);
    return JSON.stringify({ matchId: createdMatchId });
  } catch (error) {
    const concurrentMatch = findActiveWorldMatch(nk);
    if (concurrentMatch && concurrentMatch.size < MAX_MATCH_PLAYERS) {
      return JSON.stringify({ matchId: concurrentMatch.matchId });
    }
    throw error;
  }
}

let InitModule: nkruntime.InitModule = function (
  _ctx: nkruntime.Context,
  _logger: nkruntime.Logger,
  _nk: nkruntime.Nakama,
  initializer: nkruntime.Initializer,
): void {
  initializer.registerMatch(CAMPUS_MATCH_NAME, {
    matchInit: matchInit,
    matchJoinAttempt: matchJoinAttempt,
    matchJoin: matchJoin,
    matchLeave: matchLeave,
    matchLoop: matchLoop,
    matchTerminate: matchTerminate,
    matchSignal: matchSignal,
  });
  initializer.registerRpc("campus_join_world", joinCampusWorld);
};
