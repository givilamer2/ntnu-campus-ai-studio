/**
 * Campus sync hook backed by the local server (SQLite + our own auth).
 *
 * This replaces the Firebase implementation. The public API is unchanged so
 * App.tsx and the components did not need to be rewritten.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { accountPlayerIdFor, isAdoptableGuest } from './accountMigration';
import { backend, type LocalDoc, type LocalUser } from '../services/localBackend';
import {
  applyLivePlayerPose,
  applyRemoteWorldSummary,
  mergeRemotePlayers,
  removeRemotePlayer,
  serializeWorldSummary,
  setPlayerHumanControl,
  syncBuiltItemsFromRemote,
  type LivePlayerPose,
} from '../sim/campusEngine';
import type {
  BuiltItemType,
  CampusBanEntry,
  CampusEventType,
  CampusNoteItem,
  CampusRoleEntry,
  CampusStoryItem,
  FriendEntry,
  HumanChatEntry,
  HumanPlayerState,
  InboxMessage,
  MbtiType,
  MoodType,
  PlacedBuildItem,
  RelationshipStatus,
  SimulationState,
  WeatherType,
} from '../sim/types';

export interface OnlineFriendAlert {
  uid: string;
  name: string;
  playerId: string;
  atMs: number;
}

export interface FirebaseSyncStatus {
  connected: boolean;
  realtimeConnected: boolean;
  realtimeTransport: 'websocket' | 'rtdb' | 'firestore';
  rtdbProvisioned: boolean;
  isLeader: boolean;
  user: LocalUser | null;
  isAdmin: boolean;
  authReady: boolean;
  hostName: string | null;
  lastSyncedAt: string | null;
  remoteStories: CampusStoryItem[];
  remoteBuilds: PlacedBuildItem[];
  notes: CampusNoteItem[];
  remotePlayers: HumanPlayerState[];
  chats: HumanChatEntry[];
  friendships: FriendEntry[];
  inbox: InboxMessage[];
  rolesList: CampusRoleEntry[];
  bansList: CampusBanEntry[];
  onlineFriendAlert: OnlineFriendAlert | null;
  banNotice: string | null;
  syncError: string | null;
  authNotice: string | null;
  pendingResetToken: string | null;
  providers: { google: boolean; apple: boolean; emailDelivery: boolean } | null;
}

const WORLD_DOC_ID = 'alesund_main';
const DEFAULT_PLAYER_NEEDS = {
  hunger: 78,
  energy: 84,
  caffeine: 68,
  social: 74,
  fun: 80,
  knowledge: 72,
  nature: 76,
};

function createClientSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `tab_${Date.now().toString(36)}_${rand}`;
}

export function buildFriendshipId(uid1: string, uid2: string): string {
  const [a, b] = uid1 < uid2 ? [uid1, uid2] : [uid2, uid1];
  return `fr_${a}_${b}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function parsePlayerDoc(doc: LocalDoc): HumanPlayerState {
  const raw = doc.data;
  return {
    playerId: str(raw.playerId, doc.id),
    name: str(raw.name, 'Campus Player'),
    gender: (raw.gender as HumanPlayerState['gender']) || 'Non-binary',
    age: num(raw.age, 22),
    birthday: str(raw.birthday, 'May 17, 2004'),
    orientation: (raw.orientation as HumanPlayerState['orientation']) || 'Straight',
    role: str(raw.role, 'Campus Student'),
    roleNo: str(raw.roleNo, 'NTNU-student'),
    lifeGoalEn: str(raw.lifeGoalEn, 'Explore NTNU Ålesund'),
    lifeGoalNo: str(raw.lifeGoalNo, 'Utforske NTNU Ålesund'),
    personality: {
      extraversion: num(raw.extraversion, 0.6),
      conscientiousness: num(raw.conscientiousness, 0.6),
      curiosity: num(raw.curiosity, 0.7),
      spontaneity: num(raw.spontaneity, 0.5),
      dramaProneness: num(raw.dramaProneness, 0.3),
      mbti: (str(raw.mbti, 'ENFP') as MbtiType) || 'ENFP',
    },
    appearance: {
      jacketColor: str(raw.jacketColor, '#2c8e99'),
      pantsColor: str(raw.pantsColor, '#1e293b'),
      hairColor: str(raw.hairColor, '#4a3525'),
      skinColor: str(raw.skinColor, '#f2c9ac'),
      accentColor: str(raw.accentColor, '#f59e0b'),
      fashionStyle:
        (raw.fashionStyle as HumanPlayerState['appearance']['fashionStyle']) || 'nordic_chic',
      hairStyle: (raw.hairStyle as HumanPlayerState['appearance']['hairStyle']) || 'short',
      hasBackpack: Boolean(raw.hasBackpack),
      hasBeanie: Boolean(raw.hasBeanie),
      hasScarf: Boolean(raw.hasScarf),
      hasSkirt: Boolean(raw.hasSkirt),
      heightScale: num(raw.heightScale, 1),
    },
    outfitId: raw.outfitId ? str(raw.outfitId) : undefined,
    hasConfiguredLooks: raw.hasConfiguredLooks !== false,
    hasConfiguredDiary: raw.hasConfiguredDiary !== false,
    godModeUnlocked: Boolean(raw.godModeUnlocked),
    godModeActive: Boolean(raw.godModeActive),
    isHumanControlled: Boolean(raw.isHumanControlled),
    ownerUid: str(raw.ownerUid, 'guest'),
    activeSessionId: raw.activeSessionId ? str(raw.activeSessionId) : undefined,
    x: num(raw.x, 4),
    z: num(raw.z, 34),
    vx: 0,
    vz: 0,
    facing: num(raw.facing, 0),
    jumpY: 0,
    jumpVy: 0,
    walkDist: 0,
    activity: (raw.activity as HumanPlayerState['activity']) || 'walking',
    activityTargetId: raw.activityTargetId ? str(raw.activityTargetId) : null,
    activityTimer: 0,
    carSpeed: 0,
    needs: {
      hunger: num(raw.hunger, DEFAULT_PLAYER_NEEDS.hunger),
      energy: num(raw.energy, DEFAULT_PLAYER_NEEDS.energy),
      caffeine: num(raw.caffeine, DEFAULT_PLAYER_NEEDS.caffeine),
      social: num(raw.social, DEFAULT_PLAYER_NEEDS.social),
      fun: num(raw.fun, DEFAULT_PLAYER_NEEDS.fun),
      knowledge: num(raw.knowledge, DEFAULT_PLAYER_NEEDS.knowledge),
      nature: num(raw.nature, DEFAULT_PLAYER_NEEDS.nature),
    },
    mood: (raw.mood as MoodType) || 'Lykkelig',
    relationshipStatus: (raw.relationshipStatus as RelationshipStatus) || 'Single',
    partnerId: raw.partnerId ? str(raw.partnerId) : null,
    partnerName: raw.partnerName ? str(raw.partnerName) : null,
    relationships: {},
    chatMessage: raw.chatMessage ? str(raw.chatMessage) : null,
    chatSentAtMs: num(raw.chatSentAtMs, 0),
    arrivalProgress: num(raw.arrivalProgress, 1),
    arrivalCarX: num(raw.x, 4),
    arrivalCarZ: num(raw.z, 34),
    arrivalCarAngle: 0,
    thoughtNo: str(raw.thoughtNo, 'Utforsker campus!'),
    thoughtEn: str(raw.thoughtEn, 'Exploring campus!'),
    speechNo: raw.speechNo ? str(raw.speechNo) : null,
    speechEn: raw.speechEn ? str(raw.speechEn) : null,
    speechTimer: 0,
    targetX: num(raw.x, 4),
    targetZ: num(raw.z, 34),
    waypoints: [],
    stateTimer: 2,
    updatedMs: num(raw.updatedMs, Date.now()),
  };
}

export function useCampusBackendSync(
  simRef: React.MutableRefObject<SimulationState>,
  isPlaying: boolean,
  playModeActive: boolean,
  timeScale: number,
  localPlayerId: string | null,
  onRemoteTimeScale?: (nextScale: number) => void,
  onRemoteUpdate?: () => void,
  onAccountPlayerLoaded?: (player: HumanPlayerState) => void,
  onSessionTakenOver?: (playerName: string) => void,
  onPlayerKicked?: (reason: string) => void,
) {
  const [status, setStatus] = useState<FirebaseSyncStatus>({
    connected: false,
    realtimeConnected: false,
    realtimeTransport: 'websocket',
    rtdbProvisioned: false,
    isLeader: false,
    user: null,
    isAdmin: false,
    authReady: false,
    hostName: null,
    lastSyncedAt: null,
    remoteStories: [],
    remoteBuilds: [],
    notes: [],
    remotePlayers: [],
    chats: [],
    friendships: [],
    inbox: [],
    rolesList: [],
    bansList: [],
    onlineFriendAlert: null,
    banNotice: null,
    syncError: null,
    authNotice: null,
    pendingResetToken: null,
    providers: null,
  });

  const clientIdRef = useRef(createClientSessionId());
  const chatSessionStartRef = useRef(Date.now() - 3000);
  const sessionChatIdsRef = useRef<Set<string>>(new Set());
  const localPlayerIdRef = useRef<string | null>(localPlayerId);
  const playModeActiveRef = useRef(playModeActive);
  const timeScaleRef = useRef(timeScale);
  const onRemoteTimeScaleRef = useRef(onRemoteTimeScale);
  const onRemoteUpdateRef = useRef(onRemoteUpdate);
  const onAccountPlayerLoadedRef = useRef(onAccountPlayerLoaded);
  const onSessionTakenOverRef = useRef(onSessionTakenOver);
  const onPlayerKickedRef = useRef(onPlayerKicked);
  const hydratedAccountUidRef = useRef<string | null>(null);
  const lastCheckpointMsRef = useRef(0);
  const lastSyncedActivityRef = useRef('');
  const playerWriteInFlightRef = useRef<Set<string>>(new Set());
  const pendingPlayerWriteRef = useRef<
    Map<string, { player: HumanPlayerState; includeProfileFields: boolean }>
  >(new Map());
  const publishedStoryIdsRef = useRef<Set<string>>(new Set());
  const createdPlayerIdsRef = useRef<Set<string>>(new Set());
  const claimedSessionPlayerIdsRef = useRef<Set<string>>(new Set());
  const localRemovalCheckRef = useRef<Set<string>>(new Set());
  const livePlayersRef = useRef<Map<string, LivePlayerPose>>(new Map());
  const departedPlayerIdsRef = useRef<Set<string>>(new Set());
  const lastLiveUpsertMsRef = useRef(0);
  const lastLiveUiMsRef = useRef(0);
  const lastLiveUpsertSigRef = useRef('');
  const alertedFriendsRef = useRef<Set<string>>(new Set());
  const onlineUidsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
  }, [localPlayerId]);
  useEffect(() => {
    playModeActiveRef.current = playModeActive;
  }, [playModeActive]);
  useEffect(() => {
    timeScaleRef.current = timeScale;
  }, [timeScale]);
  useEffect(() => {
    onRemoteTimeScaleRef.current = onRemoteTimeScale;
  }, [onRemoteTimeScale]);
  useEffect(() => {
    onRemoteUpdateRef.current = onRemoteUpdate;
  }, [onRemoteUpdate]);
  useEffect(() => {
    onAccountPlayerLoadedRef.current = onAccountPlayerLoaded;
  }, [onAccountPlayerLoaded]);
  useEffect(() => {
    onSessionTakenOverRef.current = onSessionTakenOver;
  }, [onSessionTakenOver]);
  useEffect(() => {
    onPlayerKickedRef.current = onPlayerKicked;
  }, [onPlayerKicked]);

  const resetChatSessionStart = useCallback(() => {
    chatSessionStartRef.current = Date.now() - 3000;
    sessionChatIdsRef.current.clear();
    setStatus((prev) => ({ ...prev, chats: [] }));
  }, []);

  // ------------------------------------------------------------------- auth

  useEffect(() => {
    const unsubscribe = backend.onAuthStateChanged((user) => {
      const authError = backend.lastAuthError;
      setStatus((prev) => ({
        ...prev,
        user,
        isAdmin: Boolean(user?.isAdmin),
        authReady: true,
        syncError: authError ?? prev.syncError,
        authNotice: backend.lastAuthNotice ?? prev.authNotice,
        pendingResetToken: backend.pendingResetToken,
        banNotice:
          authError && /banned/i.test(authError) ? authError : prev.banNotice,
      }));
      if (!user) hydratedAccountUidRef.current = null;
    });
    void backend.init().then(async () => {
      try {
        const providers = await backend.getProviders();
        setStatus((prev) => ({ ...prev, providers }));
      } catch {
        // Offline; the auth buttons still work and report their own errors.
      }
    });
    return unsubscribe;
  }, []);

  // --------------------------------------------------------------- players

  useEffect(() => {
    return backend.subscribe(
      {
        collection: 'campus_players',
        filters: [{ field: 'isPublic', op: '==', value: true }],
        limit: 250,
      },
      (docs) => {
        const list = docs.map(parsePlayerDoc);
        for (const player of list) createdPlayerIdsRef.current.add(player.playerId);
        const visiblePlayers = list.filter(
          (player) =>
            !departedPlayerIdsRef.current.has(player.playerId) &&
            (player.playerId === localPlayerIdRef.current || player.isHumanControlled),
        );
        const nowMs = Date.now();
        onlineUidsRef.current = new Set(
          visiblePlayers
            .filter(
              (player) =>
                player.isHumanControlled &&
                player.ownerUid &&
                player.ownerUid !== 'guest' &&
                nowMs - player.updatedMs < 120_000,
            )
            .map((player) => player.ownerUid),
        );

        // A document is a periodic checkpoint. If a live packet has already
        // arrived, its pose is newer and must win when the checkpoint lands.
        const live = livePlayersRef.current;
        for (const player of visiblePlayers) {
          const pose = live.get(player.playerId);
          if (!pose) continue;
          if (typeof pose.x === 'number') player.x = pose.x;
          if (typeof pose.z === 'number') player.z = pose.z;
          if (typeof pose.facing === 'number') player.facing = pose.facing;
          if (typeof pose.activity === 'string') {
            player.activity = pose.activity as HumanPlayerState['activity'];
          }
          if (pose.activityTargetId === null || typeof pose.activityTargetId === 'string') {
            player.activityTargetId = pose.activityTargetId;
          }
          if (typeof pose.insideFloor === 'number') player.insideFloor = pose.insideFloor;
          if (typeof pose.arrivalProgress === 'number') player.arrivalProgress = pose.arrivalProgress;
          if (pose.chatMessage === null || typeof pose.chatMessage === 'string') {
            player.chatMessage = pose.chatMessage;
          }
          if (typeof pose.chatSentAtMs === 'number') player.chatSentAtMs = pose.chatSentAtMs;
          if (typeof pose.isHumanControlled === 'boolean') {
            player.isHumanControlled = pose.isHumanControlled;
          }
        }

        const currentUid = backend.currentUser?.uid ?? null;
        const activePid = localPlayerIdRef.current;
        mergeRemotePlayers(simRef.current, visiblePlayers, activePid, true);

        // The merge intentionally keeps the local avatar when a document is
        // deleted, so verify a missing own doc before leaving the stale avatar
        // in Play Mode (admin delete / guest purge / another tab's cleanup).
        if (
          activePid &&
          playModeActiveRef.current &&
          createdPlayerIdsRef.current.has(activePid) &&
          !list.some((p) => p.playerId === activePid) &&
          !localRemovalCheckRef.current.has(activePid)
        ) {
          localRemovalCheckRef.current.add(activePid);
          const safeId = activePid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
          void backend
            .getDoc('campus_players', safeId)
            .then((doc) => {
              if (doc) {
                localRemovalCheckRef.current.delete(activePid);
                return;
              }
              createdPlayerIdsRef.current.delete(activePid);
              createdPlayerIdsRef.current.delete(safeId);
              claimedSessionPlayerIdsRef.current.delete(safeId);
              if (localPlayerIdRef.current === activePid && playModeActiveRef.current) {
                onPlayerKickedRef.current?.(
                  'Your player record was removed by an administrator.',
                );
              }
            })
            .catch(() => {
              localRemovalCheckRef.current.delete(activePid);
            });
        }

        if (currentUid && activePid && playModeActiveRef.current) {
          const mine = list.find((p) => p.playerId === activePid && p.ownerUid === currentUid);
          if (
            mine?.isHumanControlled &&
            claimedSessionPlayerIdsRef.current.has(mine.playerId) &&
            mine.activeSessionId &&
            mine.activeSessionId !== clientIdRef.current
          ) {
            onSessionTakenOverRef.current?.(mine.name);
          }
        }

        if (currentUid && !activePid && hydratedAccountUidRef.current !== currentUid) {
          const accountChar = list.find((p) => p.ownerUid === currentUid);
          if (accountChar) {
            hydratedAccountUidRef.current = currentUid;
            onAccountPlayerLoadedRef.current?.(accountChar);
          }
        }
        for (const pose of live.values()) {
          applyLivePlayerPose(simRef.current, pose, localPlayerIdRef.current);
        }
        onRemoteUpdateRef.current?.();
        setStatus((prev) => ({
          ...prev,
          remotePlayers: visiblePlayers,
          friendships: prev.friendships.map((entry) => ({
            ...entry,
            online: onlineUidsRef.current.has(entry.otherUid),
          })),
        }));
      },
    );
  }, [simRef, status.user?.uid]);

  // ------------------------------------------------------- live player relay

  useEffect(() => {
    const applyPacket = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const packet = raw as Record<string, unknown>;
      const playerId = typeof packet.playerId === 'string' ? packet.playerId : '';
      if (!playerId) return;
      const pose: LivePlayerPose = {
        playerId,
        x: typeof packet.x === 'number' ? packet.x : undefined,
        z: typeof packet.z === 'number' ? packet.z : undefined,
        facing: typeof packet.facing === 'number' ? packet.facing : undefined,
        jumpY: typeof packet.jumpY === 'number' ? packet.jumpY : undefined,
        carSpeed: typeof packet.carSpeed === 'number' ? packet.carSpeed : undefined,
        activity: typeof packet.activity === 'string' ? packet.activity : undefined,
        activityTargetId:
          packet.activityTargetId === null || typeof packet.activityTargetId === 'string'
            ? (packet.activityTargetId as string | null)
            : undefined,
        insideFloor: typeof packet.insideFloor === 'number' ? packet.insideFloor : undefined,
        arrivalProgress:
          typeof packet.arrivalProgress === 'number' ? packet.arrivalProgress : undefined,
        chatMessage:
          packet.chatMessage === null || typeof packet.chatMessage === 'string'
            ? (packet.chatMessage as string | null)
            : undefined,
        chatSentAtMs: typeof packet.chatSentAtMs === 'number' ? packet.chatSentAtMs : undefined,
        isHumanControlled:
          typeof packet.isHumanControlled === 'boolean' ? packet.isHumanControlled : undefined,
        updatedMs: typeof packet.updatedMs === 'number' ? packet.updatedMs : Date.now(),
      };
      const previous = livePlayersRef.current.get(playerId);
      livePlayersRef.current.set(playerId, { ...previous, ...pose });
      applyLivePlayerPose(simRef.current, pose, localPlayerIdRef.current);
    };

    const notifyUi = () => {
      const now = Date.now();
      if (now - lastLiveUiMsRef.current < 250) return;
      lastLiveUiMsRef.current = now;
      onRemoteUpdateRef.current?.();
    };

    const unsubscribe = backend.onPlayerEvent((message) => {
      const type = message.type;
      if (type === 'player:snapshot') {
        const players = Array.isArray(message.players) ? message.players : [];
        for (const packet of players) {
          const playerId =
            packet && typeof packet === 'object' && typeof packet.playerId === 'string'
              ? packet.playerId
              : '';
          if (playerId && departedPlayerIdsRef.current.has(playerId)) continue;
          applyPacket(packet);
        }
        notifyUi();
        return;
      }
      if (type === 'player:upsert' || type === 'player:move') {
        const packet = (message.player ?? message.delta) as Record<string, unknown> | undefined;
        const playerId = typeof packet?.playerId === 'string' ? packet.playerId : '';
        // A fresh packet means this player is live again after a reconnect.
        if (playerId) departedPlayerIdsRef.current.delete(playerId);
        applyPacket(packet);
        notifyUi();
        return;
      }
      if (type === 'player:correction') {
        const packet = (message.player ?? {}) as Record<string, unknown>;
        const localId = localPlayerIdRef.current;
        if (localId && packet.playerId === localId) {
          const local = simRef.current.players.find((player) => player.playerId === localId);
          if (local && typeof packet.x === 'number' && typeof packet.z === 'number') {
            local.x = packet.x;
            local.z = packet.z;
            local.netX = packet.x;
            local.netZ = packet.z;
            local.vx = 0;
            local.vz = 0;
            notifyUi();
          }
        }
        return;
      }
      if (type === 'player:leave') {
        const playerId = typeof message.playerId === 'string' ? message.playerId : '';
        if (!playerId || playerId === localPlayerIdRef.current) return;
        departedPlayerIdsRef.current.add(playerId);
        livePlayersRef.current.delete(playerId);
        removeRemotePlayer(simRef.current, playerId, localPlayerIdRef.current);
        notifyUi();
        return;
      }
      if (type === 'player:removed') {
        const playerId = typeof message.playerId === 'string' ? message.playerId : '';
        if (!playerId) return;
        livePlayersRef.current.delete(playerId);
        if (playerId === localPlayerIdRef.current) {
          onPlayerKickedRef.current?.('Your player record was removed by an administrator.');
        } else {
          departedPlayerIdsRef.current.add(playerId);
          removeRemotePlayer(simRef.current, playerId, localPlayerIdRef.current);
        }
        notifyUi();
        return;
      }
      if (type === 'player:kicked') {
        const reason = typeof message.reason === 'string' ? message.reason : '';
        onPlayerKickedRef.current?.(reason || 'Removed from Play Mode by an administrator.');
        return;
      }
      if (type === 'player:banned') {
        const reason = typeof message.reason === 'string' ? message.reason : '';
        void backend.signOut();
        setStatus((prev) => ({ ...prev, banNotice: reason || 'This account has been banned from campus.' }));
      }
    });

    backend.requestPlayerSnapshot();
    return unsubscribe;
  }, [simRef]);

  // ---------------------------------------------------------------- builds

  useEffect(() => {
    return backend.subscribe(
      {
        collection: 'campus_builds',
        filters: [{ field: 'isPublic', op: '==', value: true }],
        limit: 120,
      },
      (docs) => {
        const list: PlacedBuildItem[] = docs
          .map((doc) => ({
            id: str(doc.data.buildId, doc.id),
            itemType: str(doc.data.itemType, 'bench') as BuiltItemType,
            x: num(doc.data.worldX, 0),
            z: num(doc.data.worldZ, 0),
            rotation: num(doc.data.rotation, 0),
            builderName: str(doc.data.builderName, 'Campus Guest'),
            createdMs: num(doc.data.createdMs, Date.now()),
          }))
          .sort((a, b) => a.createdMs - b.createdMs);
        syncBuiltItemsFromRemote(simRef.current, list);
        onRemoteUpdateRef.current?.();
        setStatus((prev) => ({ ...prev, remoteBuilds: list }));
      },
    );
  }, [simRef]);

  // --------------------------------------------------------------- stories

  useEffect(() => {
    return backend.subscribe(
      {
        collection: 'campus_stories',
        filters: [{ field: 'isPublic', op: '==', value: true }],
        limit: 40,
      },
      (docs) => {
        const list: CampusStoryItem[] = docs.map((doc) => ({
          id: str(doc.data.storyId, doc.id),
          category: (doc.data.category as CampusStoryItem['category']) || 'study',
          npcIds: Array.isArray(doc.data.npcIds) ? (doc.data.npcIds as string[]) : [],
          npcNames: str(doc.data.npcNames, 'Campus'),
          textNo: str(doc.data.textNo),
          textEn: str(doc.data.textEn),
          simTimeLabel: str(doc.data.simTimeLabel),
          worldX: num(doc.data.worldX, 0),
          worldZ: num(doc.data.worldZ, 0),
          createdMs: num(doc.data.createdMs, Date.now()),
        }));
        setStatus((prev) => ({ ...prev, remoteStories: list }));
      },
    );
  }, []);

  // ------------------------------------------------------------------ notes

  useEffect(() => {
    return backend.subscribe(
      {
        collection: 'campus_notes',
        filters: [{ field: 'isPublic', op: '==', value: true }],
        limit: 60,
      },
      (docs) => {
        const list: CampusNoteItem[] = docs.map((doc) => ({
          noteId: str(doc.data.noteId, doc.id),
          authorUid: str(doc.data.authorUid),
          authorName: str(doc.data.authorName, 'Guest'),
          targetLandmark: str(doc.data.targetLandmark, 'Campus'),
          message: str(doc.data.message),
          createdAtLabel: str(doc.data.createdAtLabel, ''),
        }));
        setStatus((prev) => ({ ...prev, notes: list }));
      },
    );
  }, []);

  // ------------------------------------------------------------------ chats

  useEffect(() => {
    return backend.subscribe(
      {
        collection: 'campus_chats',
        filters: [{ field: 'isPublic', op: '==', value: true }],
        limit: 40,
      },
      (docs) => {
        const sessionStart = chatSessionStartRef.current;
        const list: HumanChatEntry[] = docs
          .map((doc) => ({
            chatId: str(doc.data.chatId, doc.id),
            playerId: str(doc.data.playerId),
            senderName: str(doc.data.senderName, 'Campus'),
            message: str(doc.data.message),
            audioDataUrl: doc.data.audioData ? str(doc.data.audioData) : null,
            audioDurationMs: doc.data.audioDurationMs
              ? num(doc.data.audioDurationMs, 0)
              : undefined,
            worldX: num(doc.data.worldX, 0),
            worldZ: num(doc.data.worldZ, 0),
            createdMs: num(doc.data.createdMs, Date.now()),
          }))
          .filter((c) => sessionChatIdsRef.current.has(c.chatId) || c.createdMs >= sessionStart)
          .sort((a, b) => b.createdMs - a.createdMs)
          .slice(0, 30);
        setStatus((prev) => ({ ...prev, chats: list }));
      },
    );
  }, []);

  // ------------------------------------------------------------ friendships

  const refreshFriendships = useCallback(async (uid: string) => {
    try {
      const [asA, asB] = await Promise.all([
        backend.queryDocs({
          collection: 'campus_friendships',
          filters: [{ field: 'userAUid', op: '==', value: uid }],
        }),
        backend.queryDocs({
          collection: 'campus_friendships',
          filters: [{ field: 'userBUid', op: '==', value: uid }],
        }),
      ]);
      const list: FriendEntry[] = [...asA, ...asB].map((doc) => {
        const aUid = str(doc.data.userAUid);
        const otherUid = aUid === uid ? str(doc.data.userBUid) : aUid;
        const otherName = aUid === uid ? str(doc.data.userBName) : str(doc.data.userAName);
        return {
          friendshipId: doc.id,
          otherUid,
          otherName,
          otherPlayerId: str(doc.data.otherPlayerId, otherUid),
          status: (doc.data.status as FriendEntry['status']) || 'pending',
          requesterUid: str(doc.data.requestedBy),
          online: onlineUidsRef.current.has(otherUid),
          lastSeenMs: num(doc.data.updatedMs, 0),
        };
      });
      setStatus((prev) => ({ ...prev, friendships: list }));
    } catch {
      // transient
    }
  }, []);

  useEffect(() => {
    const uid = status.user?.uid;
    if (!uid) {
      setStatus((prev) => ({ ...prev, friendships: [], inbox: [] }));
      return;
    }
    const unsubA = backend.subscribe(
      {
        collection: 'campus_friendships',
        filters: [{ field: 'userAUid', op: '==', value: uid }],
        limit: 200,
      },
      () => void refreshFriendships(uid),
    );
    const unsubB = backend.subscribe(
      {
        collection: 'campus_friendships',
        filters: [{ field: 'userBUid', op: '==', value: uid }],
        limit: 200,
      },
      () => void refreshFriendships(uid),
    );
    void refreshFriendships(uid);
    return () => {
      unsubA();
      unsubB();
    };
  }, [status.user?.uid, refreshFriendships]);

  // ------------------------------------------------------------------ inbox

  useEffect(() => {
    const uid = status.user?.uid;
    if (!uid) return;
    return backend.subscribe(
      {
        collection: 'campus_inbox',
        filters: [{ field: 'recipientUid', op: '==', value: uid }],
        limit: 60,
      },
      (docs) => {
        const list: InboxMessage[] = docs.map((doc) => ({
          messageId: doc.id,
          senderUid: str(doc.data.senderUid),
          senderName: str(doc.data.senderName, 'Campus'),
          recipientUid: str(doc.data.recipientUid),
          message: str(doc.data.body),
          createdAtLabel: str(doc.data.createdAtLabel, ''),
          createdMs: num(doc.data.createdMs, Date.now()),
          read: Boolean(doc.data.read),
        }));
        setStatus((prev) => ({ ...prev, inbox: list }));
      },
    );
  }, [status.user?.uid]);

  // ----------------------------------------------------------- admin lists

  useEffect(() => {
    if (!status.isAdmin) {
      setStatus((prev) =>
        prev.rolesList.length === 0 && prev.bansList.length === 0
          ? prev
          : { ...prev, rolesList: [], bansList: [] },
      );
      return;
    }
    const unsubRoles = backend.subscribe(
      { collection: 'campus_roles', limit: 200 },
      (docs) => {
        const rolesList: CampusRoleEntry[] = docs.map((doc) => ({
          uid: str(doc.data.uid, doc.id),
          email: str(doc.data.email),
          role: 'admin',
          grantedBy: str(doc.data.grantedBy),
        }));
        setStatus((prev) => ({ ...prev, rolesList }));
      },
    );
    const unsubBans = backend.subscribe(
      { collection: 'campus_bans', limit: 200 },
      (docs) => {
        const bansList: CampusBanEntry[] = docs.map((doc) => ({
          uid: str(doc.data.uid, doc.id),
          email: str(doc.data.email),
          reason: str(doc.data.reason, 'Campus rules violation'),
          bannedBy: str(doc.data.bannedBy),
        }));
        setStatus((prev) => ({ ...prev, bansList }));
      },
    );
    return () => {
      unsubRoles();
      unsubBans();
    };
  }, [status.isAdmin]);

  // ------------------------------------------------------- friend presence

  useEffect(() => {
    const myUid = status.user?.uid;
    if (!myUid) {
      alertedFriendsRef.current.clear();
      return;
    }
    const now = Date.now();
    const onlineUids = new Set(
      status.remotePlayers
        .filter(
          (player) =>
            player.isHumanControlled &&
            player.ownerUid &&
            player.ownerUid !== 'guest' &&
            now - player.updatedMs < 120_000,
        )
        .map((player) => player.ownerUid),
    );
    for (const uid of alertedFriendsRef.current) {
      if (!onlineUids.has(uid)) alertedFriendsRef.current.delete(uid);
    }
    const friend = status.friendships.find(
      (entry) =>
        entry.status === 'accepted' &&
        onlineUids.has(entry.otherUid) &&
        !alertedFriendsRef.current.has(entry.otherUid),
    );
    if (!friend) return;
    const player = status.remotePlayers.find((entry) => entry.ownerUid === friend.otherUid);
    if (!player) return;
    alertedFriendsRef.current.add(friend.otherUid);
    setStatus((prev) => ({
      ...prev,
      onlineFriendAlert: {
        uid: friend.otherUid,
        name: friend.otherName || player.name,
        playerId: player.playerId,
        atMs: Date.now(),
      },
    }));
  }, [status.friendships, status.remotePlayers, status.user?.uid]);

  // ------------------------------------------------------------------ world

  useEffect(() => {
    return backend.subscribe({ collection: 'campus_worlds', limit: 1 }, (docs) => {
      const doc = docs[0];
      if (!doc) return;
      const data = doc.data as {
        simMinuteOfDay?: number;
        dayCount?: number;
        timeScale?: number;
        weather?: WeatherType;
        activeEvent?: CampusEventType;
        leaderId?: string;
        hostName?: string;
        npcSummary?: string;
      };
      applyRemoteWorldSummary(simRef.current, data, true);
      if (typeof data.timeScale === 'number' && data.timeScale !== timeScaleRef.current) {
        onRemoteTimeScaleRef.current?.(data.timeScale);
      }
      setStatus((prev) => ({
        ...prev,
        realtimeConnected: true,
        isLeader: data.leaderId === clientIdRef.current,
        hostName: data.hostName ?? prev.hostName,
        lastSyncedAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      }));
      onRemoteUpdateRef.current?.();
    });
  }, [simRef]);

  // ------------------------------------------------------------- world write

  const broadcastWorldSnapshot = useCallback(
    async (force = false) => {
      const now = Date.now();
      const minGap = timeScaleRef.current === 0 ? 4000 : 1400;
      if (!force && now - lastCheckpointMsRef.current < minGap) return;
      lastCheckpointMsRef.current = now;

      const sim = simRef.current;
      const actor = backend.currentUser;
      try {
        await backend.setDoc('campus_worlds', WORLD_DOC_ID, {
          worldId: WORLD_DOC_ID,
          isPublic: true,
          simMinuteOfDay: Math.max(0, Math.min(1440, Math.round(sim.simMinuteOfDay * 10) / 10)),
          dayCount: Math.max(1, Math.round(sim.dayCount)),
          timeScale: Math.max(0, Math.min(4, timeScaleRef.current)),
          weather: sim.weather,
          activeEvent: sim.activeEvent,
          populationCount: Math.max(1, sim.npcs.length),
          busOccupancyTotal: sim.buses.reduce((acc, b) => acc + b.passengerIds.length, 0),
          hostName: actor?.displayName ?? 'Campus Host',
          leaderId: clientIdRef.current,
          npcSummary: serializeWorldSummary(sim),
        });
      } catch (err) {
        setStatus((prev) => ({
          ...prev,
          syncError: err instanceof Error ? err.message : 'World sync failed',
        }));
      }
    },
    [simRef],
  );

  // ----------------------------------------------------------------- builds

  const publishBuildItem = useCallback(async (item: PlacedBuildItem) => {
    const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    try {
      await backend.setDoc('campus_builds', safeId, {
        buildId: safeId,
        isPublic: true,
        itemType: item.itemType,
        worldX: item.x,
        worldZ: item.z,
        rotation: item.rotation,
        builderName: item.builderName,
        createdMs: item.createdMs,
      });
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Build sync failed',
      }));
    }
  }, []);

  const updateBuildItemPosition = useCallback(
    async (buildId: string, x: number, z: number, rotation = 0) => {
      const safeId = buildId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      try {
        await backend.updateDoc('campus_builds', safeId, { worldX: x, worldZ: z, rotation });
      } catch {
        // non-fatal
      }
    },
    [],
  );

  const deleteBuildItem = useCallback(async (buildId: string) => {
    const safeId = buildId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    try {
      await backend.deleteDoc('campus_builds', safeId);
    } catch {
      // non-fatal
    }
  }, []);

  // ---------------------------------------------------------------- stories

  const publishStory = useCallback(async (story: CampusStoryItem) => {
    if (publishedStoryIdsRef.current.has(story.id)) return;
    publishedStoryIdsRef.current.add(story.id);
    const safeId = story.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    try {
      await backend.setDoc('campus_stories', safeId, {
        storyId: safeId,
        isPublic: true,
        category: story.category,
        npcIds: story.npcIds,
        npcNames: story.npcNames,
        textNo: story.textNo,
        textEn: story.textEn,
        simTimeLabel: story.simTimeLabel,
        worldX: story.worldX,
        worldZ: story.worldZ,
        createdMs: story.createdMs,
      });
    } catch {
      // Allow the next sync tick to retry a story after a transient failure.
      publishedStoryIdsRef.current.delete(story.id);
    }
  }, []);

  const syncLatestStory = useCallback(async () => {
    const latest = simRef.current.stories[0];
    if (latest) await publishStory(latest);
  }, [publishStory, simRef]);

  const postLandmarkNote = useCallback(async (note: CampusNoteItem) => {
    const safeId = note.noteId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    try {
      await backend.setDoc('campus_notes', safeId, {
        noteId: safeId,
        isPublic: true,
        authorUid: note.authorUid,
        authorName: note.authorName,
        targetLandmark: note.targetLandmark,
        message: note.message,
        createdAtLabel: note.createdAtLabel,
        createdMs: Date.now(),
      });
      return true;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Note failed',
      }));
      return false;
    }
  }, []);

  // ---------------------------------------------------------------- players

  const publishOrUpdatePlayer = useCallback(
    async (player: HumanPlayerState, includeProfileFields = false) => {
      const safeId = player.playerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      if (playerWriteInFlightRef.current.has(safeId)) {
        const prevPending = pendingPlayerWriteRef.current.get(safeId);
        pendingPlayerWriteRef.current.set(safeId, {
          player,
          includeProfileFields: includeProfileFields || Boolean(prevPending?.includeProfileFields),
        });
        return;
      }
      playerWriteInFlightRef.current.add(safeId);

      const clampCoord = (n: number) =>
        Number.isFinite(n) ? Math.round(Math.max(-130, Math.min(130, n)) * 100) / 100 : 0;
      const clampNeed = (n: number | undefined, fallback: number) => {
        const val = n ?? fallback;
        return Number.isFinite(val)
          ? Math.round(Math.max(0, Math.min(100, val)) * 10) / 10
          : fallback;
      };
      const needs = player.needs || DEFAULT_PLAYER_NEEDS;

      const profileFields = {
        name: (player.name.trim() || 'Campus Player').slice(0, 48),
        gender: player.gender,
        age: Math.max(18, Math.min(99, Math.round(player.age))),
        birthday: (player.birthday || 'May 17, 2004').slice(0, 32),
        orientation: player.orientation,
        role: (player.role || 'Campus Student').slice(0, 60),
        roleNo: (player.roleNo || 'NTNU-student').slice(0, 60),
        lifeGoalEn: (player.lifeGoalEn || 'Explore NTNU Ålesund').slice(0, 120),
        lifeGoalNo: (player.lifeGoalNo || 'Utforske NTNU Ålesund').slice(0, 120),
        jacketColor: player.appearance.jacketColor,
        pantsColor: player.appearance.pantsColor,
        hairColor: player.appearance.hairColor,
        skinColor: player.appearance.skinColor,
        accentColor: player.appearance.accentColor,
        fashionStyle: player.appearance.fashionStyle,
        hairStyle: player.appearance.hairStyle,
        hasBackpack: Boolean(player.appearance.hasBackpack),
        hasBeanie: Boolean(player.appearance.hasBeanie),
        hasScarf: Boolean(player.appearance.hasScarf),
        hasSkirt: Boolean(player.appearance.hasSkirt),
        heightScale: player.appearance.heightScale,
        extraversion: player.personality.extraversion,
        conscientiousness: player.personality.conscientiousness,
        curiosity: player.personality.curiosity,
        spontaneity: player.personality.spontaneity,
        dramaProneness: player.personality.dramaProneness,
        mbti: player.personality.mbti,
      };

      const runtimeFields = {
        isPublic: true,
        isHumanControlled: player.isHumanControlled,
        activeSessionId: player.isHumanControlled ? clientIdRef.current : '',
        outfitId: (player.outfitId || '').slice(0, 48),
        hunger: clampNeed(needs.hunger, 78),
        energy: clampNeed(needs.energy, 84),
        caffeine: clampNeed(needs.caffeine, 68),
        social: clampNeed(needs.social, 74),
        fun: clampNeed(needs.fun, 80),
        knowledge: clampNeed(needs.knowledge, 72),
        nature: clampNeed(needs.nature, 76),
        mood: player.mood || 'Lykkelig',
        relationshipStatus: player.relationshipStatus || 'Single',
        partnerId: (player.partnerId || '').slice(0, 80),
        partnerName: (player.partnerName || '').slice(0, 48),
        thoughtNo: (player.thoughtNo || 'Utforsker campus!').slice(0, 120),
        thoughtEn: (player.thoughtEn || 'Exploring campus!').slice(0, 120),
        hasConfiguredLooks: Boolean(player.hasConfiguredLooks),
        hasConfiguredDiary: Boolean(player.hasConfiguredDiary),
        godModeUnlocked: Boolean(player.godModeUnlocked),
        godModeActive: Boolean(player.godModeActive),
        x: clampCoord(player.x),
        z: clampCoord(player.z),
        facing: Math.max(-7, Math.min(7, Math.round(player.facing * 100) / 100)),
        activity: player.activity,
        activityTargetId: (player.activityTargetId || '').slice(0, 80),
        chatMessage: (player.chatMessage || '').slice(0, 160),
        chatSentAtMs: Math.max(0, player.chatSentAtMs || 0),
        arrivalProgress: Math.max(0, Math.min(1, player.arrivalProgress)),
      };

      try {
        if (createdPlayerIdsRef.current.has(safeId)) {
          await backend.updateDoc('campus_players', safeId, {
            ...runtimeFields,
            ...(includeProfileFields ? profileFields : {}),
          });
        } else {
          await backend.setDoc('campus_players', safeId, {
            playerId: safeId,
            ...profileFields,
            ...runtimeFields,
          });
          createdPlayerIdsRef.current.add(safeId);
        }
        if (player.isHumanControlled) {
          claimedSessionPlayerIdsRef.current.add(safeId);
        } else {
          claimedSessionPlayerIdsRef.current.delete(safeId);
        }
      } catch (err) {
        setStatus((prev) => ({
          ...prev,
          syncError: err instanceof Error ? err.message : 'Player sync failed',
        }));
      } finally {
        playerWriteInFlightRef.current.delete(safeId);
        const queued = pendingPlayerWriteRef.current.get(safeId);
        if (queued) {
          pendingPlayerWriteRef.current.delete(safeId);
          void publishOrUpdatePlayer(queued.player, queued.includeProfileFields);
        }
      }
    },
    [],
  );

  const syncLocalPlayerThrottle = useCallback(() => {
    const pid = localPlayerIdRef.current;
    if (!pid) return;
    const localPlayer = simRef.current.players.find((p) => p.playerId === pid);
    if (!localPlayer) return;

    const now = Date.now();
    const signature = JSON.stringify({
      name: localPlayer.name,
      role: localPlayer.role,
      outfitId: localPlayer.outfitId,
      appearance: localPlayer.appearance,
      personality: localPlayer.personality,
    });
    if (
      now - lastLiveUpsertMsRef.current >= 12_000 ||
      signature !== lastLiveUpsertSigRef.current
    ) {
      const sent = backend.sendPlayerMessage({
        type: 'player:upsert',
        player: {
          playerId: pid,
          activeSessionId: clientIdRef.current,
          name: localPlayer.name,
          gender: localPlayer.gender,
          age: localPlayer.age,
          birthday: localPlayer.birthday,
          orientation: localPlayer.orientation,
          role: localPlayer.role,
          roleNo: localPlayer.roleNo,
          lifeGoalEn: localPlayer.lifeGoalEn,
          lifeGoalNo: localPlayer.lifeGoalNo,
          mbti: localPlayer.personality.mbti,
          ownerUid: backend.currentUser?.uid ?? 'guest',
          isHumanControlled: localPlayer.isHumanControlled,
          x: Math.round(localPlayer.x * 100) / 100,
          z: Math.round(localPlayer.z * 100) / 100,
          facing: Math.round(localPlayer.facing * 100) / 100,
          jumpY: Math.round((localPlayer.jumpY || 0) * 100) / 100,
          carSpeed: Math.round((localPlayer.carSpeed || 0) * 100) / 100,
          activity: localPlayer.activity,
          activityTargetId: localPlayer.activityTargetId,
          insideFloor: localPlayer.insideFloor ?? 0,
          arrivalProgress: Math.round(localPlayer.arrivalProgress * 100) / 100,
          chatMessage: localPlayer.chatMessage,
          chatSentAtMs: localPlayer.chatSentAtMs,
          outfitId: localPlayer.outfitId,
          appearance: localPlayer.appearance,
          personality: localPlayer.personality,
          needs: localPlayer.needs,
        },
      });
      if (sent) {
        lastLiveUpsertMsRef.current = now;
        lastLiveUpsertSigRef.current = signature;
      }
    }

    backend.sendPlayerMessage({
      type: 'player:move',
      playerId: pid,
      x: Math.round(localPlayer.x * 100) / 100,
      z: Math.round(localPlayer.z * 100) / 100,
      facing: Math.round(localPlayer.facing * 100) / 100,
      jumpY: Math.round((localPlayer.jumpY || 0) * 100) / 100,
      carSpeed: Math.round((localPlayer.carSpeed || 0) * 100) / 100,
      activity: localPlayer.activity,
      activityTargetId: localPlayer.activityTargetId,
      insideFloor: localPlayer.insideFloor ?? 0,
      arrivalProgress: Math.round(localPlayer.arrivalProgress * 100) / 100,
      isHumanControlled: localPlayer.isHumanControlled,
    });

    const activityChanged = lastSyncedActivityRef.current !== localPlayer.activity;
    if (activityChanged || now - lastCheckpointMsRef.current >= 3500) {
      lastSyncedActivityRef.current = localPlayer.activity;
      lastCheckpointMsRef.current = now;
      void publishOrUpdatePlayer(localPlayer);
    }
  }, [publishOrUpdatePlayer, simRef]);

  // ------------------------------------------------------------------ chats

  const sendCampusChat = useCallback(
    async (
      player: HumanPlayerState,
      message: string,
      audioDataUrl?: string | null,
      audioDurationMs?: number,
    ) => {
      const cleanMsg = (message.trim() || 'Voice note 🎤').slice(0, 160);
      const safePid = player.playerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const chatId = `chat_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      sessionChatIdsRef.current.add(chatId);
      const validAudio =
        typeof audioDataUrl === 'string' &&
        audioDataUrl.startsWith('data:audio/') &&
        audioDataUrl.length <= 65000;
      try {
        await backend.setDoc('campus_chats', chatId, {
          chatId,
          isPublic: true,
          playerId: safePid,
          senderName: player.name.slice(0, 48),
          message: cleanMsg,
          audioData: validAudio ? audioDataUrl : null,
          audioDurationMs: validAudio ? Math.max(0, Math.round(audioDurationMs || 0)) : 0,
          worldX: Math.round(player.x * 100) / 100,
          worldZ: Math.round(player.z * 100) / 100,
          createdMs: Date.now(),
        });
      } catch (err) {
        setStatus((prev) => ({
          ...prev,
          syncError: err instanceof Error ? err.message : 'Chat send failed',
        }));
      }
    },
    [],
  );

  const sendCreatorChat = useCallback(async (authorName: string, message: string, _audioDataUrl?: string | null) => {
    const cleanMsg = message.trim().slice(0, 160);
    if (!cleanMsg) return;
    const chatId = `chat_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    sessionChatIdsRef.current.add(chatId);
    try {
      await backend.setDoc('campus_chats', chatId, {
        chatId,
        isPublic: true,
        playerId: 'creator',
        senderName: authorName.slice(0, 48),
        message: cleanMsg,
        audioData: null,
        audioDurationMs: 0,
        worldX: 0,
        worldZ: 0,
        createdMs: Date.now(),
      });
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Creator chat failed',
      }));
    }
  }, []);

  // ------------------------------------------------------------ friendships

  const sendFriendRequest = useCallback(
    async (target: { uid: string; name: string }, me: HumanPlayerState): Promise<boolean> => {
      const myUid = backend.currentUser?.uid;
      if (!myUid) {
        setStatus((prev) => ({ ...prev, syncError: 'Sign in to add friends.' }));
        return false;
      }
      const id = buildFriendshipId(myUid, target.uid);
      const aFirst = myUid < target.uid;
      try {
        await backend.setDoc('campus_friendships', id, {
          userAUid: aFirst ? myUid : target.uid,
          userBUid: aFirst ? target.uid : myUid,
          userAName: aFirst ? me.name : target.name,
          userBName: aFirst ? target.name : me.name,
          status: 'pending',
          requestedBy: myUid,
        });
      } catch (err) {
        setStatus((prev) => ({
          ...prev,
          syncError: err instanceof Error ? err.message : 'Friend request failed',
        }));
        return false;
      }
      return true;
    },
    [],
  );

  const respondFriendRequest = useCallback(async (friendshipId: string, accept: boolean): Promise<boolean> => {
    try {
      if (accept) {
        await backend.updateDoc('campus_friendships', friendshipId, { status: 'accepted' });
      } else {
        await backend.deleteDoc('campus_friendships', friendshipId);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  const removeFriend = useCallback(async (friendshipId: string): Promise<boolean> => {
    try {
      await backend.deleteDoc('campus_friendships', friendshipId);
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendInboxMessage = useCallback(
    async (recipientUid: string, senderName: string, body: string) => {
      const myUid = backend.currentUser?.uid;
      if (!myUid) {
        setStatus((prev) => ({ ...prev, syncError: 'Sign in to send messages.' }));
        return false;
      }
      const messageId = `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      try {
        await backend.setDoc('campus_inbox', messageId, {
          senderUid: myUid,
          senderName: senderName.slice(0, 48),
          recipientUid,
          body: body.slice(0, 400),
          createdAtLabel: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          createdMs: Date.now(),
          read: false,
        });
        return true;
      } catch (err) {
        setStatus((prev) => ({
          ...prev,
          syncError: err instanceof Error ? err.message : 'Message failed',
        }));
        return false;
      }
    },
    [],
  );

  const markInboxRead = useCallback(async (messageId: string) => {
    try {
      await backend.updateDoc('campus_inbox', messageId, { read: true });
    } catch {
      // non-fatal
    }
  }, []);

  // ------------------------------------------------------------------ admin

  const adminDeletePlayer = useCallback(async (playerId: string) => {
    const safeId = playerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    try {
      await backend.deleteDoc('campus_players', safeId);
      createdPlayerIdsRef.current.delete(safeId);
      livePlayersRef.current.delete(safeId);
      backend.sendPlayerMessage({ type: 'player:removed', playerId: safeId });
      return true;
    } catch {
      return false;
    }
  }, []);

  const adminMovePlayer = useCallback(async (playerId: string, x: number, z: number) => {
    try {
      await backend.movePlayer(playerId, x, z);
      return true;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Player move failed',
      }));
      return false;
    }
  }, []);

  const adminKickPlayer = useCallback(async (playerId: string, reason: string) => {
    try {
      await backend.kickPlayer(playerId, reason.slice(0, 200));
      return true;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Kick failed',
      }));
      return false;
    }
  }, []);

  const adminBanAccount = useCallback(async (uid: string, reason: string) => {
    try {
      await backend.banUser(uid, reason.slice(0, 200) || 'Campus rules violation');
      return true;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Ban failed',
      }));
      return false;
    }
  }, []);

  const adminUnbanAccount = useCallback(async (uid: string) => {
    try {
      await backend.unbanUser(uid);
      return true;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Unban failed',
      }));
      return false;
    }
  }, []);

  const adminSetRole = useCallback(async (uid: string, _email: string, grant: boolean) => {
    try {
      await backend.setUserAdmin(uid, grant);
      return true;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Role update failed',
      }));
      return false;
    }
  }, []);

  const adminRunBackup = useCallback(async () => {
    try {
      const result = await backend.runBackup();
      return result;
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Backup failed',
      }));
      return { ok: false, file: null };
    }
  }, []);

  const adminPurgeStalePlayers = useCallback(async () => {
    try {
      const players = await backend.queryDocs({ collection: 'campus_players' });
      let removed = 0;
      for (const player of players) {
        const owner = str(player.data.ownerUid);
        if (!owner || owner === 'guest') {
          await backend.deleteDoc('campus_players', player.id);
          removed += 1;
        }
      }
      return removed;
    } catch {
      return 0;
    }
  }, []);

  const adminClearAllBuilds = useCallback(async () => {
    try {
      const builds = await backend.queryDocs({ collection: 'campus_builds' });
      for (const build of builds) await backend.deleteDoc('campus_builds', build.id);
      return builds.length;
    } catch {
      return 0;
    }
  }, []);

  const adminDeleteChat = useCallback(async (chatId: string) => {
    try {
      await backend.deleteDoc('campus_chats', chatId);
      return true;
    } catch {
      return false;
    }
  }, []);

  const adminDeleteNote = useCallback(async (noteId: string) => {
    try {
      await backend.deleteDoc('campus_notes', noteId);
      return true;
    } catch {
      return false;
    }
  }, []);

  const adminDeleteStory = useCallback(async (storyId: string) => {
    try {
      await backend.deleteDoc('campus_stories', storyId);
      return true;
    } catch {
      return false;
    }
  }, []);

  // ------------------------------------------------------------------- auth

  const signInHost = useCallback(async () => {
    backend.lastAuthError = null;
    setStatus((prev) => ({ ...prev, syncError: null }));
    try {
      const started = await backend.startGoogleSignIn();
      if (!started) {
        setStatus((prev) => ({
          ...prev,
          syncError:
            'Google sign-in is not configured on this server. Use email and password instead.',
        }));
      }
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Could not start Google sign-in.',
      }));
    }
  }, []);

  const signInApple = useCallback(async () => {
    backend.lastAuthError = null;
    setStatus((prev) => ({ ...prev, syncError: null }));
    try {
      const started = await backend.startAppleSignIn();
      if (!started) {
        setStatus((prev) => ({
          ...prev,
          syncError:
            'Apple sign-in is not configured on this server. Use email and password instead.',
        }));
      }
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Could not start Apple sign-in.',
      }));
    }
  }, []);

  const signUpWithPassword = useCallback(
    async (opts: { username: string; email: string; password: string; displayName?: string }) => {
      backend.lastAuthError = null;
      setStatus((prev) => ({ ...prev, syncError: null }));
      try {
        return await backend.signUp(opts);
      } catch (err) {
        setStatus((prev) => ({
          ...prev,
          syncError: err instanceof Error ? err.message : 'Sign-up failed',
        }));
        throw err;
      }
    },
    [],
  );

  const signInWithPassword = useCallback(async (identifier: string, password: string) => {
    backend.lastAuthError = null;
    setStatus((prev) => ({ ...prev, syncError: null }));
    try {
      return await backend.signIn(identifier, password);
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Sign-in failed',
      }));
      throw err;
    }
  }, []);

  const resetPasswordByIdentifier = useCallback(async (identifier: string) => {
    const result = await backend.requestPasswordReset(identifier);
    setStatus((prev) => ({ ...prev, authNotice: backend.lastAuthNotice ?? prev.authNotice }));
    if (result.devLink) {
      return `Email delivery is not configured on this server. Open this local reset link: ${result.devLink}`;
    }
    return result.sent
      ? 'If that account exists, a password reset link is on its way. Check your inbox and spam folder.'
      : 'If that account exists, a reset link has been created. Check your inbox; if nothing arrives, ask the administrator to configure email delivery.';
  }, []);

  const confirmPasswordReset = useCallback(async (token: string, password: string) => {
    const user = await backend.confirmPasswordReset(token, password);
    setStatus((prev) => ({
      ...prev,
      pendingResetToken: null,
      authNotice: backend.lastAuthNotice ?? prev.authNotice,
      syncError: null,
    }));
    return user;
  }, []);

  const clearPendingResetToken = useCallback(() => {
    backend.clearPendingResetToken();
    setStatus((prev) => ({ ...prev, pendingResetToken: null }));
  }, []);

  const clearAuthNotice = useCallback(() => {
    backend.lastAuthNotice = null;
    setStatus((prev) => ({ ...prev, authNotice: null }));
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const result = await backend.resendVerification();
    setStatus((prev) => ({ ...prev, authNotice: backend.lastAuthNotice ?? prev.authNotice }));
    return Boolean(result.sent || result.devLink || result.alreadyVerified);
  }, []);

  const refreshAuthUser = useCallback(async () => {
    const user = await backend.refreshUser();
    setStatus((prev) => ({
      ...prev,
      user,
      isAdmin: Boolean(user?.isAdmin),
      authNotice: backend.lastAuthNotice ?? prev.authNotice,
    }));
    return Boolean(user?.emailVerified);
  }, []);

  const signOutHost = useCallback(async () => {
    await backend.signOut();
    setStatus((prev) => ({ ...prev, user: null, isAdmin: false }));
  }, []);

  const clearSyncError = useCallback(() => {
    backend.lastAuthError = null;
    setStatus((prev) => ({ ...prev, syncError: null }));
  }, []);

  const dismissBanNotice = useCallback(() => {
    setStatus((prev) => ({ ...prev, banNotice: null }));
  }, []);

  const dismissFriendAlert = useCallback(() => {
    setStatus((prev) => ({ ...prev, onlineFriendAlert: null }));
  }, []);

  // Tell the relay when this tab leaves Play Mode so other clients stop
  // treating the avatar as a live human-controlled player immediately.
  useEffect(() => {
    if (!localPlayerId) return;
    const player = simRef.current.players.find((candidate) => candidate.playerId === localPlayerId);
    if (player && !player.isHumanControlled) {
      backend.sendPlayerMessage({ type: 'player:leave', playerId: localPlayerId });
    }
  }, [localPlayerId, playModeActive, simRef]);

  useEffect(() => {
    return () => {
      const playerId = localPlayerIdRef.current;
      if (playerId) backend.sendPlayerMessage({ type: 'player:leave', playerId });
    };
  }, []);

  // Keep the local player's control flag in sync with Play Mode.
  useEffect(() => {
    if (!localPlayerId) return;
    const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
    if (!player) return;
    if (player.isHumanControlled !== playModeActive) {
      setPlayerHumanControl(simRef.current, localPlayerId, playModeActive);
    }
  }, [localPlayerId, playModeActive, simRef]);

  // Promote a guest character to the signed-in account once auth settles, so a
  // player who registers mid-session keeps playing instead of holding a
  // guest-owned doc that the backend refuses to update.
  useEffect(() => {
    const uid = status.user?.uid ?? null;
    if (!uid || hydratedAccountUidRef.current === uid) return;
    const activeId = localPlayerIdRef.current;
    if (!activeId) return;
    const currentLocal = simRef.current.players.find((p) => p.playerId === activeId);
    if (!currentLocal || !isAdoptableGuest(currentLocal, activeId)) return;

    hydratedAccountUidRef.current = uid;
    const existingAccountChar = status.remotePlayers.find((p) => p.ownerUid === uid);
    if (existingAccountChar) {
      localPlayerIdRef.current = existingAccountChar.playerId;
      onAccountPlayerLoadedRef.current?.(existingAccountChar);
      return;
    }

    const nextPlayerId = accountPlayerIdFor(uid);
    const adopted: HumanPlayerState = {
      ...currentLocal,
      playerId: nextPlayerId,
      ownerUid: uid,
      activeSessionId: clientIdRef.current,
      updatedMs: Date.now(),
    };
    simRef.current.players = [
      ...simRef.current.players.filter(
        (p) => p.playerId !== activeId && p.playerId !== nextPlayerId,
      ),
      adopted,
    ];
    localPlayerIdRef.current = nextPlayerId;
    void publishOrUpdatePlayer(adopted, true);
    onAccountPlayerLoadedRef.current?.(adopted);
  }, [localPlayerId, publishOrUpdatePlayer, status.remotePlayers, status.user]);

  return {
    status,
    sessionId: clientIdRef.current,
    signInHost,
    signInApple,
    signUpWithPassword,
    signInWithPassword,
    resetPasswordByIdentifier,
    resendVerificationEmail,
    refreshAuthUser,
    signOutHost,
    clearSyncError,
    dismissBanNotice,
    dismissFriendAlert,
    broadcastWorldSnapshot,
    publishBuildItem,
    updateBuildItemPosition,
    deleteBuildItem,
    postLandmarkNote,
    syncLatestStory,
    publishOrUpdatePlayer,
    syncLocalPlayerThrottle,
    sendCampusChat,
    sendCreatorChat,
    sendFriendRequest,
    respondFriendRequest,
    removeFriend,
    sendInboxMessage,
    markInboxRead,
    adminDeletePlayer,
    adminMovePlayer,
    adminKickPlayer,
    adminBanAccount,
    adminUnbanAccount,
    adminSetRole,
    adminPurgeStalePlayers,
    adminClearAllBuilds,
    adminDeleteChat,
    adminDeleteNote,
    adminDeleteStory,
    adminRunBackup,
    confirmPasswordReset,
    clearPendingResetToken,
    clearAuthNotice,
    resetChatSessionStart,
  };
}
