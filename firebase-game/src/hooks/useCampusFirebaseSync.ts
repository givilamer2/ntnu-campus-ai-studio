import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  ref as rtdbRef,
  set as rtdbSet,
  update as rtdbUpdate,
  remove as rtdbRemove,
  onValue as rtdbOnValue,
  onDisconnect as rtdbOnDisconnect,
} from 'firebase/database';
import {
  appleProvider,
  auth,
  createUserWithEmailAndPassword,
  db,
  googleProvider,
  handleFirestoreError,
  isAdminUser,
  isRootAdminEmail,
  OperationType,
  probeRtdbAvailable,
  rtdb,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  testFirestoreConnection,
  updateProfile,
} from '../firebase';
import { VALID_BUILT_ITEM_TYPES } from '../sim/buildCatalog';
import { retiredGuestDocId } from './accountMigration';
import {
  applyRemoteWorldSummary,
  DEFAULT_PLAYER_NEEDS,
  evaluateMood,
  filterGuestPlayersToPurge,
  formatSimTime,
  mergeRemotePlayers,
  moveWorldEntity,
  personalityToMbti,
  serializeWorldSummary,
  stepSimulation,
  syncBuiltItemsFromRemote,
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
  user: User | null;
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
}

const WORLD_DOC_ID = 'alesund_main';

function createClientSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `tab_${Date.now().toString(36)}_${rand}`;
}

function ignoreRtdbFailure(write: Promise<unknown>): void {
  void write.catch(() => {
    // RTDB is a best-effort live channel; Firestore remains authoritative.
  });
}

export function buildFriendshipId(uid1: string, uid2: string): string {
  const [a, b] = uid1 < uid2 ? [uid1, uid2] : [uid2, uid1];
  return `fr_${a}_${b}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
}

export function useCampusFirebaseSync(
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
    realtimeTransport: rtdb ? 'rtdb' : 'websocket',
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
  });

  const clientIdRef = useRef<string>(createClientSessionId());
  const sessionStartedAtRef = useRef<number>(Date.now());
  const chatSessionStartRef = useRef<number>(Date.now() - 3000);
  const sessionChatIdsRef = useRef<Set<string>>(new Set());
  const prevAuthUidRef = useRef<string | null>(null);
  const worldExistsRef = useRef(false);
  const remoteLeaderIdRef = useRef<string | null>(null);
  const lastRemoteSnapAtRef = useRef<number>(0);
  const lastBroadcastMsRef = useRef<number>(0);
  const lastRtdbWorldSendMsRef = useRef<number>(0);
  const lastRtdbPlayerSendMsRef = useRef<number>(0);
  const rtdbActiveRef = useRef<boolean>(false);
  const promotedAdminUidsRef = useRef<Set<string>>(new Set());
  const handledKickMsRef = useRef<number>(0);
  const hydratedInitialWorldRef = useRef(false);
  const writeInFlightRef = useRef(false);
  const publishedStoryIdsRef = useRef<Set<string>>(new Set());
  const createdPlayerIdsRef = useRef<Set<string>>(new Set());
  const claimedSessionPlayerIdsRef = useRef<Set<string>>(new Set());
  const localRemovalCheckRef = useRef<Set<string>>(new Set());
  const retiredGuestPlayerIdsRef = useRef<Set<string>>(new Set());
  const playerWriteInFlightRef = useRef<Set<string>>(new Set());
  const pendingPlayerWriteRef = useRef<
    Map<string, { player: HumanPlayerState; includeProfileFields: boolean }>
  >(new Map());
  const lastPlayerSyncMsRef = useRef<number>(0);
  const lastFirestorePlayerCheckpointMsRef = useRef<number>(0);
  const lastFirestorePlayerSigRef = useRef<string>('');
  const lastWsSendMsRef = useRef<number>(0);
  const lastSyncedActivityRef = useRef<string>('');
  const wsRef = useRef<WebSocket | null>(null);
  const localPlayerIdRef = useRef<string | null>(localPlayerId);
  const playModeActiveRef = useRef(playModeActive);
  const remotePlayersRef = useRef<HumanPlayerState[]>([]);
  const prevFriendOnlineRef = useRef<Map<string, boolean>>(new Map());
  const hydratedAccountUidRef = useRef<string | null>(null);

  const isPlayingRef = useRef(isPlaying);
  const timeScaleRef = useRef(timeScale);
  const onRemoteTimeScaleRef = useRef(onRemoteTimeScale);
  const onRemoteUpdateRef = useRef(onRemoteUpdate);
  const onAccountPlayerLoadedRef = useRef(onAccountPlayerLoaded);
  const onSessionTakenOverRef = useRef(onSessionTakenOver);
  const onPlayerKickedRef = useRef(onPlayerKicked);
  const publishPlayerFnRef = useRef<
    ((player: HumanPlayerState, includeProfileFields?: boolean) => Promise<void>) | null
  >(null);

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
  }, [localPlayerId]);

  useEffect(() => {
    playModeActiveRef.current = playModeActive;
  }, [playModeActive]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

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

  const retireGuestPlayerDoc = useCallback(
    (currentLocal: HumanPlayerState, localPlayerId: string | null) => {
      const staleGuestId = retiredGuestDocId(currentLocal, localPlayerId);
      if (!staleGuestId) return;
      retiredGuestPlayerIdsRef.current.add(staleGuestId);
      createdPlayerIdsRef.current.delete(staleGuestId);
      claimedSessionPlayerIdsRef.current.delete(staleGuestId);
      localRemovalCheckRef.current.delete(staleGuestId);
      pendingPlayerWriteRef.current.delete(staleGuestId);
      void deleteDoc(doc(db, 'campus_players', staleGuestId)).catch(() => {
        // Non-fatal: a later cleanup can remove the guest record.
      });
    },
    [],
  );

  // 1. Test connection + probe Firebase RTDB + subscribe to Auth
  useEffect(() => {
    void testFirestoreConnection().then((ok) => {
      setStatus((prev) => ({ ...prev, connected: ok }));
    });

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      const nextUid = user && !user.isAnonymous ? user.uid : null;
      if (nextUid !== prevAuthUidRef.current) {
        prevAuthUidRef.current = nextUid;
        resetChatSessionStart();
      }
      if (!user) {
        hydratedAccountUidRef.current = null;
      }
      setStatus((prev) => ({
        ...prev,
        user,
        isAdmin: isAdminUser(user, promotedAdminUidsRef.current),
        authReady: true,
      }));
    });
    return () => unsubAuth();
  }, [resetChatSessionStart]);

  // 1b. Live Ban, Delegated Admin Role & Live Kick listeners
  useEffect(() => {
    const uid = status.user && !status.user.isAnonymous ? status.user.uid : null;
    if (!uid) {
      promotedAdminUidsRef.current.clear();
      setStatus((prev) => ({
        ...prev,
        isAdmin: false,
      }));
      return;
    }

    const unsubMyRole = onSnapshot(
      doc(db, 'campus_roles', uid),
      (snap) => {
        if (snap.exists() && (snap.data() as { role?: string })?.role === 'admin') {
          promotedAdminUidsRef.current.add(uid);
        } else {
          promotedAdminUidsRef.current.delete(uid);
        }
        setStatus((prev) => ({
          ...prev,
          isAdmin: isAdminUser(auth.currentUser, promotedAdminUidsRef.current),
        }));
      },
      () => {
        // non-fatal
      },
    );

    const unsubMyBan = onSnapshot(
      doc(db, 'campus_bans', uid),
      (snap) => {
        if (snap.exists() && !isRootAdminEmail(auth.currentUser?.email, Boolean(auth.currentUser?.emailVerified))) {
          const raw = snap.data() as { reason?: string };
          const reason = raw?.reason || 'Account suspended by campus moderator.';
          setStatus((prev) => ({
            ...prev,
            banNotice: `Account banned: ${reason}`,
            syncError: `Account banned: ${reason}`,
          }));
          void signOut(auth);
        }
      },
      () => {
        // non-fatal
      },
    );

    return () => {
      unsubMyRole();
      unsubMyBan();
    };
  }, [status.user]);

  useEffect(() => {
    if (!status.isAdmin) {
      setStatus((prev) => ({ ...prev, rolesList: [], bansList: [] }));
      return;
    }

    const unsubRoles = onSnapshot(
      query(collection(db, 'campus_roles'), limit(40)),
      (snap) => {
        const list: CampusRoleEntry[] = snap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            uid: String(raw.uid || d.id),
            email: String(raw.email || ''),
            role: 'admin',
            grantedBy: String(raw.grantedBy || ''),
          };
        });
        setStatus((prev) => ({ ...prev, rolesList: list }));
      },
      () => {
        // ignore
      },
    );

    const unsubBans = onSnapshot(
      query(collection(db, 'campus_bans'), limit(40)),
      (snap) => {
        const list: CampusBanEntry[] = snap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            uid: String(raw.uid || d.id),
            email: String(raw.email || ''),
            reason: String(raw.reason || 'Rule violation'),
            bannedBy: String(raw.bannedBy || ''),
          };
        });
        setStatus((prev) => ({ ...prev, bansList: list }));
      },
      () => {
        // ignore
      },
    );

    return () => {
      unsubRoles();
      unsubBans();
    };
  }, [status.isAdmin]);

  // Watch kick signal for currently controlled localPlayerId (Firestore + RTDB)
  useEffect(() => {
    if (!localPlayerId) return;
    const handleKickSignal = (kickedAtMs: number, reason: string) => {
      if (
        kickedAtMs > sessionStartedAtRef.current &&
        kickedAtMs > handledKickMsRef.current &&
        playModeActiveRef.current
      ) {
        handledKickMsRef.current = kickedAtMs;
        onPlayerKickedRef.current?.(reason || 'Kicked from Play Mode by an administrator.');
      }
    };

    const unsubFsKick = onSnapshot(
      doc(db, 'campus_kicks', localPlayerId),
      (snap) => {
        if (!snap.exists()) return;
        const raw = snap.data() as { kickedAtMs?: number; reason?: string };
        handleKickSignal(Number(raw.kickedAtMs ?? 0), String(raw.reason || 'Kicked by admin'));
      },
      () => {
        // ignore
      },
    );

    let unsubRtdbKick: (() => void) | null = null;
    if (rtdb && rtdbActiveRef.current) {
      unsubRtdbKick = rtdbOnValue(rtdbRef(rtdb, `campus_kicks_rtdb/${localPlayerId}`), (snap) => {
        const raw = snap.val() as { kickedAtMs?: number; reason?: string } | null;
        if (raw) {
          handleKickSignal(Number(raw.kickedAtMs ?? 0), String(raw.reason || 'Kicked by admin'));
        }
      });
    }

    return () => {
      unsubFsKick();
      unsubRtdbKick?.();
    };
  }, [localPlayerId, status.rtdbProvisioned]);

  // 1c. Primary Firebase Realtime Database Stream (with automatic WebSocket/Firestore fallback when RTDB is 404)
  useEffect(() => {
    if (!rtdb) return;
    let cancelled = false;
    const unsubs: Array<() => void> = [];

    void probeRtdbAvailable().then((available) => {
      if (cancelled || !rtdb) return;
      rtdbActiveRef.current = available;
      if (!available) {
        setStatus((prev) => ({
          ...prev,
          rtdbProvisioned: false,
        }));
        return;
      }

      setStatus((prev) => ({
        ...prev,
        rtdbProvisioned: true,
        realtimeConnected: true,
        realtimeTransport: 'rtdb',
      }));

      const unsubRtdbWorld = rtdbOnValue(rtdbRef(rtdb, 'campus_world_rtdb'), (snap) => {
        const data = snap.val() as {
          simMinuteOfDay?: number;
          dayCount?: number;
          timeScale?: number;
          weather?: WeatherType;
          activeEvent?: CampusEventType;
          leaderId?: string;
          hostName?: string;
          npcSummary?: string;
        } | null;
        if (!data) return;
        const incomingLeader = data.leaderId || null;
        remoteLeaderIdRef.current = incomingLeader;
        lastRemoteSnapAtRef.current = Date.now();
        const isMeLeader = incomingLeader === clientIdRef.current;
        if (!hydratedInitialWorldRef.current || !isMeLeader) {
          const isFirstJoin = !hydratedInitialWorldRef.current;
          hydratedInitialWorldRef.current = true;
          applyRemoteWorldSummary(simRef.current, data, !isFirstJoin);
          if (typeof data.timeScale === 'number' && data.timeScale !== timeScaleRef.current) {
            onRemoteTimeScaleRef.current?.(data.timeScale);
          }
          onRemoteUpdateRef.current?.();
        }
        setStatus((prev) => ({
          ...prev,
          realtimeConnected: true,
          realtimeTransport: 'rtdb',
          isLeader: isMeLeader,
          hostName: data.hostName ?? prev.hostName,
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }));
      });
      unsubs.push(unsubRtdbWorld);

      const unsubRtdbPlayers = rtdbOnValue(rtdbRef(rtdb, 'campus_players_rtdb'), (snap) => {
        const val = snap.val() as Record<string, Record<string, unknown>> | null;
        if (!val) return;
        const myPid = localPlayerIdRef.current;
        const rtdbIds = new Set(Object.keys(val));
        for (const [pid, raw] of Object.entries(val)) {
          if (!raw || pid === myPid) continue;
          const existing = simRef.current.players.find((p) => p.playerId === pid);
          if (existing) {
            if (typeof raw.x === 'number') existing.netX = raw.x;
            if (typeof raw.z === 'number') existing.netZ = raw.z;
            if (typeof raw.facing === 'number') existing.netFacing = raw.facing;
            if (typeof raw.jumpY === 'number') existing.jumpY = raw.jumpY;
            if (typeof raw.carSpeed === 'number') existing.carSpeed = raw.carSpeed;
            if (typeof raw.activity === 'string') {
              existing.activity = raw.activity as HumanPlayerState['activity'];
            }
            if (raw.activityTargetId === null || typeof raw.activityTargetId === 'string') {
              existing.activityTargetId = raw.activityTargetId as string | null;
            }
            if (typeof raw.isHumanControlled === 'boolean') {
              existing.isHumanControlled = raw.isHumanControlled;
            }
            if (typeof raw.godModeActive === 'boolean') {
              existing.godModeActive = raw.godModeActive;
            }
            if (typeof raw.isFlying === 'boolean') {
              existing.isFlying = raw.isFlying;
            }
            if (typeof raw.mood === 'string') existing.mood = raw.mood as MoodType;
            if (typeof raw.thoughtNo === 'string') existing.thoughtNo = raw.thoughtNo;
            if (typeof raw.thoughtEn === 'string') existing.thoughtEn = raw.thoughtEn;
            if (typeof raw.chatMessage === 'string' || raw.chatMessage === null) {
              existing.chatMessage = (raw.chatMessage as string | null) || null;
            }
            if (typeof raw.chatSentAtMs === 'number') existing.chatSentAtMs = raw.chatSentAtMs;
            existing.updatedMs = typeof raw.updatedMs === 'number' ? raw.updatedMs : Date.now();
          }
        }
        // Apply live RTDB deletions cleanly if removed there
        for (const p of simRef.current.players) {
          if (p.playerId !== myPid && !rtdbIds.has(p.playerId) && Date.now() - p.updatedMs < 60000) {
            // Firestore snapshot remains authoritative on full profile create/delete
          }
        }
      });
      unsubs.push(unsubRtdbPlayers);

      const unsubRtdbChats = rtdbOnValue(rtdbRef(rtdb, 'campus_chats_rtdb'), (snap) => {
        const val = snap.val() as Record<string, Record<string, unknown>> | null;
        if (!val) return;
        const sessionStart = chatSessionStartRef.current;
        const rtdbChats: HumanChatEntry[] = Object.entries(val)
          .map(([id, raw]) => ({
            chatId: String(raw.chatId || id),
            playerId: String(raw.playerId || ''),
            senderName: String(raw.senderName || 'Campus'),
            message: String(raw.message || ''),
            audioDataUrl: typeof raw.audioData === 'string' ? raw.audioData : null,
            audioDurationMs: typeof raw.audioDurationMs === 'number' ? raw.audioDurationMs : undefined,
            worldX: Number(raw.worldX ?? 0),
            worldZ: Number(raw.worldZ ?? 0),
            createdMs: Number(raw.createdMs ?? Date.now()),
          }))
          .filter((c) => sessionChatIdsRef.current.has(c.chatId) || c.createdMs >= sessionStart)
          .sort((a, b) => b.createdMs - a.createdMs)
          .slice(0, 30);
        if (rtdbChats.length > 0) {
          setStatus((prev) => {
            const byId = new Map<string, HumanChatEntry>();
            for (const c of prev.chats) {
              if (sessionChatIdsRef.current.has(c.chatId) || c.createdMs >= sessionStart) {
                byId.set(c.chatId, c);
              }
            }
            for (const c of rtdbChats) byId.set(c.chatId, c);
            const merged = Array.from(byId.values())
              .sort((a, b) => b.createdMs - a.createdMs)
              .slice(0, 30);
            return { ...prev, chats: merged };
          });
        }
      });
      unsubs.push(unsubRtdbChats);
    });

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [simRef]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // This bundle is served from the Firebase-only image. The custom API
    // WebSocket relay is not part of that deployment.
    if (import.meta.env.VITE_FIREBASE_ONLY === '1') return;
    let cancelled = false;
    let reconnectTimer = 0;

    const connectWs = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch {
        reconnectTimer = window.setTimeout(connectWs, 3500);
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) return;
        setStatus((prev) => ({
          ...prev,
          realtimeConnected: true,
          realtimeTransport: rtdbActiveRef.current ? 'rtdb' : 'websocket',
        }));
        const activePid = localPlayerIdRef.current;
        if (activePid) {
          const me = simRef.current.players.find((p) => p.playerId === activePid);
          if (me) {
            socket.send(
              JSON.stringify({
                type: 'player:upsert',
                player: {
                  ...me,
                  activeSessionId: clientIdRef.current,
                },
              }),
            );
          }
        }
      };

      socket.onmessage = (ev) => {
        if (cancelled) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (!msg || typeof msg.type !== 'string') return;
        const myPid = localPlayerIdRef.current;

        const applyDelta = (raw: Record<string, unknown>) => {
          const pid = String(raw.playerId || '');
          if (!pid || pid === myPid) return;
          const existing = simRef.current.players.find((p) => p.playerId === pid);
          if (existing) {
            const nextX = typeof raw.x === 'number' ? raw.x : existing.x;
            const nextZ = typeof raw.z === 'number' ? raw.z : existing.z;
            existing.netX = nextX;
            existing.netZ = nextZ;
            existing.netFacing = typeof raw.facing === 'number' ? raw.facing : existing.facing;
            existing.jumpY = typeof raw.jumpY === 'number' ? raw.jumpY : existing.jumpY;
            existing.carSpeed = typeof raw.carSpeed === 'number' ? raw.carSpeed : existing.carSpeed;
            existing.activity = (raw.activity as HumanPlayerState['activity']) || existing.activity;
            existing.activityTargetId =
              raw.activityTargetId === null || typeof raw.activityTargetId === 'string'
                ? (raw.activityTargetId as string | null)
                : existing.activityTargetId;
            if (typeof raw.insideFloor === 'number') existing.insideFloor = raw.insideFloor;
            if (typeof raw.godModeActive === 'boolean') existing.godModeActive = raw.godModeActive;
            if (typeof raw.isFlying === 'boolean') existing.isFlying = raw.isFlying;
            existing.arrivalProgress =
              typeof raw.arrivalProgress === 'number' ? raw.arrivalProgress : existing.arrivalProgress;
            existing.isHumanControlled =
              typeof raw.isHumanControlled === 'boolean'
                ? raw.isHumanControlled
                : existing.isHumanControlled;
            if (typeof raw.name === 'string') existing.name = raw.name;
            if (typeof raw.chatMessage === 'string' || raw.chatMessage === null) {
              existing.chatMessage = raw.chatMessage as string | null;
            }
            if (typeof raw.chatSentAtMs === 'number') existing.chatSentAtMs = raw.chatSentAtMs;
            existing.updatedMs = Date.now();
          }
        };

        if (msg.type === 'snapshot' && Array.isArray(msg.players)) {
          for (const pkt of msg.players) {
            if (pkt && typeof pkt === 'object') applyDelta(pkt as Record<string, unknown>);
          }
          return;
        }
        if (msg.type === 'player:upsert' && msg.player && typeof msg.player === 'object') {
          applyDelta(msg.player as Record<string, unknown>);
          return;
        }
        if (msg.type === 'player:move' && msg.delta && typeof msg.delta === 'object') {
          applyDelta(msg.delta as Record<string, unknown>);
          return;
        }
        if (msg.type === 'player:leave' && typeof msg.playerId === 'string') {
          const target = simRef.current.players.find((p) => p.playerId === msg.playerId);
          if (target && msg.playerId !== myPid) {
            target.isHumanControlled = false;
            target.updatedMs = Date.now();
          }
          return;
        }
        if (msg.type === 'player:removed' && typeof msg.playerId === 'string') {
          simRef.current.players = simRef.current.players.filter((p) => p.playerId !== msg.playerId);
          onRemoteUpdateRef.current?.();
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) wsRef.current = null;
        if (cancelled) return;
        setStatus((prev) => ({
          ...prev,
          realtimeConnected: rtdbActiveRef.current,
          realtimeTransport: rtdbActiveRef.current ? 'rtdb' : 'firestore',
        }));
        reconnectTimer = window.setTimeout(connectWs, 2500);
      };
      socket.onerror = () => {
        // handled via onclose reconnect
      };
    };

    connectWs();
    return () => {
      cancelled = true;
      window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [simRef]);

  // Reconcile friend online status + trigger friend online notifications
  const rebuildFriendshipsWithOnline = useCallback(
    (
      rawDocs: Map<string, Record<string, unknown>>,
      players: HumanPlayerState[],
      myUid: string,
    ): FriendEntry[] => {
      const now = Date.now();
      const entries: FriendEntry[] = [];
      let alertCandidate: OnlineFriendAlert | null = null;

      rawDocs.forEach((raw, docId) => {
        const userAUid = String(raw.userAUid || '');
        const userBUid = String(raw.userBUid || '');
        if (!userAUid || !userBUid) return;
        const amA = userAUid === myUid;
        const otherUid = amA ? userBUid : userAUid;
        const otherName = amA ? String(raw.userBName || 'Friend') : String(raw.userAName || 'Friend');
        const otherPlayerId = amA
          ? String(raw.userBPlayerId || '')
          : String(raw.userAPlayerId || '');
        const frStatus = (raw.status as 'pending' | 'accepted') || 'pending';
        const requesterUid = String(raw.requesterUid || userAUid);

        const matchPlayer = players.find(
          (p) => p.ownerUid === otherUid || (otherPlayerId && p.playerId === otherPlayerId),
        );
        const isOnline = Boolean(
          matchPlayer &&
            matchPlayer.isHumanControlled &&
            now - matchPlayer.updatedMs < 30000,
        );

        if (frStatus === 'accepted') {
          const prevOnline = prevFriendOnlineRef.current.get(otherUid);
          if (prevOnline === false && isOnline) {
            alertCandidate = {
              uid: otherUid,
              name: matchPlayer?.name || otherName,
              playerId: matchPlayer?.playerId || otherPlayerId,
              atMs: now,
            };
          }
          prevFriendOnlineRef.current.set(otherUid, isOnline);
        }

        entries.push({
          friendshipId: String(raw.friendshipId || docId),
          otherUid,
          otherName: matchPlayer?.name || otherName,
          otherPlayerId: matchPlayer?.playerId || otherPlayerId,
          status: frStatus,
          requesterUid,
          online: isOnline,
          lastSeenMs: matchPlayer?.updatedMs ?? 0,
        });
      });

      if (alertCandidate) {
        const alert: OnlineFriendAlert = alertCandidate;
        setStatus((prev) => ({ ...prev, onlineFriendAlert: alert }));
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          try {
            new window.Notification('NTNU Ålesund — Friend Online', {
              body: `${alert.name} just hopped into Play Mode on campus!`,
              icon: '/pwa-192x192.png',
            });
          } catch {
            // ignore Notification errors on restricted contexts
          }
        }
      }

      return entries.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.otherName.localeCompare(b.otherName);
      });
    },
    [],
  );

  // 2. Real-time MMORPG World & Collection Listeners (public, login-free)
  useEffect(() => {
    const worldPath = `campus_worlds/${WORLD_DOC_ID}`;
    const unsubWorld = onSnapshot(
      doc(db, 'campus_worlds', WORLD_DOC_ID),
      (snap) => {
        setStatus((prev) => ({ ...prev, connected: true, syncError: null }));
        if (!snap.exists()) {
          worldExistsRef.current = false;
          remoteLeaderIdRef.current = null;
          hydratedInitialWorldRef.current = true;
          return;
        }
        worldExistsRef.current = true;
        const data = snap.data() as {
          simMinuteOfDay?: number;
          dayCount?: number;
          timeScale?: number;
          weather?: WeatherType;
          activeEvent?: CampusEventType;
          hostUid?: string;
          hostName?: string;
          leaderId?: string;
          npcSummary?: string;
          updatedAt?: Timestamp;
        };

        const incomingLeader = data.leaderId || null;
        remoteLeaderIdRef.current = incomingLeader;
        lastRemoteSnapAtRef.current = Date.now();
        const isMeLeader = incomingLeader === clientIdRef.current;

        if (!hydratedInitialWorldRef.current || !isMeLeader) {
          const isFirstJoin = !hydratedInitialWorldRef.current;
          hydratedInitialWorldRef.current = true;
          applyRemoteWorldSummary(simRef.current, data, !isFirstJoin);

          if (typeof data.timeScale === 'number' && data.timeScale !== timeScaleRef.current) {
            onRemoteTimeScaleRef.current?.(data.timeScale);
          }

          if (isFirstJoin && data.updatedAt?.toMillis && (data.timeScale ?? 1) > 0) {
            const lagSec = Math.min(3.0, Math.max(0, (Date.now() - data.updatedAt.toMillis()) / 1000));
            const steps = Math.floor(lagSec / 0.05);
            for (let k = 0; k < steps; k++) {
              stepSimulation(simRef.current, 0.05, 1);
            }
          }

          onRemoteUpdateRef.current?.();
        }

        setStatus((prev) => ({
          ...prev,
          isLeader: isMeLeader,
          hostName: data.hostName ?? null,
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, worldPath);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Sync paused',
          }));
        }
      },
    );

    const buildsQuery = query(
      collection(db, 'campus_builds'),
      where('isPublic', '==', true),
      limit(80),
    );
    const unsubBuilds = onSnapshot(
      buildsQuery,
      (snap) => {
        const list: PlacedBuildItem[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const ts = raw.createdAt as Timestamp | undefined;
            const rawType = String(raw.itemType || 'bench');
            const itemType: BuiltItemType = VALID_BUILT_ITEM_TYPES.has(rawType)
              ? (rawType as BuiltItemType)
              : 'bench';
            return {
              id: String(raw.buildId || d.id),
              itemType,
              x: Number(raw.worldX ?? 0),
              z: Number(raw.worldZ ?? 0),
              rotation: Number(raw.rotation ?? 0),
              builderName: String(raw.builderName || 'Campus Guest'),
              createdMs: ts?.toMillis ? ts.toMillis() : Date.now(),
            };
          })
          .sort((a, b) => a.createdMs - b.createdMs);

        syncBuiltItemsFromRemote(simRef.current, list);
        onRemoteUpdateRef.current?.();
        setStatus((prev) => ({ ...prev, remoteBuilds: list }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_builds');
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Builds listener error',
          }));
        }
      },
    );

    const storiesQuery = query(
      collection(db, 'campus_stories'),
      where('isPublic', '==', true),
      limit(30),
    );
    const unsubStories = onSnapshot(
      storiesQuery,
      (snap) => {
        const list: CampusStoryItem[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const ts = raw.createdAt as Timestamp | undefined;
            return {
              id: String(raw.storyId || d.id),
              category: (raw.category as CampusStoryItem['category']) || 'study',
              npcIds: [],
              npcNames: String(raw.npcNames || 'Campus'),
              textNo: String(raw.textNo || ''),
              textEn: String(raw.textEn || ''),
              simTimeLabel: String(raw.simTimeLabel || '10:00'),
              worldX: Number(raw.worldX ?? 0),
              worldZ: Number(raw.worldZ ?? 0),
              createdMs: ts?.toMillis ? ts.toMillis() : Date.now(),
            };
          })
          .sort((a, b) => b.createdMs - a.createdMs)
          .slice(0, 24);
        setStatus((prev) => ({ ...prev, remoteStories: list }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_stories');
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Stories listener error',
          }));
        }
      },
    );

    const notesQuery = query(
      collection(db, 'campus_notes'),
      where('isPublic', '==', true),
      limit(20),
    );
    const unsubNotes = onSnapshot(
      notesQuery,
      (snap) => {
        const list: CampusNoteItem[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const ts = raw.createdAt as Timestamp | undefined;
            return {
              noteId: String(raw.noteId || d.id),
              authorUid: String(raw.authorUid || ''),
              authorName: String(raw.authorName || 'Campus Guest'),
              targetLandmark: String(raw.targetLandmark || 'Campus'),
              message: String(raw.message || ''),
              createdAtLabel: ts?.toDate
                ? ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Just now',
              _ms: ts?.toMillis ? ts.toMillis() : Date.now(),
            };
          })
          .sort((a, b) => b._ms - a._ms)
          .map(({ _ms: _, ...rest }) => rest);
        setStatus((prev) => ({ ...prev, notes: list }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_notes');
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Notes listener error',
          }));
        }
      },
    );

    const playersQuery = query(
      collection(db, 'campus_players'),
      where('isPublic', '==', true),
      limit(40),
    );
    const unsubPlayers = onSnapshot(
      playersQuery,
      (snap) => {
        const list: HumanPlayerState[] = snap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          const ts = raw.updatedAt as Timestamp | undefined;
          const pid = String(raw.playerId || d.id);
          if (!snap.metadata.hasPendingWrites) {
            createdPlayerIdsRef.current.add(pid);
          }
          return {
            playerId: pid,
            name: String(raw.name || 'Campus Player'),
            gender: (raw.gender as HumanPlayerState['gender']) || 'Non-binary',
            age: Number(raw.age ?? 22),
            birthday: String(raw.birthday || 'May 17, 2004'),
            orientation: (raw.orientation as HumanPlayerState['orientation']) || 'Straight',
            role: String(raw.role || 'Campus Student'),
            roleNo: String(raw.roleNo || 'NTNU-student'),
            lifeGoalEn: String(raw.lifeGoalEn || 'Explore NTNU Ålesund'),
            lifeGoalNo: String(raw.lifeGoalNo || 'Utforske NTNU Ålesund'),
            personality: (() => {
              const pBase = {
                extraversion: Number(raw.extraversion ?? 0.6),
                conscientiousness: Number(raw.conscientiousness ?? 0.6),
                curiosity: Number(raw.curiosity ?? 0.7),
                spontaneity: Number(raw.spontaneity ?? 0.5),
                dramaProneness: Number(raw.dramaProneness ?? 0.3),
              };
              const mbti =
                typeof raw.mbti === 'string' && /^[EI][NS][FT][JP]$/.test(raw.mbti)
                  ? (raw.mbti as MbtiType)
                  : personalityToMbti(pBase);
              return { ...pBase, mbti };
            })(),
            appearance: {
              jacketColor: String(raw.jacketColor || '#2c8e99'),
              pantsColor: String(raw.pantsColor || '#1e293b'),
              hairColor: String(raw.hairColor || '#4a3525'),
              skinColor: String(raw.skinColor || '#f2c9ac'),
              accentColor: String(raw.accentColor || '#f59e0b'),
              fashionStyle: (raw.fashionStyle as HumanPlayerState['appearance']['fashionStyle']) || 'nordic_chic',
              hairStyle: (raw.hairStyle as HumanPlayerState['appearance']['hairStyle']) || 'short',
              hasBackpack: Boolean(raw.hasBackpack),
              hasBeanie: Boolean(raw.hasBeanie),
              hasScarf: Boolean(raw.hasScarf),
              hasSkirt: Boolean(raw.hasSkirt),
              heightScale: Number(raw.heightScale ?? 1.0),
            },
            outfitId: raw.outfitId ? String(raw.outfitId) : undefined,
            hasConfiguredLooks: typeof raw.hasConfiguredLooks === 'boolean' ? raw.hasConfiguredLooks : true,
            hasConfiguredDiary: typeof raw.hasConfiguredDiary === 'boolean' ? raw.hasConfiguredDiary : true,
            godModeUnlocked: Boolean(raw.godModeUnlocked),
            godModeActive: Boolean(raw.godModeActive),
            isHumanControlled: Boolean(raw.isHumanControlled),
            ownerUid: String(raw.ownerUid || 'guest'),
            activeSessionId: raw.activeSessionId ? String(raw.activeSessionId) : undefined,
            x: Number(raw.x ?? 4),
            z: Number(raw.z ?? 34),
            vx: 0,
            vz: 0,
            facing: Number(raw.facing ?? 0),
            jumpY: 0,
            jumpVy: 0,
            walkDist: 0,
            activity: (raw.activity as HumanPlayerState['activity']) || 'walking',
            activityTargetId: raw.activityTargetId ? String(raw.activityTargetId) : null,
            activityTimer: 0,
            carSpeed: 0,
            needs: {
              hunger: Number(raw.hunger ?? DEFAULT_PLAYER_NEEDS.hunger),
              energy: Number(raw.energy ?? DEFAULT_PLAYER_NEEDS.energy),
              caffeine: Number(raw.caffeine ?? DEFAULT_PLAYER_NEEDS.caffeine),
              social: Number(raw.social ?? DEFAULT_PLAYER_NEEDS.social),
              fun: Number(raw.fun ?? DEFAULT_PLAYER_NEEDS.fun),
              knowledge: Number(raw.knowledge ?? DEFAULT_PLAYER_NEEDS.knowledge),
              nature: Number(raw.nature ?? DEFAULT_PLAYER_NEEDS.nature),
            },
            mood: (raw.mood as MoodType) || 'Lykkelig',
            relationshipStatus: (raw.relationshipStatus as RelationshipStatus) || 'Single',
            partnerId: raw.partnerId ? String(raw.partnerId) : null,
            partnerName: raw.partnerName ? String(raw.partnerName) : null,
            relationships: {},
            chatMessage: raw.chatMessage ? String(raw.chatMessage) : null,
            chatSentAtMs: Number(raw.chatSentAtMs ?? 0),
            arrivalProgress: Number(raw.arrivalProgress ?? 1),
            arrivalCarX: Number(raw.x ?? 4),
            arrivalCarZ: Number(raw.z ?? 34),
            arrivalCarAngle: 0,
            thoughtNo: typeof raw.thoughtNo === 'string' && raw.thoughtNo ? raw.thoughtNo : 'Utforsker campus!',
            thoughtEn: typeof raw.thoughtEn === 'string' && raw.thoughtEn ? raw.thoughtEn : 'Exploring campus!',
            speechNo: typeof raw.speechNo === 'string' && raw.speechNo ? raw.speechNo : null,
            speechEn: typeof raw.speechEn === 'string' && raw.speechEn ? raw.speechEn : null,
            speechTimer: 0,
            targetX: Number(raw.x ?? 4),
            targetZ: Number(raw.z ?? 34),
            waypoints: [],
            stateTimer: 2,
            updatedMs: ts?.toMillis ? ts.toMillis() : Date.now(),
          };
        });

        remotePlayersRef.current = list;
        mergeRemotePlayers(simRef.current, list, localPlayerIdRef.current);

        // A successful admin delete removes our doc from the query but the
        // merge keeps the local avatar alive, so verify a missing own doc.
        const activePid = localPlayerIdRef.current;
        if (
          activePid &&
          playModeActiveRef.current &&
          createdPlayerIdsRef.current.has(activePid) &&
          !list.some((p) => p.playerId === activePid) &&
          !localRemovalCheckRef.current.has(activePid)
        ) {
          localRemovalCheckRef.current.add(activePid);
          const safeId = activePid.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
          void getDoc(doc(db, 'campus_players', safeId))
            .then((snap) => {
              if (snap.exists()) {
                localRemovalCheckRef.current.delete(activePid);
                return;
              }
              createdPlayerIdsRef.current.delete(activePid);
              createdPlayerIdsRef.current.delete(safeId);
              claimedSessionPlayerIdsRef.current.delete(safeId);
              if (localPlayerIdRef.current === activePid && playModeActiveRef.current) {
                onPlayerKickedRef.current?.(
                  'Your campus character was removed by an administrator.',
                );
              }
            })
            .catch(() => {
              localRemovalCheckRef.current.delete(activePid);
            });
        }

        // Check Single-Session Lockout if another device took control of our character
        const currentUid = auth.currentUser?.uid || null;
        if (currentUid && activePid && playModeActiveRef.current) {
          const mineRemote = list.find(
            (p) => p.playerId === activePid && p.ownerUid === currentUid,
          );
          if (
            mineRemote &&
            claimedSessionPlayerIdsRef.current.has(mineRemote.playerId) &&
            mineRemote.isHumanControlled &&
            mineRemote.activeSessionId &&
            mineRemote.activeSessionId !== clientIdRef.current
          ) {
            onSessionTakenOverRef.current?.(mineRemote.name);
          }
        }

        // Auto-load account-wide character when signed in across devices
        if (
          currentUid &&
          !auth.currentUser?.isAnonymous &&
          !activePid &&
          hydratedAccountUidRef.current !== currentUid
        ) {
          const accountChar = list.find((p) => p.ownerUid === currentUid);
          if (accountChar) {
            hydratedAccountUidRef.current = currentUid;
            onAccountPlayerLoadedRef.current?.(accountChar);
          }
        }

        onRemoteUpdateRef.current?.();
        setStatus((prev) => ({ ...prev, remotePlayers: list }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_players');
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Players listener error',
          }));
        }
      },
    );

    const chatsQuery = query(
      collection(db, 'campus_chats'),
      where('isPublic', '==', true),
      limit(35),
    );
    const unsubChats = onSnapshot(
      chatsQuery,
      (snap) => {
        const sessionStart = chatSessionStartRef.current;
        const list: HumanChatEntry[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const ts = raw.createdAt as Timestamp | undefined;
            return {
              chatId: String(raw.chatId || d.id),
              playerId: String(raw.playerId || ''),
              senderName: String(raw.senderName || 'Player'),
              message: String(raw.message || ''),
              audioDataUrl: typeof raw.audioData === 'string' ? raw.audioData : null,
              audioDurationMs: typeof raw.audioDurationMs === 'number' ? raw.audioDurationMs : undefined,
              worldX: Number(raw.worldX ?? 0),
              worldZ: Number(raw.worldZ ?? 0),
              createdMs: ts?.toMillis ? ts.toMillis() : Date.now(),
            };
          })
          .filter((c) => sessionChatIdsRef.current.has(c.chatId) || c.createdMs >= sessionStart)
          .sort((a, b) => b.createdMs - a.createdMs)
          .slice(0, 25);
        setStatus((prev) => ({ ...prev, chats: list }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_chats');
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Chats listener error',
          }));
        }
      },
    );

    return () => {
      unsubWorld();
      unsubBuilds();
      unsubStories();
      unsubNotes();
      unsubPlayers();
      unsubChats();
    };
  }, [simRef]);

  // 3. Account-wide auto-hydration & guest-to-account upgrade when user signs in
  useEffect(() => {
    const uid = status.user && !status.user.isAnonymous ? status.user.uid : null;
    if (!uid || hydratedAccountUidRef.current === uid) return;

    const existingAccountChar = status.remotePlayers.find((p) => p.ownerUid === uid);
    if (!localPlayerId) {
      if (existingAccountChar) {
        hydratedAccountUidRef.current = uid;
        onAccountPlayerLoadedRef.current?.(existingAccountChar);
      }
      return;
    }

    // If user started Play Mode as a guest and then signed in, seamlessly migrate ownership
    const currentLocal = simRef.current.players.find((p) => p.playerId === localPlayerId);
    if (currentLocal && currentLocal.ownerUid === 'guest') {
      hydratedAccountUidRef.current = uid;
      // The guest doc is no longer ours once the account is active; retire it
      // before any queued checkpoint can recreate it under the old id.
      retireGuestPlayerDoc(currentLocal, localPlayerId);
      if (existingAccountChar) {
        localPlayerIdRef.current = existingAccountChar.playerId;
        onAccountPlayerLoadedRef.current?.(existingAccountChar);
      } else {
        const nextPlayerId = `pl_acct_${uid.slice(0, 12)}`;
        const migrated: HumanPlayerState = {
          ...currentLocal,
          playerId: nextPlayerId,
          ownerUid: uid,
          activeSessionId: clientIdRef.current,
          updatedMs: Date.now(),
        };
        simRef.current.players = [
          ...simRef.current.players.filter(
            (p) => p.playerId !== localPlayerId && p.playerId !== nextPlayerId,
          ),
          migrated,
        ];
        localPlayerIdRef.current = nextPlayerId;
        void publishPlayerFnRef.current?.(migrated, true);
        onAccountPlayerLoadedRef.current?.(migrated);
      }
    }
  }, [localPlayerId, retireGuestPlayerDoc, simRef, status.remotePlayers, status.user]);

  // 4. Signed-in Friendships & Direct Inbox Listeners
  useEffect(() => {
    const uid = status.user && !status.user.isAnonymous ? status.user.uid : null;
    if (!uid) {
      prevFriendOnlineRef.current.clear();
      setStatus((prev) => ({ ...prev, friendships: [], inbox: [], onlineFriendAlert: null }));
      return;
    }

    const frMapA = new Map<string, Record<string, unknown>>();
    const frMapB = new Map<string, Record<string, unknown>>();
    const syncFriendsState = () => {
      const merged = new Map<string, Record<string, unknown>>([...frMapA, ...frMapB]);
      const list = rebuildFriendshipsWithOnline(merged, remotePlayersRef.current, uid);
      setStatus((prev) => ({ ...prev, friendships: list }));
    };

    const unsubFrA = onSnapshot(
      query(collection(db, 'campus_friendships'), where('userAUid', '==', uid), limit(40)),
      (snap) => {
        frMapA.clear();
        snap.docs.forEach((d) => frMapA.set(d.id, d.data() as Record<string, unknown>));
        syncFriendsState();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_friendships');
        } catch {
          // non-fatal
        }
      },
    );

    const unsubFrB = onSnapshot(
      query(collection(db, 'campus_friendships'), where('userBUid', '==', uid), limit(40)),
      (snap) => {
        frMapB.clear();
        snap.docs.forEach((d) => frMapB.set(d.id, d.data() as Record<string, unknown>));
        syncFriendsState();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_friendships');
        } catch {
          // non-fatal
        }
      },
    );

    const inboxRecMap = new Map<string, InboxMessage>();
    const inboxSentMap = new Map<string, InboxMessage>();
    const parseInboxDoc = (d: { id: string; data: () => Record<string, unknown> }): InboxMessage => {
      const raw = d.data();
      const ts = raw.createdAt as Timestamp | undefined;
      return {
        messageId: String(raw.messageId || d.id),
        senderUid: String(raw.senderUid || ''),
        senderName: String(raw.senderName || 'Player'),
        recipientUid: String(raw.recipientUid || ''),
        message: String(raw.message || ''),
        read: Boolean(raw.read),
        createdAtLabel: ts?.toDate
          ? ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : 'Just now',
        createdMs: ts?.toMillis ? ts.toMillis() : Date.now(),
      };
    };
    const syncInboxState = () => {
      const merged = new Map<string, InboxMessage>([...inboxSentMap, ...inboxRecMap]);
      const list = Array.from(merged.values()).sort((a, b) => b.createdMs - a.createdMs);
      setStatus((prev) => ({ ...prev, inbox: list }));
    };

    const unsubInboxRec = onSnapshot(
      query(collection(db, 'campus_inbox'), where('recipientUid', '==', uid), limit(40)),
      (snap) => {
        inboxRecMap.clear();
        snap.docs.forEach((d) =>
          inboxRecMap.set(d.id, parseInboxDoc(d as { id: string; data: () => Record<string, unknown> })),
        );
        syncInboxState();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_inbox');
        } catch {
          // non-fatal
        }
      },
    );

    const unsubInboxSent = onSnapshot(
      query(collection(db, 'campus_inbox'), where('senderUid', '==', uid), limit(30)),
      (snap) => {
        inboxSentMap.clear();
        snap.docs.forEach((d) =>
          inboxSentMap.set(d.id, parseInboxDoc(d as { id: string; data: () => Record<string, unknown> })),
        );
        syncInboxState();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'campus_inbox');
        } catch {
          // non-fatal
        }
      },
    );

    return () => {
      unsubFrA();
      unsubFrB();
      unsubInboxRec();
      unsubInboxSent();
    };
  }, [rebuildFriendshipsWithOnline, status.user]);

  // Also refresh online badges on friendships whenever remotePlayers ticks
  useEffect(() => {
    const uid = status.user && !status.user.isAnonymous ? status.user.uid : null;
    if (!uid || status.friendships.length === 0) return;
    const now = Date.now();
    let changed = false;
    let alertCandidate: OnlineFriendAlert | null = null;
    const nextList = status.friendships.map((f) => {
      const matchPlayer = status.remotePlayers.find(
        (p) => p.ownerUid === f.otherUid || (f.otherPlayerId && p.playerId === f.otherPlayerId),
      );
      const nextOnline = Boolean(
        matchPlayer && matchPlayer.isHumanControlled && now - matchPlayer.updatedMs < 30000,
      );
      if (nextOnline !== f.online) changed = true;
      if (f.status === 'accepted') {
        const prevOnline = prevFriendOnlineRef.current.get(f.otherUid);
        if (prevOnline === false && nextOnline) {
          alertCandidate = {
            uid: f.otherUid,
            name: matchPlayer?.name || f.otherName,
            playerId: matchPlayer?.playerId || f.otherPlayerId,
            atMs: now,
          };
        }
        prevFriendOnlineRef.current.set(f.otherUid, nextOnline);
      }
      return {
        ...f,
        otherName: matchPlayer?.name || f.otherName,
        otherPlayerId: matchPlayer?.playerId || f.otherPlayerId,
        online: nextOnline,
        lastSeenMs: matchPlayer?.updatedMs ?? f.lastSeenMs,
      };
    });

    if (changed || alertCandidate) {
      if (
        alertCandidate &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        const al: OnlineFriendAlert = alertCandidate;
        try {
          new window.Notification('NTNU Ålesund — Friend Online', {
            body: `${al.name} is now in Play Mode!`,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // ignore
        }
      }
      setStatus((prev) => ({
        ...prev,
        friendships: nextList,
        onlineFriendAlert: alertCandidate || prev.onlineFriendAlert,
      }));
    }
  }, [status.friendships, status.remotePlayers, status.user]);

  const signInHost = useCallback(async () => {
    setStatus((prev) => ({ ...prev, syncError: null }));
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        syncError: err instanceof Error ? err.message : 'Google sign-in cancelled',
      }));
    }
  }, []);

  const signInApple = useCallback(async () => {
    setStatus((prev) => ({ ...prev, syncError: null }));
    try {
      await signInWithPopup(auth, appleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg =
        code === 'auth/operation-not-allowed'
          ? 'Apple Sign-In needs to be enabled in Firebase Console (Authentication → Sign-in method → Apple).'
          : err instanceof Error
            ? err.message
            : 'Apple sign-in cancelled';
      setStatus((prev) => ({
        ...prev,
        syncError: msg,
      }));
    }
  }, []);

  const resolveEmailFromIdentifier = useCallback(async (identifier: string): Promise<string> => {
    const clean = identifier.trim();
    if (!clean) throw new Error('Enter a username or email address.');
    if (clean.includes('@')) return clean.toLowerCase();
    const uname = clean.toLowerCase().replace(/[^a-z0-9_\-]/g, '');
    if (uname.length < 3 || uname.length > 32) {
      throw new Error('Usernames are 3–32 letters/numbers/underscores.');
    }
    const snap = await getDoc(doc(db, 'campus_usernames', uname));
    if (!snap.exists()) {
      throw new Error(`No campus account found for "@${uname}".`);
    }
    const data = snap.data() as { email?: string };
    if (!data?.email) throw new Error('Username record is missing an email.');
    return data.email;
  }, []);

  const signUpWithPassword = useCallback(
    async (opts: { username: string; email: string; password: string; displayName?: string }) => {
      setStatus((prev) => ({ ...prev, syncError: null }));
      const uname = opts.username.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '');
      const email = opts.email.trim().toLowerCase();
      if (uname.length < 3 || uname.length > 32) {
        throw new Error('Username must be 3–32 characters (letters, numbers, _ or -).');
      }
      if (!email.includes('@')) {
        throw new Error('Please enter a valid email address.');
      }
      if (opts.password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }

      const unameRef = doc(db, 'campus_usernames', uname);
      const existingUname = await getDoc(unameRef);
      if (existingUname.exists()) {
        throw new Error(`Username "@${uname}" is already taken.`);
      }

      const cred = await createUserWithEmailAndPassword(auth, email, opts.password);
      const disp = (opts.displayName?.trim() || uname).slice(0, 48);
      await updateProfile(cred.user, { displayName: disp });
      await setDoc(unameRef, {
        username: uname,
        email,
        ownerUid: cred.user.uid,
        displayName: disp,
        createdAt: serverTimestamp(),
      });
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // optional email verification delivery
      }
      setStatus((prev) => ({
        ...prev,
        user: cred.user,
        isAdmin: isAdminUser(cred.user, promotedAdminUidsRef.current),
      }));
      return cred.user;
    },
    [],
  );

  const signInWithPassword = useCallback(
    async (identifier: string, password: string) => {
      setStatus((prev) => ({ ...prev, syncError: null }));
      const email = await resolveEmailFromIdentifier(identifier);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      setStatus((prev) => ({
        ...prev,
        user: cred.user,
        isAdmin: isAdminUser(cred.user, promotedAdminUidsRef.current),
      }));
      return cred.user;
    },
    [resolveEmailFromIdentifier],
  );

  const resetPasswordByIdentifier = useCallback(
    async (identifier: string) => {
      setStatus((prev) => ({ ...prev, syncError: null }));
      const email = await resolveEmailFromIdentifier(identifier);
      await sendPasswordResetEmail(auth, email);
      return email;
    },
    [resolveEmailFromIdentifier],
  );

  const resendVerificationEmail = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in first.');
    await sendEmailVerification(user);
    return true;
  }, []);

  const refreshAuthUser = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return false;
    await user.reload();
    const verified = isAdminUser(auth.currentUser, promotedAdminUidsRef.current);
    setStatus((prev) => ({
      ...prev,
      user: auth.currentUser,
      isAdmin: verified,
    }));
    return verified;
  }, []);

  const signOutHost = useCallback(async () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'player:leave' }));
    }
    resetChatSessionStart();
    await signOut(auth);
  }, [resetChatSessionStart]);

  const clearSyncError = useCallback(() => {
    setStatus((prev) => ({ ...prev, syncError: null }));
  }, []);

  const dismissBanNotice = useCallback(() => {
    setStatus((prev) => ({ ...prev, banNotice: null }));
  }, []);

  const dismissFriendAlert = useCallback(() => {
    setStatus((prev) => ({ ...prev, onlineFriendAlert: null }));
  }, []);

  const getActor = () => {
    const user = auth.currentUser;
    return {
      uid: user ? user.uid : 'guest',
      name: (user?.displayName || 'Campus Guest').slice(0, 48),
    };
  };

  // Broadcast complete MMORPG world state
  const broadcastWorldSnapshot = useCallback(
    async (force = false, overrideTimeScale?: number) => {
      const now = Date.now();
      const myId = clientIdRef.current;
      const leaderIsFree =
        !worldExistsRef.current ||
        !remoteLeaderIdRef.current ||
        remoteLeaderIdRef.current === myId ||
        now - lastRemoteSnapAtRef.current > 4500;

      if (!force && !leaderIsFree) return;
      if (!force && writeInFlightRef.current) return;

      const minGap = timeScaleRef.current === 0 ? 4000 : 1400;
      if (!force && now - lastBroadcastMsRef.current < minGap) return;

      lastBroadcastMsRef.current = now;
      writeInFlightRef.current = true;
      remoteLeaderIdRef.current = myId;

      const sim = simRef.current;
      const busOccupancyTotal = Math.max(
        0,
        Math.min(120, sim.buses.reduce((acc, b) => acc + b.passengerIds.length, 0)),
      );
      const populationCount = Math.max(1, Math.min(200, sim.npcs.length || 1));
      const simMinute = Number.isFinite(sim.simMinuteOfDay)
        ? Math.max(0, Math.min(1440, Math.round(sim.simMinuteOfDay * 10) / 10))
        : 600;
      const dayCount = Number.isFinite(sim.dayCount)
        ? Math.max(1, Math.min(1000000, Math.round(sim.dayCount)))
        : 1;
      const actor = getActor();
      const npcSummary = serializeWorldSummary(sim);
      const effectiveScale = Math.max(
        0,
        Math.min(4, overrideTimeScale !== undefined ? overrideTimeScale : timeScaleRef.current),
      );
      const worldPath = `campus_worlds/${WORLD_DOC_ID}`;
      const worldDocRef = doc(db, 'campus_worlds', WORLD_DOC_ID);
      let attemptedCreate = false;

      if (rtdb && rtdbActiveRef.current && now - lastRtdbWorldSendMsRef.current >= 350) {
        lastRtdbWorldSendMsRef.current = now;
        try {
          ignoreRtdbFailure(rtdbSet(rtdbRef(rtdb, 'campus_world_rtdb'), {
            simMinuteOfDay: simMinute,
            dayCount,
            timeScale: effectiveScale,
            weather: sim.weather,
            activeEvent: sim.activeEvent,
            populationCount,
            busOccupancyTotal,
            hostName: actor.name,
            leaderId: myId,
            npcSummary,
            updatedMs: now,
          }));
        } catch {
          // non-fatal
        }
      }

      try {
        if (!worldExistsRef.current) {
          const snap = await getDoc(worldDocRef);
          if (snap.exists()) {
            worldExistsRef.current = true;
          }
        }

        if (!worldExistsRef.current) {
          attemptedCreate = true;
          await setDoc(worldDocRef, {
            worldId: WORLD_DOC_ID,
            isPublic: true,
            simMinuteOfDay: simMinute,
            dayCount,
            timeScale: effectiveScale,
            weather: sim.weather,
            activeEvent: sim.activeEvent,
            populationCount,
            busOccupancyTotal,
            hostUid: actor.uid,
            hostName: actor.name,
            leaderId: myId,
            npcSummary,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          worldExistsRef.current = true;
        } else {
          await updateDoc(worldDocRef, {
            simMinuteOfDay: simMinute,
            dayCount,
            timeScale: effectiveScale,
            weather: sim.weather,
            activeEvent: sim.activeEvent,
            populationCount,
            busOccupancyTotal,
            hostUid: actor.uid,
            hostName: actor.name,
            leaderId: myId,
            npcSummary,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        try {
          handleFirestoreError(
            err,
            attemptedCreate ? OperationType.CREATE : OperationType.UPDATE,
            worldPath,
          );
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'World sync failed',
          }));
        }
      } finally {
        writeInFlightRef.current = false;
      }
    },
    [simRef],
  );

  const publishBuildItem = useCallback(async (item: PlacedBuildItem) => {
    const safeId = item.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    const path = `campus_builds/${safeId}`;
    const actor = getActor();
    try {
      await setDoc(doc(db, 'campus_builds', safeId), {
        buildId: safeId,
        isPublic: true,
        itemType: item.itemType,
        worldX: Math.max(-125, Math.min(125, item.x)),
        worldZ: Math.max(-125, Math.min(125, item.z)),
        rotation: Math.max(-6.3, Math.min(6.3, item.rotation)),
        builderUid: actor.uid,
        builderName: actor.name,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch (wrapped) {
        setStatus((prev) => ({
          ...prev,
          syncError: wrapped instanceof Error ? wrapped.message : 'Build sync failed',
        }));
      }
    }
  }, []);

  const updateBuildItemPosition = useCallback(
    async (buildId: string, x: number, z: number, rotation = 0) => {
      const safeId = buildId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      const path = `campus_builds/${safeId}`;
      try {
        await updateDoc(doc(db, 'campus_builds', safeId), {
          worldX: Math.max(-125, Math.min(125, x)),
          worldZ: Math.max(-125, Math.min(125, z)),
          rotation: Math.max(-6.3, Math.min(6.3, rotation)),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Move build sync failed',
          }));
        }
      }
    },
    [],
  );

  const deleteBuildItem = useCallback(async (buildId: string) => {
    const safeId = buildId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    const path = `campus_builds/${safeId}`;
    try {
      await deleteDoc(doc(db, 'campus_builds', safeId));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (wrapped) {
        setStatus((prev) => ({
          ...prev,
          syncError: wrapped instanceof Error ? wrapped.message : 'Build delete failed',
        }));
      }
    }
  }, []);

  const publishStory = useCallback(async (story: CampusStoryItem) => {
    const safeId = story.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    if (publishedStoryIdsRef.current.has(safeId)) return;
    publishedStoryIdsRef.current.add(safeId);

    const path = `campus_stories/${safeId}`;
    const actor = getActor();
    try {
      const storyRef = doc(db, 'campus_stories', safeId);
      const existingSnap = await getDoc(storyRef);
      if (existingSnap.exists()) return;

      await setDoc(storyRef, {
        storyId: safeId,
        isPublic: true,
        authorUid: actor.uid,
        authorName: actor.name,
        category: story.category,
        npcNames: story.npcNames.slice(0, 100),
        textNo: story.textNo.slice(0, 220),
        textEn: story.textEn.slice(0, 220),
        simTimeLabel: story.simTimeLabel.slice(0, 20),
        worldX: Math.max(-250, Math.min(250, story.worldX)),
        worldZ: Math.max(-250, Math.min(250, story.worldZ)),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      // Allow the next sync tick to retry a story that failed on a flaky network.
      publishedStoryIdsRef.current.delete(safeId);
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch (wrapped) {
        setStatus((prev) => ({
          ...prev,
          syncError: wrapped instanceof Error ? wrapped.message : 'Story sync failed',
        }));
      }
    }
  }, []);

  const postLandmarkNote = useCallback(async (targetLandmark: string, message: string) => {
    const trimmed = message.trim();
    if (!trimmed) return false;

    const noteId = `note_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const path = `campus_notes/${noteId}`;
    const actor = getActor();
    try {
      await setDoc(doc(db, 'campus_notes', noteId), {
        noteId,
        isPublic: true,
        authorUid: actor.uid,
        authorName: actor.name,
        targetLandmark: targetLandmark.slice(0, 60),
        message: trimmed.slice(0, 240),
        createdAt: serverTimestamp(),
      });
      return true;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch (wrapped) {
        setStatus((prev) => ({
          ...prev,
          syncError: wrapped instanceof Error ? wrapped.message : 'Note failed',
        }));
      }
      return false;
    }
  }, []);

  const publishOrUpdatePlayer = useCallback(
    async (player: HumanPlayerState, includeProfileFields = false) => {
      const safeId = player.playerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      if (retiredGuestPlayerIdsRef.current.has(safeId)) {
        playerWriteInFlightRef.current.delete(safeId);
        pendingPlayerWriteRef.current.delete(safeId);
        return;
      }
      if (playerWriteInFlightRef.current.has(safeId)) {
        const prevPending = pendingPlayerWriteRef.current.get(safeId);
        pendingPlayerWriteRef.current.set(safeId, {
          player,
          includeProfileFields: includeProfileFields || Boolean(prevPending?.includeProfileFields),
        });
        return;
      }

      playerWriteInFlightRef.current.add(safeId);
      const path = `campus_players/${safeId}`;
      const actor = getActor();
      const docRef = doc(db, 'campus_players', safeId);

      const clampCoord = (n: number) =>
        Number.isFinite(n) ? Math.round(Math.max(-130, Math.min(130, n)) * 100) / 100 : 0;
      const clampUnit = (n: number) =>
        Number.isFinite(n) ? Math.round(Math.max(0, Math.min(1, n)) * 100) / 100 : 0.5;
      const clampNeed = (n: number | undefined, fallback: number) => {
        const val = n ?? fallback;
        return Number.isFinite(val) ? Math.round(Math.max(0, Math.min(100, val)) * 10) / 10 : fallback;
      };
      const safeFacing = Number.isFinite(player.facing)
        ? Math.max(-7, Math.min(7, Math.round(player.facing * 100) / 100))
        : 0;
      const sessionId = player.isHumanControlled
        ? clientIdRef.current
        : (player.activeSessionId || '').slice(0, 64);

      if (player.isHumanControlled) {
        player.activeSessionId = clientIdRef.current;
      }

      const needs = player.needs || DEFAULT_PLAYER_NEEDS;

      const profileFields = {
        name: (player.name.trim() || 'Campus Player').slice(0, 48),
        gender: player.gender,
        age: Number.isFinite(player.age) ? Math.max(18, Math.min(99, Math.round(player.age))) : 22,
        birthday: (player.birthday.trim() || 'May 17, 2004').slice(0, 32),
        orientation: player.orientation,
        role: (player.role.trim() || 'Campus Student').slice(0, 60),
        roleNo: (player.roleNo.trim() || 'NTNU-student').slice(0, 60),
        lifeGoalEn: (player.lifeGoalEn.trim() || 'Explore NTNU Ålesund').slice(0, 120),
        lifeGoalNo: (player.lifeGoalNo.trim() || 'Utforske NTNU Ålesund').slice(0, 120),
        jacketColor: (player.appearance.jacketColor || '#2c8e99').slice(0, 16),
        pantsColor: (player.appearance.pantsColor || '#1e293b').slice(0, 16),
        hairColor: (player.appearance.hairColor || '#4a3525').slice(0, 16),
        skinColor: (player.appearance.skinColor || '#f2c9ac').slice(0, 16),
        accentColor: (player.appearance.accentColor || '#f59e0b').slice(0, 16),
        fashionStyle: player.appearance.fashionStyle,
        hairStyle: player.appearance.hairStyle,
        hasBackpack: Boolean(player.appearance.hasBackpack),
        hasBeanie: Boolean(player.appearance.hasBeanie),
        hasScarf: Boolean(player.appearance.hasScarf),
        hasSkirt: Boolean(player.appearance.hasSkirt),
        heightScale: Number.isFinite(player.appearance.heightScale)
          ? Math.max(0.8, Math.min(1.25, player.appearance.heightScale))
          : 1.0,
        extraversion: clampUnit(player.personality.extraversion),
        conscientiousness: clampUnit(player.personality.conscientiousness),
        curiosity: clampUnit(player.personality.curiosity),
        spontaneity: clampUnit(player.personality.spontaneity),
        dramaProneness: clampUnit(player.personality.dramaProneness),
        mbti: (player.personality.mbti || personalityToMbti(player.personality)) as MbtiType,
      };

      // Push immediate real-time frame to Firebase RTDB + WebSocket relay
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'player:upsert',
            player: {
              ...player,
              activeSessionId: sessionId,
            },
          }),
        );
      }
      if (rtdb && rtdbActiveRef.current) {
        try {
          const rRef = rtdbRef(rtdb, `campus_players_rtdb/${safeId}`);
          ignoreRtdbFailure(rtdbSet(rRef, {
            playerId: safeId,
            ownerUid: player.ownerUid || actor.uid,
            isHumanControlled: player.isHumanControlled,
            x: clampCoord(player.x),
            z: clampCoord(player.z),
            facing: safeFacing,
            jumpY: Math.round((player.jumpY || 0) * 100) / 100,
            carSpeed: Math.round((player.carSpeed || 0) * 100) / 100,
            activity: player.activity,
            activityTargetId: player.activityTargetId || null,
            godModeActive: Boolean(player.godModeActive),
            isFlying: Boolean(player.isFlying),
            mood: player.mood || 'Lykkelig',
            thoughtNo: (player.thoughtNo || '').slice(0, 120),
            thoughtEn: (player.thoughtEn || '').slice(0, 120),
            chatMessage: player.chatMessage || null,
            chatSentAtMs: player.chatSentAtMs || 0,
            updatedMs: Date.now(),
          }));
          if (player.isHumanControlled) {
            ignoreRtdbFailure(rtdbOnDisconnect(rRef).update({ isHumanControlled: false, activity: 'npc_takeover' }));
          }
        } catch {
          // optional RTDB best-effort
        }
      }

      let attemptedCreate = false;
      const computedMood = player.mood || evaluateMood(player);
      try {
        let exists = createdPlayerIdsRef.current.has(safeId);
        if (!exists) {
          const snap = await getDoc(docRef);
          exists = snap.exists();
          if (exists) createdPlayerIdsRef.current.add(safeId);
        }

        if (!exists) {
          attemptedCreate = true;
          await setDoc(docRef, {
            playerId: safeId,
            isPublic: true,
            ownerUid: actor.uid,
            isHumanControlled: player.isHumanControlled,
            ...profileFields,
            outfitId: (player.outfitId || '').slice(0, 48),
            activeSessionId: sessionId,
            hunger: clampNeed(needs.hunger, 78),
            energy: clampNeed(needs.energy, 84),
            caffeine: clampNeed(needs.caffeine, 68),
            social: clampNeed(needs.social, 74),
            fun: clampNeed(needs.fun, 80),
            knowledge: clampNeed(needs.knowledge, 72),
            nature: clampNeed(needs.nature, 76),
            mood: computedMood,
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
            facing: safeFacing,
            activity: player.activity,
            activityTargetId: (player.activityTargetId || '').slice(0, 80),
            chatMessage: (player.chatMessage || '').slice(0, 160),
            chatSentAtMs: Number.isFinite(player.chatSentAtMs) ? Math.max(0, player.chatSentAtMs) : 0,
            arrivalProgress: clampUnit(player.arrivalProgress),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdPlayerIdsRef.current.add(safeId);
        } else {
          await updateDoc(docRef, {
            isHumanControlled: player.isHumanControlled,
            ...(includeProfileFields ? profileFields : {}),
            outfitId: (player.outfitId || '').slice(0, 48),
            activeSessionId: sessionId,
            hunger: clampNeed(needs.hunger, 78),
            energy: clampNeed(needs.energy, 84),
            caffeine: clampNeed(needs.caffeine, 68),
            social: clampNeed(needs.social, 74),
            fun: clampNeed(needs.fun, 80),
            knowledge: clampNeed(needs.knowledge, 72),
            nature: clampNeed(needs.nature, 76),
            mood: computedMood,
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
            facing: safeFacing,
            activity: player.activity,
            activityTargetId: (player.activityTargetId || '').slice(0, 80),
            chatMessage: (player.chatMessage || '').slice(0, 160),
            chatSentAtMs: Number.isFinite(player.chatSentAtMs) ? Math.max(0, player.chatSentAtMs) : 0,
            arrivalProgress: clampUnit(player.arrivalProgress),
            updatedAt: serverTimestamp(),
          });
        }
        if (player.isHumanControlled) {
          claimedSessionPlayerIdsRef.current.add(safeId);
        } else {
          claimedSessionPlayerIdsRef.current.delete(safeId);
        }
      } catch (err) {
        if (attemptedCreate) {
          createdPlayerIdsRef.current.delete(safeId);
        }
        try {
          handleFirestoreError(
            err,
            attemptedCreate ? OperationType.CREATE : OperationType.UPDATE,
            path,
          );
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Player sync failed',
          }));
        }
      } finally {
        if (retiredGuestPlayerIdsRef.current.has(safeId)) {
          void deleteDoc(doc(db, 'campus_players', safeId)).catch(() => {
            // A write that was already in flight must not resurrect the guest doc.
          });
        }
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

  useEffect(() => {
    publishPlayerFnRef.current = publishOrUpdatePlayer;
  }, [publishOrUpdatePlayer]);

  // Smooth 20Hz RTDB / WebSocket movement stream + durable Firestore checkpoints
  const syncLocalPlayerThrottle = useCallback(() => {
    const pid = localPlayerIdRef.current;
    if (!pid) return;
    const localPlayer = simRef.current.players.find((p) => p.playerId === pid);
    if (!localPlayer) return;

    const now = Date.now();
    lastPlayerSyncMsRef.current = now;

    if (rtdb && rtdbActiveRef.current && now - lastRtdbPlayerSendMsRef.current >= 55) {
      lastRtdbPlayerSendMsRef.current = now;
      const safeId = pid.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      try {
        ignoreRtdbFailure(rtdbUpdate(rtdbRef(rtdb, `campus_players_rtdb/${safeId}`), {
          playerId: safeId,
          ownerUid: localPlayer.ownerUid || getActor().uid,
          x: Math.round(Math.max(-130, Math.min(130, localPlayer.x)) * 100) / 100,
          z: Math.round(Math.max(-130, Math.min(130, localPlayer.z)) * 100) / 100,
          facing: Math.round(localPlayer.facing * 100) / 100,
          jumpY: Math.round((localPlayer.jumpY || 0) * 100) / 100,
          carSpeed: Math.round((localPlayer.carSpeed || 0) * 100) / 100,
          activity: localPlayer.activity,
          activityTargetId: localPlayer.activityTargetId || null,
          godModeActive: Boolean(localPlayer.godModeActive),
          isFlying: Boolean(localPlayer.isFlying),
          mood: localPlayer.mood || 'Lykkelig',
          isHumanControlled: localPlayer.isHumanControlled,
          updatedMs: now,
        }));
      } catch {
        // non-fatal
      }
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && now - lastWsSendMsRef.current >= 45) {
      lastWsSendMsRef.current = now;
      wsRef.current.send(
        JSON.stringify({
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
          godModeActive: Boolean(localPlayer.godModeActive),
          isFlying: Boolean(localPlayer.isFlying),
          arrivalProgress: Math.round(localPlayer.arrivalProgress * 100) / 100,
          isHumanControlled: localPlayer.isHumanControlled,
        }),
      );
    }

    const activityChanged = lastSyncedActivityRef.current !== localPlayer.activity;
    const playerSig = `${Math.round(localPlayer.x * 4)}:${Math.round(localPlayer.z * 4)}:${Math.round(localPlayer.facing * 10)}:${localPlayer.activity}:${localPlayer.activityTargetId || ''}:${localPlayer.insideFloor ?? 0}:${localPlayer.godModeActive ? 1 : 0}`;
    const stateChanged = playerSig !== lastFirestorePlayerSigRef.current;
    const activeInterval =
      rtdbActiveRef.current || wsRef.current?.readyState === WebSocket.OPEN ? 3500 : 850;
    const elapsedSinceCheckpoint = now - lastFirestorePlayerCheckpointMsRef.current;
    if (
      activityChanged ||
      (stateChanged && elapsedSinceCheckpoint >= activeInterval) ||
      elapsedSinceCheckpoint >= 15000
    ) {
      lastSyncedActivityRef.current = localPlayer.activity;
      lastFirestorePlayerSigRef.current = playerSig;
      lastFirestorePlayerCheckpointMsRef.current = now;
      void publishOrUpdatePlayer(localPlayer);
    }
  }, [publishOrUpdatePlayer, simRef]);

  const sendCampusChat = useCallback(
    async (
      player: HumanPlayerState,
      message: string,
      audioDataUrl?: string | null,
      audioDurationMs?: number,
    ) => {
      const cleanMsg = (message.trim() || 'Voice note 🎤').slice(0, 160);
      const safePid = player.playerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      const chatId = `chat_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      sessionChatIdsRef.current.add(chatId);
      const path = `campus_chats/${chatId}`;
      const actor = getActor();
      const validAudio =
        typeof audioDataUrl === 'string' &&
        audioDataUrl.startsWith('data:audio/') &&
        audioDataUrl.length <= 65000;

      if (rtdb && rtdbActiveRef.current) {
        try {
          ignoreRtdbFailure(rtdbSet(rtdbRef(rtdb, `campus_chats_rtdb/${chatId}`), {
            chatId,
            playerId: safePid,
            authorUid: actor.uid,
            senderName: player.name.slice(0, 48),
            message: cleanMsg,
            worldX: Math.round(Math.max(-130, Math.min(130, player.x)) * 10) / 10,
            worldZ: Math.round(Math.max(-130, Math.min(130, player.z)) * 10) / 10,
            ...(validAudio ? { audioData: audioDataUrl } : {}),
            ...(validAudio && typeof audioDurationMs === 'number'
              ? { audioDurationMs: Math.max(0, Math.min(6500, Math.round(audioDurationMs))) }
              : {}),
            createdMs: Date.now(),
          }));
        } catch {
          // non-fatal
        }
      }

      try {
        await setDoc(doc(db, 'campus_chats', chatId), {
          chatId,
          isPublic: true,
          playerId: safePid,
          authorUid: actor.uid,
          senderName: player.name.slice(0, 48),
          message: cleanMsg,
          worldX: Math.round(Math.max(-130, Math.min(130, player.x)) * 10) / 10,
          worldZ: Math.round(Math.max(-130, Math.min(130, player.z)) * 10) / 10,
          ...(validAudio ? { audioData: audioDataUrl } : {}),
          ...(validAudio && typeof audioDurationMs === 'number'
            ? { audioDurationMs: Math.max(0, Math.min(6500, Math.round(audioDurationMs))) }
            : {}),
          createdAt: serverTimestamp(),
        });
        void publishOrUpdatePlayer(player);
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Chat send failed',
          }));
        }
        return false;
      }
    },
    [publishOrUpdatePlayer],
  );

  const sendCreatorChat = useCallback(
    async (
      message: string,
      audioDataUrl?: string | null,
      audioDurationMs?: number,
    ) => {
      const cleanMsg = (message.trim() || 'Voice note 🎤').slice(0, 160);
      if (!cleanMsg && !audioDataUrl) return false;
      const actor = getActor();
      const chatId = `chat_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      sessionChatIdsRef.current.add(chatId);
      const safePid = `creator_${actor.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      const path = `campus_chats/${chatId}`;
      const validAudio =
        typeof audioDataUrl === 'string' &&
        audioDataUrl.startsWith('data:audio/') &&
        audioDataUrl.length <= 65000;
      const senderLabel = (actor.uid === 'guest' ? 'Creator Guest' : `${actor.name} (Creator)`).slice(0, 48);

      if (rtdb && rtdbActiveRef.current) {
        try {
          ignoreRtdbFailure(rtdbSet(rtdbRef(rtdb, `campus_chats_rtdb/${chatId}`), {
            chatId,
            playerId: safePid,
            authorUid: actor.uid,
            senderName: senderLabel,
            message: cleanMsg,
            worldX: 0,
            worldZ: 0,
            ...(validAudio ? { audioData: audioDataUrl } : {}),
            ...(validAudio && typeof audioDurationMs === 'number'
              ? { audioDurationMs: Math.max(0, Math.min(6500, Math.round(audioDurationMs))) }
              : {}),
            createdMs: Date.now(),
          }));
        } catch {
          // non-fatal
        }
      }

      try {
        await setDoc(doc(db, 'campus_chats', chatId), {
          chatId,
          isPublic: true,
          playerId: safePid,
          authorUid: actor.uid,
          senderName: senderLabel,
          message: cleanMsg,
          worldX: 0,
          worldZ: 0,
          ...(validAudio ? { audioData: audioDataUrl } : {}),
          ...(validAudio && typeof audioDurationMs === 'number'
            ? { audioDurationMs: Math.max(0, Math.min(6500, Math.round(audioDurationMs))) }
            : {}),
          createdAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Creator chat failed',
          }));
        }
        return false;
      }
    },
    [],
  );

  // Friendship & Inbox actions (Signed-in Play Mode)
  const sendFriendRequest = useCallback(
    async (target: HumanPlayerState, myPlayer: HumanPlayerState) => {
      const user = auth.currentUser;
      if (!user || user.isAnonymous) {
        setStatus((prev) => ({ ...prev, syncError: 'Sign in with Google or Apple to add friends.' }));
        return false;
      }
      if (!target.ownerUid || target.ownerUid === 'guest' || target.ownerUid === user.uid) {
        setStatus((prev) => ({ ...prev, syncError: 'Only signed-in players can receive friend requests.' }));
        return false;
      }

      const friendshipId = buildFriendshipId(user.uid, target.ownerUid);
      const path = `campus_friendships/${friendshipId}`;
      const amFirst = user.uid < target.ownerUid;
      try {
        const ref = doc(db, 'campus_friendships', friendshipId);
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) return true;

        await setDoc(ref, {
          friendshipId,
          userAUid: amFirst ? user.uid : target.ownerUid,
          userBUid: amFirst ? target.ownerUid : user.uid,
          userAName: (amFirst ? myPlayer.name : target.name).slice(0, 60),
          userBName: (amFirst ? target.name : myPlayer.name).slice(0, 60),
          userAPlayerId: (amFirst ? myPlayer.playerId : target.playerId).slice(0, 80),
          userBPlayerId: (amFirst ? target.playerId : myPlayer.playerId).slice(0, 80),
          requesterUid: user.uid,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Friend request failed',
          }));
        }
        return false;
      }
    },
    [],
  );

  const respondFriendRequest = useCallback(async (friendshipId: string, accept: boolean) => {
    const safeId = friendshipId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
    const path = `campus_friendships/${safeId}`;
    try {
      if (accept) {
        await updateDoc(doc(db, 'campus_friendships', safeId), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'campus_friendships', safeId));
      }
      return true;
    } catch (err) {
      try {
        handleFirestoreError(err, accept ? OperationType.UPDATE : OperationType.DELETE, path);
      } catch (wrapped) {
        setStatus((prev) => ({
          ...prev,
          syncError: wrapped instanceof Error ? wrapped.message : 'Friend response failed',
        }));
      }
      return false;
    }
  }, []);

  const removeFriend = useCallback(async (friendshipId: string) => {
    const safeId = friendshipId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
    const path = `campus_friendships/${safeId}`;
    try {
      await deleteDoc(doc(db, 'campus_friendships', safeId));
      return true;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (wrapped) {
        setStatus((prev) => ({
          ...prev,
          syncError: wrapped instanceof Error ? wrapped.message : 'Remove friend failed',
        }));
      }
      return false;
    }
  }, []);

  const sendInboxMessage = useCallback(
    async (recipientUid: string, senderName: string, rawMessage: string) => {
      const user = auth.currentUser;
      const trimmed = rawMessage.trim().slice(0, 300);
      if (!user || user.isAnonymous || !trimmed || !recipientUid || recipientUid === 'guest') {
        return false;
      }
      const messageId = `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const path = `campus_inbox/${messageId}`;
      try {
        await setDoc(doc(db, 'campus_inbox', messageId), {
          messageId,
          senderUid: user.uid,
          senderName: senderName.slice(0, 60),
          recipientUid: recipientUid.slice(0, 128),
          message: trimmed,
          read: false,
          createdAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Inbox send failed',
          }));
        }
        return false;
      }
    },
    [],
  );

  const markInboxRead = useCallback(async (messageId: string) => {
    const safeId = messageId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    const path = `campus_inbox/${safeId}`;
    try {
      await updateDoc(doc(db, 'campus_inbox', safeId), { read: true });
    } catch {
      // non-fatal if message already deleted or not recipient
      void path;
    }
  }, []);

  // Fast MMORPG tick sync loop while playing
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!isPlayingRef.current || !hydratedInitialWorldRef.current) return;
      void broadcastWorldSnapshot(false);
    }, 1500);
    return () => window.clearInterval(interval);
  }, [broadcastWorldSnapshot]);

  const syncLatestStory = useCallback(() => {
    const top = simRef.current.stories[0];
    if (top && !status.remoteStories.some((r) => r.id === top.id)) {
      void publishStory({
        ...top,
        simTimeLabel: top.simTimeLabel || formatSimTime(simRef.current.simMinuteOfDay),
      });
    }
  }, [publishStory, simRef, status.remoteStories]);

  // Admin Moderation: Move, Delete, Kick, Ban, Promote/Demote Admin
  const hasAdminRights = () => isAdminUser(auth.currentUser, promotedAdminUidsRef.current);

  const adminDeletePlayer = useCallback(
    async (playerId: string) => {
      if (!hasAdminRights()) {
        setStatus((prev) => ({ ...prev, syncError: 'Verified admin account required.' }));
        return false;
      }
      const safeId = playerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      try {
        await deleteDoc(doc(db, 'campus_players', safeId));
        if (rtdb && rtdbActiveRef.current) {
          ignoreRtdbFailure(rtdbRemove(rtdbRef(rtdb, `campus_players_rtdb/${safeId}`)));
        }
        simRef.current.players = simRef.current.players.filter((p) => p.playerId !== safeId);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'player:removed', playerId: safeId }));
        }
        onRemoteUpdateRef.current?.();
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, `campus_players/${safeId}`);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Delete player failed',
          }));
        }
        return false;
      }
    },
    [simRef],
  );

  const adminMovePlayer = useCallback(
    async (playerId: string, x: number, z: number) => {
      if (!hasAdminRights()) {
        setStatus((prev) => ({ ...prev, syncError: 'Verified admin account required.' }));
        return false;
      }
      const safeId = playerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      const movedLocal = moveWorldEntity(simRef.current, { type: 'player', id: safeId }, x, z, true);
      const target = simRef.current.players.find((p) => p.playerId === safeId);
      const finalX = target ? target.x : Math.round(Math.max(-124, Math.min(124, x)) * 10) / 10;
      const finalZ = target ? target.z : Math.round(Math.max(-124, Math.min(124, z)) * 10) / 10;

      if (rtdb && rtdbActiveRef.current) {
        try {
          ignoreRtdbFailure(rtdbUpdate(rtdbRef(rtdb, `campus_players_rtdb/${safeId}`), {
            x: finalX,
            z: finalZ,
            updatedMs: Date.now(),
          }));
        } catch {
          // non-fatal
        }
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'player:move',
            playerId: safeId,
            x: finalX,
            z: finalZ,
            facing: target?.facing ?? 0,
            isHumanControlled: target?.isHumanControlled ?? false,
          }),
        );
      }

      try {
        await updateDoc(doc(db, 'campus_players', safeId), {
          x: finalX,
          z: finalZ,
          arrivalProgress: 1,
          activity: target?.isHumanControlled ? 'walking' : 'npc_takeover',
          updatedAt: serverTimestamp(),
        });
        onRemoteUpdateRef.current?.();
        return movedLocal || true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `campus_players/${safeId}`);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Move player failed',
          }));
        }
        return false;
      }
    },
    [simRef],
  );

  const adminKickPlayer = useCallback(
    async (playerId: string, reason = 'Removed from Play Mode by campus administrator.') => {
      if (!hasAdminRights()) {
        setStatus((prev) => ({ ...prev, syncError: 'Verified admin account required.' }));
        return false;
      }
      const safeId = playerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
      const actor = auth.currentUser?.email || 'Admin';
      const nowMs = Date.now();
      const cleanReason = reason.trim().slice(0, 160) || 'Kicked by admin.';

      if (rtdb && rtdbActiveRef.current) {
        try {
          ignoreRtdbFailure(rtdbSet(rtdbRef(rtdb, `campus_kicks_rtdb/${safeId}`), {
            playerId: safeId,
            kickedBy: actor.slice(0, 160),
            reason: cleanReason,
            kickedAtMs: nowMs,
          }));
          ignoreRtdbFailure(rtdbUpdate(rtdbRef(rtdb, `campus_players_rtdb/${safeId}`), {
            isHumanControlled: false,
            activity: 'npc_takeover',
            updatedMs: nowMs,
          }));
        } catch {
          // non-fatal
        }
      }

      try {
        await setDoc(doc(db, 'campus_kicks', safeId), {
          playerId: safeId,
          kickedBy: actor.slice(0, 160),
          reason: cleanReason,
          kickedAtMs: nowMs,
          kickedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'campus_players', safeId), {
          isHumanControlled: false,
          activity: 'npc_takeover',
          kickedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `campus_kicks/${safeId}`);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Kick player failed',
          }));
        }
        return false;
      }
    },
    [],
  );

  const adminBanAccount = useCallback(
    async (targetUid: string, email = '', reason = 'Suspended by campus administrator.') => {
      if (!hasAdminRights()) {
        setStatus((prev) => ({ ...prev, syncError: 'Verified admin account required.' }));
        return false;
      }
      const cleanUid = targetUid.trim().slice(0, 128);
      if (!cleanUid || cleanUid === 'guest') {
        setStatus((prev) => ({ ...prev, syncError: 'Cannot ban anonymous guest UID; kick or delete instead.' }));
        return false;
      }
      if (isRootAdminEmail(email, true)) {
        setStatus((prev) => ({ ...prev, syncError: 'Cannot ban root administrator.' }));
        return false;
      }
      const cleanReason = reason.trim().slice(0, 160) || 'Suspended by admin.';
      const actor = (auth.currentUser?.email || auth.currentUser?.uid || 'Admin').slice(0, 160);

      if (rtdb && rtdbActiveRef.current) {
        try {
          ignoreRtdbFailure(rtdbSet(rtdbRef(rtdb, `campus_bans_rtdb/${cleanUid}`), {
            uid: cleanUid,
            email: email.slice(0, 160),
            reason: cleanReason,
            bannedBy: actor,
            createdAtMs: Date.now(),
          }));
        } catch {
          // non-fatal
        }
      }

      try {
        await setDoc(doc(db, 'campus_bans', cleanUid), {
          uid: cleanUid,
          email: email.slice(0, 160),
          reason: cleanReason,
          bannedBy: actor,
          createdAt: serverTimestamp(),
        });
        const ownedPlayers = remotePlayersRef.current.filter((p) => p.ownerUid === cleanUid);
        for (const p of ownedPlayers) {
          await adminKickPlayer(p.playerId, `Account banned: ${cleanReason}`);
        }
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `campus_bans/${cleanUid}`);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Ban account failed',
          }));
        }
        return false;
      }
    },
    [adminKickPlayer],
  );

  const adminUnbanAccount = useCallback(async (targetUid: string) => {
    if (!hasAdminRights()) return false;
    const cleanUid = targetUid.trim().slice(0, 128);
    if (!cleanUid) return false;
    if (rtdb && rtdbActiveRef.current) {
      ignoreRtdbFailure(rtdbRemove(rtdbRef(rtdb, `campus_bans_rtdb/${cleanUid}`)));
    }
    try {
      await deleteDoc(doc(db, 'campus_bans', cleanUid));
      return true;
    } catch {
      return false;
    }
  }, []);

  const adminSetRole = useCallback(
    async (targetUid: string, email = '', grantAdmin = true) => {
      if (!hasAdminRights()) {
        setStatus((prev) => ({ ...prev, syncError: 'Verified admin account required.' }));
        return false;
      }
      const cleanUid = targetUid.trim().slice(0, 128);
      if (!cleanUid || cleanUid === 'guest') {
        setStatus((prev) => ({ ...prev, syncError: 'Only signed-in accounts can be promoted to admin.' }));
        return false;
      }
      if (!grantAdmin && isRootAdminEmail(email, true)) {
        setStatus((prev) => ({ ...prev, syncError: 'Cannot demote root administrator.' }));
        return false;
      }
      const actor = (auth.currentUser?.email || auth.currentUser?.uid || 'Admin').slice(0, 160);

      if (rtdb && rtdbActiveRef.current) {
        try {
          if (grantAdmin) {
            ignoreRtdbFailure(rtdbSet(rtdbRef(rtdb, `campus_roles_rtdb/${cleanUid}`), {
              uid: cleanUid,
              email: email.slice(0, 160),
              role: 'admin',
              grantedBy: actor,
            }));
          } else {
            ignoreRtdbFailure(rtdbRemove(rtdbRef(rtdb, `campus_roles_rtdb/${cleanUid}`)));
          }
        } catch {
          // non-fatal
        }
      }

      try {
        if (grantAdmin) {
          await setDoc(doc(db, 'campus_roles', cleanUid), {
            uid: cleanUid,
            email: email.slice(0, 160),
            role: 'admin',
            grantedBy: actor,
            updatedAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(doc(db, 'campus_roles', cleanUid));
        }
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, grantAdmin ? OperationType.WRITE : OperationType.DELETE, `campus_roles/${cleanUid}`);
        } catch (wrapped) {
          setStatus((prev) => ({
            ...prev,
            syncError: wrapped instanceof Error ? wrapped.message : 'Role update failed',
          }));
        }
        return false;
      }
    },
    [],
  );

  const adminPurgeStalePlayers = useCallback(
    async () => {
      if (!hasAdminRights()) {
        setStatus((prev) => ({ ...prev, syncError: 'Verified admin account required.' }));
        return 0;
      }
      const targets = filterGuestPlayersToPurge(
        remotePlayersRef.current,
        localPlayerIdRef.current,
      );
      let removed = 0;
      for (const target of targets) {
        const ok = await adminDeletePlayer(target.playerId);
        if (ok) removed++;
      }
      return removed;
    },
    [adminDeletePlayer],
  );

  const adminClearAllBuilds = useCallback(async () => {
    if (!hasAdminRights()) return 0;
    let cleared = 0;
    for (const b of status.remoteBuilds) {
      await deleteBuildItem(b.id);
      cleared++;
    }
    return cleared;
  }, [deleteBuildItem, status.remoteBuilds]);

  const adminDeleteChat = useCallback(async (chatId: string) => {
    if (!hasAdminRights()) return false;
    const safeId = chatId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    if (rtdb && rtdbActiveRef.current) {
      ignoreRtdbFailure(rtdbRemove(rtdbRef(rtdb, `campus_chats_rtdb/${safeId}`)));
    }
    try {
      await deleteDoc(doc(db, 'campus_chats', safeId));
      return true;
    } catch {
      return false;
    }
  }, []);

  const adminDeleteNote = useCallback(async (noteId: string) => {
    if (!hasAdminRights()) return false;
    const safeId = noteId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    try {
      await deleteDoc(doc(db, 'campus_notes', safeId));
      return true;
    } catch {
      return false;
    }
  }, []);

  const adminDeleteStory = useCallback(async (storyId: string) => {
    if (!hasAdminRights()) return false;
    const safeId = storyId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
    try {
      await deleteDoc(doc(db, 'campus_stories', safeId));
      return true;
    } catch {
      return false;
    }
  }, []);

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
    resetChatSessionStart,
  };
}
