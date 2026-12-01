import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ShieldAlert, X } from 'lucide-react';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AuthModal } from './components/AuthModal';
import { BottomDock } from './components/BottomDock';
import { CarGarageModal } from './components/CarGarageModal';
import { DatingOverlay } from './components/DatingOverlay';
import { DrivingHUD } from './components/DrivingHUD';
import { EntityInspector } from './components/EntityInspector';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GtaHudOverlay } from './components/GtaHudOverlay';
import { MiniGamesHubModal } from './components/MiniGamesHubModal';
import { NpcChatModal } from './components/NpcChatModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PeopleSearch } from './components/PeopleSearch';
import { PlayerSetupModal } from './components/PlayerSetupModal';
import { PlayModeControls } from './components/PlayModeControls';
import { SimsPieMenu, type SimsPieAction, type SimsPieMenuState } from './components/SimsPieMenu';
import { SocialFriendsModal } from './components/SocialFriendsModal';
import { StoriesDrawer } from './components/StoriesDrawer';
import { TitleScreen } from './components/TitleScreen';
import { TopBarHUD } from './components/TopBarHUD';
import { VendingTycoonModal } from './components/VendingTycoonModal';
import { VersionBadge } from './components/VersionBadge';
import { WardrobeTentModal } from './components/WardrobeTentModal';
import { useCampusFirebaseSync } from './hooks/useCampusFirebaseSync';
import { useNpcRoutineDirector } from './hooks/useNpcRoutineDirector';
import {
  fetchGemmaHealth,
  requestNpcGemmaConversationStream,
  type GemmaModelId,
} from './services/gemmaNpcService';
import { soundFx } from './services/soundFx';
import { getAlesundDateLabel, getAlesundMinuteOfDay, getSkyState } from './services/astronomy';
import { fetchAlesundWeather } from './services/weatherService';
import {
  applyGemmaConversation,
  changeIndoorFloor,
  commandPlayerWalkTo,
  completeCabinDiary,
  completeCabinLooks,
  createInitialSimulation,
  deleteWorldEntity,
  executePlayerInteraction,
  exitIndoorBuilding,
  formatSimTime,
  getBuildingInteriorSpec,
  greetNpcFromPlayer,
  holdNearbyNpcForChat,
  leaveMortalBody,
  moveWorldEntity,
  placeBuiltItem,
  placeGodModeItemInFront,
  randomizePlayerStats,
  removeBuiltItem,
  sendPlayerChat,
  setCampusWeather,
  setPlayerHumanControl,
  skipArrivalCar,
  sparkNpcThought,
  spawnHumanPlayer,
  summonPlayerPersonalCar,
  toggleGodModeFlight,
  triggerCampusEvent,
  unstickAllVehicles,
  updateHumanPlayerProfile,
  type PlayerControlInput,
} from './sim/campusEngine';
import {
  loadPlayerSession,
  savePlayerSession,
  type SavedCampusSession,
} from './sim/sessionStore';
import {
  createInitialDrivingTelemetry,
  shiftGear,
  type CarTuningConfig,
  type DrivingTelemetry,
  type RimStyle,
  type RoofModStyle,
  type SpoilerStyle,
  type TransmissionMode,
  type UnderglowColor,
} from './sim/drivingPhysics';
import {
  DATE_VENUES,
  SHOP_ITEMS,
  VENDING_PRODUCTS,
  VENDING_UPGRADES,
  addNokAndXp,
  applyRomanceChange,
  getVendingMaxCapacity,
  loadGameplayState,
  recordMiniGameResult,
  saveGameplayState,
  simulateVendingSaleTick,
  startDeliveryContract,
  type CampusGameplayState,
  type MiniGameId,
  type RomanceTier,
  type VendingProductId,
  type VendingUpgradeId,
  type WooHooCutsceneState,
} from './sim/gameplayStore';
import {
  CAMPUS_PRANKS,
  addWantedHeat,
  clearWantedState,
  createInitialGtaState,
  stepGtaSystem,
  type CampusPrankId,
  type GtaState,
} from './sim/gtaSystem';
import type { DateVenueId, GiftItemId } from './sim/npcBackstories';
import { floorCode } from './sim/interiorCatalog';
import {
  applyOutfitToAppearance,
  type WardrobeOutfitPreset,
} from './sim/wardrobeCatalog';
import type {
  BuiltItemType,
  CampusEventType,
  GenderIdentity,
  HumanChatEntry,
  HumanPlayerProfile,
  HumanPlayerState,
  MoodType,
  SelectedEntityRef,
  WeatherType,
} from './sim/types';
import { CAMPUS_THEMES } from './theme';
import { CampusViewport, type PlayWorldClickHit } from './three/CampusViewport';

// Clear-sky weather is shown as "sun" by the WMO mapper; at night the AI should
// hear what the sky is actually doing, not a sunny label.
function aiWeatherLabel(weather: string): string {
  if (weather !== 'sun') return weather;
  return getSkyState(new Date()).sun.altitude < -2 ? 'clear night' : weather;
}

function CampusSimulatorApp() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const initialSavedSessionRef = useRef<SavedCampusSession | null>(
    autostart ? null : loadPlayerSession(),
  );
  const simRef = useRef((() => {
    // Start at the real local time in Ålesund so the sky and HUD agree.
    const state = createInitialSimulation(20261119);
    state.simMinuteOfDay = getAlesundMinuteOfDay();
    return state;
  })());
  const [isPlaying, setIsPlaying] = useState(
    autostart || Boolean(initialSavedSessionRef.current),
  );
  const [liveSkyLabel, setLiveSkyLabel] = useState(() => formatSimTime(getAlesundMinuteOfDay()));
  const [liveDateLabel, setLiveDateLabel] = useState(() => getAlesundDateLabel());
  const [liveSkyIsNight, setLiveSkyIsNight] = useState(
    () => getSkyState(new Date()).sun.altitude < -2,
  );
  const [zenMode, setZenMode] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedRef, setSelectedRef] = useState<SelectedEntityRef>(null);
  const [followSelected, setFollowSelected] = useState(true);
  const [inspectorMinimized, setInspectorMinimized] = useState(false);
  const [cameraJumpTarget, setCameraJumpTarget] = useState<{
    x: number;
    z: number;
    nonce: number;
  } | null>(null);
  const [peekBuildingId, setPeekBuildingId] = useState<string | null>(null);
  const [peekFloor, setPeekFloor] = useState<number>(0);

  // Gemini Live Dialogue state (defaults to free-tier eco gemini-3.1-flash-lite)
  const [gemmaConfigured, setGemmaConfigured] = useState(false);
  const [gemmaModel, setGemmaModel] = useState<GemmaModelId>('gemini-3.1-flash-lite');
  const [gemmaBusyNpcId, setGemmaBusyNpcId] = useState<string | null>(null);
  const [gemmaError, setGemmaError] = useState<string | null>(null);
  const gemmaInFlightRef = useRef(false);
  const greetNpcHandlerRef = useRef<((npcId: string) => void) | null>(null);

  // Expanded Campus Gameplay State (Vending Tycoon, Pimp My Car, Freight, Romance, Arcade)
  const [gameplay, setGameplay] = useState<CampusGameplayState>(() => loadGameplayState('default'));
  const [chatNpcId, setChatNpcId] = useState<string | null>(null);
  const [vendingModalOpen, setVendingModalOpen] = useState(false);
  const [vendingFocusId, setVendingFocusId] = useState<string | null>(null);
  const [garageModalOpen, setGarageModalOpen] = useState(false);
  const [arcadeModalOpen, setArcadeModalOpen] = useState(false);
  const [wooHooState, setWooHooState] = useState<WooHooCutsceneState | null>(null);
  const [simsPieMenu, setSimsPieMenu] = useState<SimsPieMenuState | null>(null);
  const [activeQueueLabel, setActiveQueueLabel] = useState<string | null>(null);
  const pendingSimsActionRef = useRef<{
    label: string;
    targetX: number;
    targetZ: number;
    arriveDist: number;
    onArrive: () => void;
  } | null>(null);

  const carTuningRef = useRef<CarTuningConfig>(gameplay.carTuning);
  carTuningRef.current = gameplay.carTuning;
  const drivingTelemetryRef = useRef<DrivingTelemetry>(createInitialDrivingTelemetry('automatic'));
  const gtaStateRef = useRef<GtaState>(createInitialGtaState());
  const waypointTargetRef = useRef<{ x: number; z: number; color: number } | null>(null);
  const datePartnerNpcIdRef = useRef<string | null>(null);

  useEffect(() => {
    saveGameplayState('default', gameplay);
  }, [gameplay]);

  // Keep 3D waypoint beacon & active date partner ref synced
  useEffect(() => {
    datePartnerNpcIdRef.current = gameplay.activeDate?.npcId ?? null;
    if (gameplay.activeDelivery) {
      const d = gameplay.activeDelivery;
      waypointTargetRef.current =
        d.phase === 'to_pickup'
          ? { x: d.route.pickupX, z: d.route.pickupZ, color: 0xfacc15 }
          : { x: d.route.dropoffX, z: d.route.dropoffZ, color: 0x34d399 };
    } else if (gameplay.activeDate) {
      const venue = DATE_VENUES.find((v) => v.id === gameplay.activeDate?.venueId);
      waypointTargetRef.current = venue ? { x: venue.x, z: venue.z, color: 0xf472b6 } : null;
    } else {
      waypointTargetRef.current = null;
    }
  }, [gameplay.activeDelivery, gameplay.activeDate]);

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const liveMinute = getAlesundMinuteOfDay();
      // Keep NPC routines and the planner clock aligned with the real HUD clock
      // even after the tab has been backgrounded.
      simRef.current.simMinuteOfDay = liveMinute;
      setLiveSkyLabel(formatSimTime(liveMinute));
      setLiveDateLabel(getAlesundDateLabel());
      setLiveSkyIsNight(getSkyState(now).sun.altitude < -2);
    };
    update();
    const timer = window.setInterval(update, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Real Ålesund live weather sync state (default ON)
  const [alesundLiveWeather, setAlesundLiveWeather] = useState(true);
  const [alesundTempC, setAlesundTempC] = useState<number | null>(null);
  const [alesundCondition, setAlesundCondition] = useState<string | null>(null);

  // 3D Build & Move Mode state (Free Mode is the default open sandbox)
  const [selectedBuildType, setSelectedBuildType] = useState<BuiltItemType | null>(null);
  const [demolishMode, setDemolishMode] = useState(false);
  const [moveMode, setMoveMode] = useState(false);
  const [buildRotationDeg, setBuildRotationDeg] = useState(0);

  // Restore previous session automatically if saved, otherwise spawn demo in autostart or wait for TitleScreen
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(() => {
    if (autostart) {
      const baseStats = randomizePlayerStats('Woman', 202611);
      const demoProfile: HumanPlayerProfile = {
        playerId: 'pl_autostart_demo',
        name: 'Astrid Solberg',
        gender: 'Woman',
        ...baseStats,
      };
      const p = spawnHumanPlayer(simRef.current, demoProfile, 'guest', false);
      p.isHumanControlled = false;
      p.activity = 'walking';
      p.activityTargetId = null;
      p.insideFloor = 0;
      p.hasConfiguredLooks = true;
      p.hasConfiguredDiary = true;
      p.x = 10.5;
      p.z = 42.5;
      p.netX = 10.5;
      p.netZ = 42.5;
      p.facing = Math.PI;
      return demoProfile.playerId;
    }
    const saved = initialSavedSessionRef.current;
    if (saved) {
      const p = spawnHumanPlayer(simRef.current, saved.profile, 'guest', false);
      p.isHumanControlled = saved.lastMode === 'play';
      const setupIncomplete =
        !saved.profile.hasConfiguredLooks || !saved.profile.hasConfiguredDiary;
      if (!setupIncomplete) {
        p.activity = 'walking';
        p.activityTargetId = null;
        p.insideFloor = 0;
        p.x = saved.x;
        p.z = saved.z;
        p.netX = saved.x;
        p.netZ = saved.z;
        p.facing = saved.facing;
      }
      // While the cabin tutorial is unfinished, keep the spawn's inside-cabin
      // pose so the mirror and diary remain reachable after a reload.
      return saved.profile.playerId;
    }
    return null;
  });
  const [playModeActive, setPlayModeActive] = useState(
    () => !autostart && initialSavedSessionRef.current?.lastMode === 'play',
  );
  const [localNpcChats, setLocalNpcChats] = useState<HumanChatEntry[]>([]);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [setupModalMode, setSetupModalMode] = useState<'create' | 'edit' | 'looks' | 'diary'>('create');
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [playFeedback, setPlayFeedback] = useState<string | null>(null);

  const playerInputRef = useRef<PlayerControlInput>({
    moveX: 0,
    moveZ: 0,
    sprint: false,
    jump: false,
    descend: false,
  });
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const feedbackTimerRef = useRef<number | null>(null);

  const [hudVersion, setHudVersion] = useState(0);
  const themeTokens = CAMPUS_THEMES.fjord;

  const handleHudTick = useCallback(() => {
    setHudVersion((v) => (v + 1) % 100000);
  }, []);

  const markNpcLiveInteraction = useCallback((npcId: string, durationMs = 45_000) => {
    const npc = simRef.current.npcs.find((n) => n.id === npcId);
    if (!npc) return;
    npc.aiInteractionUntil = Date.now() + durationMs;
    npc.aiPlan = null;
    npc.pauseForPlayerTimer = Math.max(npc.pauseForPlayerTimer ?? 0, 22.0);
  }, []);

  // Stream an AI reply straight into the NPC's 3D speech bubble. The final
  // structured result still goes through applyGemmaConversation at the callers.
  const streamNpcSpeech = useCallback(
    (
      request: Parameters<typeof requestNpcGemmaConversationStream>[0],
      npcId: string,
    ) => {
      const target = simRef.current.npcs.find((n) => n.id === npcId);
      if (target) {
        target.speechNo = '';
        target.speechEn = '';
        target.speechTimer = 0;
        target.willSource = 'gemma4';
        target.aiInteractionUntil = Date.now() + 45_000;
        target.aiPlan = null;
      }
      return requestNpcGemmaConversationStream(request, {
        onDelta: (field, text) => {
          const npc = simRef.current.npcs.find((n) => n.id === npcId);
          if (!npc) return;
          if (field === 'replyNo') {
            npc.speechNo = `${npc.speechNo ?? ''}${text}`.slice(0, 95);
          } else {
            npc.speechEn = `${npc.speechEn ?? ''}${text}`.slice(0, 95);
          }
          npc.speechTimer = 30;
          npc.willSource = 'gemma4';
          handleHudTick();
        },
      });
    },
    [handleHudTick],
  );

  useNpcRoutineDirector({
    simRef,
    enabled: isPlaying && gemmaConfigured,
    onTick: handleHudTick,
  });

  const showFeedback = useCallback((msg: string) => {
    setPlayFeedback(msg);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setPlayFeedback(null);
      feedbackTimerRef.current = null;
    }, 4500);
  }, []);

  const playModeActiveRef = useRef(playModeActive);
  playModeActiveRef.current = playModeActive;

  const releaseLocalPlayControl = useCallback(() => {
    if (!localPlayerId) return;
    const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
    if (!player) return;
    const updated = player.godModeActive
      ? leaveMortalBody(simRef.current, localPlayerId)
      : setPlayerHumanControl(simRef.current, localPlayerId, false);
    if (updated) savePlayerSession(updated, 'free');
  }, [localPlayerId]);

  const handleAccountPlayerLoaded = useCallback(
    (accountPlayer: HumanPlayerState) => {
      setLocalPlayerId(accountPlayer.playerId);
      setSetupModalOpen(false);
      if (playModeActiveRef.current) {
        setPlayerHumanControl(simRef.current, accountPlayer.playerId, true);
        savePlayerSession(accountPlayer, 'play');
        showFeedback(`Saved ${accountPlayer.name} to your account!`);
      } else {
        setPlayerHumanControl(simRef.current, accountPlayer.playerId, false);
        savePlayerSession(accountPlayer, 'free');
        showFeedback(`Loaded character ${accountPlayer.name} — click Play anytime!`);
      }
      handleHudTick();
    },
    [handleHudTick, showFeedback],
  );

  // Single-session lockout: another tab/device took control -> drop locally without overwriting remote owner session
  const handleRemoteSessionTakeover = useCallback(
    (playerName: string) => {
      pressedKeysRef.current.clear();
      playerInputRef.current = { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false };
      setPlayModeActive(false);
      setWardrobeOpen(false);
      setFriendsOpen(false);
      releaseLocalPlayControl();
      showFeedback(`${playerName} was opened on another device — switched to Free Mode`);
      handleHudTick();
    },
    [handleHudTick, releaseLocalPlayControl, showFeedback],
  );

  const handlePlayerKicked = useCallback(
    (reason: string) => {
      pressedKeysRef.current.clear();
      playerInputRef.current = { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false };
      setPlayModeActive(false);
      setWardrobeOpen(false);
      setFriendsOpen(false);
      releaseLocalPlayControl();
      showFeedback(reason || 'Removed from Play Mode by campus administrator.');
      handleHudTick();
    },
    [handleHudTick, releaseLocalPlayControl, showFeedback],
  );

  const {
    status: fbStatus,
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
  } = useCampusFirebaseSync(
    simRef,
    isPlaying,
    playModeActive,
    1,
    localPlayerId,
    undefined,
    handleHudTick,
    handleAccountPlayerLoaded,
    handleRemoteSessionTakeover,
    handlePlayerKicked,
  );

  const modalBlocking =
    setupModalOpen ||
    wardrobeOpen ||
    friendsOpen ||
    authModalOpen ||
    adminPanelOpen ||
    vendingModalOpen ||
    garageModalOpen ||
    arcadeModalOpen ||
    Boolean(wooHooState?.active);

  // Fetch & sync live Ålesund weather from Open-Meteo every 10 min when enabled
  useEffect(() => {
    if (!alesundLiveWeather) return;
    let cancelled = false;
    const controller = new AbortController();

    const refresh = async () => {
      try {
        const live = await fetchAlesundWeather(controller.signal);
        if (cancelled) return;
        setAlesundTempC(live.tempC);
        setAlesundCondition(live.conditionLabel);
        if (simRef.current.weather !== live.weather) {
          setCampusWeather(simRef.current, live.weather);
          handleHudTick();
          if (isPlaying) {
            void broadcastWorldSnapshot(true);
          }
        }
      } catch {
        // Keep current campus weather gracefully if network/API is offline
      }
    };

    void refresh();
    const interval = window.setInterval(() => void refresh(), 10 * 60 * 1000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(interval);
    };
  }, [alesundLiveWeather, broadcastWorldSnapshot, handleHudTick, isPlaying]);

  // Check server /api/health on mount for Gemini availability
  useEffect(() => {
    let cancelled = false;
    void fetchGemmaHealth()
      .then((h) => {
        if (cancelled) return;
        setGemmaConfigured(h.configured);
        setGemmaModel(h.defaultModel);
      })
      .catch(() => {
        if (!cancelled) setGemmaConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-dismiss friend online toast after 6s
  useEffect(() => {
    if (!fbStatus.onlineFriendAlert) return;
    const t = window.setTimeout(() => {
      dismissFriendAlert();
    }, 6000);
    return () => window.clearTimeout(t);
  }, [dismissFriendAlert, fbStatus.onlineFriendAlert]);

  // Automatically save player profile, position & mode so reloads remember the previous session
  useEffect(() => {
    if (!isPlaying || !localPlayerId || autostart) return;
    const persist = () => {
      const lp = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (lp) {
        savePlayerSession(lp, playModeActiveRef.current ? 'play' : 'free');
      }
    };
    persist();
    const timer = window.setInterval(persist, 4000);
    window.addEventListener('beforeunload', persist);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', persist);
    };
  }, [autostart, isPlaying, localPlayerId, playModeActive]);

  const recomputePlayerInput = useCallback(() => {
    const keys = pressedKeysRef.current;
    let kx = 0;
    let kz = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) kz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) kz -= 1;

    const keySprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

    playerInputRef.current = {
      moveX: Math.max(-1, Math.min(1, kx)),
      moveZ: Math.max(-1, Math.min(1, kz)),
      sprint: keySprint,
      jump: keys.has('Space'),
      descend: keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC'),
      handbrake: keys.has('Space'),
      boost: keySprint,
    };
  }, []);

  useEffect(() => {
    document.body.dataset.state = isPlaying ? 'playing' : 'title';
  }, [isPlaying]);

  const handleStart = useCallback(
    (name: string, gender: GenderIdentity) => {
      const ownerUid = fbStatus.user?.uid || 'guest';
      const playerId = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const baseStats = randomizePlayerStats(gender);
      const profile: HumanPlayerProfile = {
        playerId,
        name: name.trim().slice(0, 48) || 'Campus Student',
        gender,
        ...baseStats,
      };
      const spawned = spawnHumanPlayer(simRef.current, profile, ownerUid, false);
      spawned.isHumanControlled = false;
      spawned.activity = 'walking';
      spawned.activityTargetId = null;
      spawned.insideFloor = 0;
      spawned.hasConfiguredLooks = true;
      spawned.hasConfiguredDiary = true;
      spawned.x = 10.5;
      spawned.z = 42.5;
      spawned.netX = 10.5;
      spawned.netZ = 42.5;
      spawned.facing = Math.PI;
      savePlayerSession(spawned, 'free');
      setLocalPlayerId(profile.playerId);
      setPlayModeActive(false);
      setSelectedRef(null);
      setPeekBuildingId(null);
      setFollowSelected(false);
      setMoveMode(false);
      setSelectedBuildType(null);
      setDemolishMode(false);
      setSearchOpen(false);
      resetChatSessionStart();
      setIsPlaying(true);
      document.body.dataset.state = 'playing';
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      showFeedback('Welcome to Campus! Switch to Play Mode anytime to walk, chat & explore.');
      void publishOrUpdatePlayer(spawned, true);
      syncLatestStory();
      handleHudTick();
    },
    [fbStatus.user, handleHudTick, publishOrUpdatePlayer, resetChatSessionStart, showFeedback, syncLatestStory],
  );

  const handleSelectEntity = useCallback(
    (ref: SelectedEntityRef) => {
      if (playModeActive && ref?.type === 'player' && ref.id === localPlayerId) {
        return;
      }
      setSelectedRef(ref);
      if (ref?.type === 'npc') {
        setChatNpcId((prev) => (prev ? ref.id : prev));
      }
      if (!ref) {
        setInspectorMinimized(false);
        setFollowSelected(false);
        setPeekBuildingId(null);
        setPeekFloor(0);
        return;
      }
      setFollowSelected(!playModeActive);
      setInspectorMinimized(false);
      if (ref.type === 'hitbox') {
        setPeekBuildingId((prev) => {
          if (prev && prev !== ref.id) {
            setPeekFloor(0);
            return null;
          }
          return prev;
        });
      }
    },
    [localPlayerId, playModeActive],
  );

  const handleExitPlayMode = useCallback(() => {
    if (localPlayerId) {
      const target = simRef.current.players.find((p) => p.playerId === localPlayerId);
      const updated = target?.godModeActive
        ? leaveMortalBody(simRef.current, localPlayerId)
        : setPlayerHumanControl(simRef.current, localPlayerId, false);
      if (updated) {
        savePlayerSession(updated, 'free');
        void publishOrUpdatePlayer(updated);
      }
    }
    pressedKeysRef.current.clear();
    playerInputRef.current = { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false };
    pendingSimsActionRef.current = null;
    setActiveQueueLabel(null);
    setSimsPieMenu(null);
    setChatNpcId(null);
    setVendingModalOpen(false);
    setGarageModalOpen(false);
    setArcadeModalOpen(false);
    setWooHooState(null);
    setPlayModeActive(false);
    setWardrobeOpen(false);
    setFriendsOpen(false);
    handleHudTick();
  }, [handleHudTick, localPlayerId, publishOrUpdatePlayer]);

  const handleClickPortrait = useCallback(() => {
    if (!localPlayerId) {
      setSetupModalMode('create');
      setSetupModalOpen(true);
      return;
    }
    if (playModeActive) {
      handleExitPlayMode();
      return;
    }
    const updated = setPlayerHumanControl(simRef.current, localPlayerId, true);
    if (updated) {
      savePlayerSession(updated, 'play');
      setPlayModeActive(true);
      setSelectedRef(null);
      setPeekBuildingId(null);
      setFollowSelected(false);
      setMoveMode(false);
      setSelectedBuildType(null);
      setDemolishMode(false);
      setSearchOpen(false);
      void publishOrUpdatePlayer(updated);
      handleHudTick();
    }
  }, [handleExitPlayMode, handleHudTick, localPlayerId, playModeActive, publishOrUpdatePlayer]);

  const handleConfirmPlayerSetup = useCallback(
    (profile: HumanPlayerProfile) => {
      if (setupModalMode === 'looks') {
        const updated = completeCabinLooks(simRef.current, profile.playerId, {
          appearance: profile.appearance,
          outfitId: profile.outfitId,
          gender: profile.gender,
        });
        setSetupModalOpen(false);
        if (updated) {
          showFeedback(
            updated.hasConfiguredDiary
              ? 'Looks saved! Green cabin door is unlocked!'
              : 'Looks saved! Next, interact with the Cabin Diary.',
          );
          void publishOrUpdatePlayer(updated, true);
          handleHudTick();
        }
        return;
      }

      if (setupModalMode === 'diary') {
        const updated = completeCabinDiary(simRef.current, profile.playerId, {
          name: profile.name,
          gender: profile.gender,
          age: profile.age,
          birthday: profile.birthday,
          orientation: profile.orientation,
          role: profile.role,
          roleNo: profile.roleNo,
          lifeGoalEn: profile.lifeGoalEn,
          lifeGoalNo: profile.lifeGoalNo,
          personality: profile.personality,
        });
        setSetupModalOpen(false);
        if (updated) {
          showFeedback(
            updated.hasConfiguredLooks
              ? 'Diary signed! Green cabin door is unlocked!'
              : 'Diary signed! Next, check the Vanity Mirror.',
          );
          void publishOrUpdatePlayer(updated, true);
          handleHudTick();
        }
        return;
      }

      if (setupModalMode === 'edit') {
        const updated = updateHumanPlayerProfile(simRef.current, profile.playerId, profile);
        setSetupModalOpen(false);
        if (updated) {
          savePlayerSession(updated, playModeActiveRef.current ? 'play' : 'free');
          showFeedback(`Updated ${updated.name}!`);
          void publishOrUpdatePlayer(updated, true);
          handleHudTick();
        }
        return;
      }

      const ownerUid = fbStatus.user?.uid || 'guest';
      const spawned = spawnHumanPlayer(simRef.current, profile, ownerUid, false);
      savePlayerSession(spawned, 'play');
      setLocalPlayerId(profile.playerId);
      setSetupModalOpen(false);
      setPlayModeActive(true);
      setSelectedRef(null);
      setPeekBuildingId(null);
      setFollowSelected(false);
      setMoveMode(false);
      setSelectedBuildType(null);
      setDemolishMode(false);
      setSearchOpen(false);
      showFeedback('Welcome to Skogshytta! Check Mirror & Diary to unlock the green door.');
      void publishOrUpdatePlayer(spawned, true);
      syncLatestStory();
      handleHudTick();
    },
    [fbStatus.user, handleHudTick, publishOrUpdatePlayer, setupModalMode, showFeedback, syncLatestStory],
  );

  const handleSelectWardrobeOutfit = useCallback(
    (preset: WardrobeOutfitPreset) => {
      if (!localPlayerId) return;
      const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (!player) return;
      const nextAppearance = applyOutfitToAppearance(player.appearance, preset);
      const updated = updateHumanPlayerProfile(simRef.current, localPlayerId, {
        appearance: nextAppearance,
        outfitId: preset.id,
      });
      if (updated) {
        savePlayerSession(updated, playModeActiveRef.current ? 'play' : 'free');
        showFeedback(`Equipped ${preset.name}!`);
        void publishOrUpdatePlayer(updated, true);
        handleHudTick();
      }
    },
    [handleHudTick, localPlayerId, publishOrUpdatePlayer, showFeedback],
  );

  const handlePlayerInteract = useCallback(() => {
    if (!localPlayerId) return;
    const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
    if (!player) return;
    const res = executePlayerInteraction(simRef.current, player);
    if (!res.performed) return;
    if (res.action === 'open_wardrobe') {
      setWardrobeOpen(true);
    } else if (res.action === 'open_mirror') {
      setSetupModalMode('looks');
      setSetupModalOpen(true);
    } else if (res.action === 'open_diary') {
      setSetupModalMode('diary');
      setSetupModalOpen(true);
    } else if (res.action === 'greet_npc' && res.npcId) {
      markNpcLiveInteraction(res.npcId);
      setChatNpcId(res.npcId);
      greetNpcHandlerRef.current?.(res.npcId);
    } else if (res.action === 'open_npc_chat' && res.entityId) {
      markNpcLiveInteraction(res.entityId);
      setChatNpcId(res.entityId);
    } else if (res.action === 'open_vending') {
      setVendingFocusId(res.entityId || null);
      setVendingModalOpen(true);
      soundFx.playVending();
    } else if (res.action === 'stole_car') {
      addWantedHeat(gtaStateRef.current, 85, 'Borrowed an active campus vehicle GTA-style!', 40, -10);
      soundFx.playWantedStar();
    } else if (res.action === 'drive_car') {
      soundFx.playGearShift(true);
    } else if (res.action === 'drink_coffee') {
      soundFx.playCoin();
    }
    if (res.message) showFeedback(res.message);
    void publishOrUpdatePlayer(player, res.action === 'eat_dumpling');
    void broadcastWorldSnapshot(true);
    handleHudTick();
  }, [broadcastWorldSnapshot, handleHudTick, localPlayerId, publishOrUpdatePlayer, showFeedback]);

  const handleCarCollision = useCallback(
    (speedKmh: number) => {
      if (speedKmh < 24) return;
      soundFx.playArcadeHit(false);
      // Damage active freight cargo integrity on hard crash
      setGameplay((prev) => {
        if (!prev.activeDelivery) return prev;
        const dmg = Math.min(28, Math.round(speedKmh * 0.22));
        return {
          ...prev,
          activeDelivery: {
            ...prev.activeDelivery,
            integrity: Math.max(10, prev.activeDelivery.integrity - dmg),
          },
        };
      });
      if (speedKmh >= 48) {
        const res = addWantedHeat(gtaStateRef.current, 32, 'Reckless high-speed campus driving!', 12, -4);
        if (res.starsChanged) soundFx.playWantedStar();
      }
    },
    [],
  );

  const handleTriggerPrank = useCallback(
    (prankId: CampusPrankId) => {
      const def = CAMPUS_PRANKS.find((p) => p.id === prankId);
      if (!def) return;
      if (gtaStateRef.current.prankCooldownSec > 0) return;
      gtaStateRef.current.prankCooldownSec = 6;
      addWantedHeat(gtaStateRef.current, def.heatGain, def.label, def.credGain, def.karmaDelta);
      soundFx.playWantedStar();
      if (prankId === 'horn_symphony') soundFx.playHorn();
      if (prankId === 'vending_shake') {
        soundFx.playVending();
        setGameplay((prev) => ({
          ...prev,
          inventory: { ...prev.inventory, solo_soda: (prev.inventory.solo_soda || 0) + 1 },
        }));
      }
      showFeedback(`${def.summary} (+${def.credGain} Cred, Wanted!)`);
      handleHudTick();
    },
    [handleHudTick, showFeedback],
  );

  const handleTriggerWooHoo = useCallback(
    (npcId: string, npcName: string) => {
      setChatNpcId(null);
      const quips = [
        'Heart confetti erupting above Fogdegården...',
        'Wait, did someone put a sock on the cabin door?!',
        'Ålesund fireworks lighting up the fjord sky!',
      ];
      setWooHooState({
        active: true,
        npcId,
        npcName,
        locationLabel: 'Cozy Campus Suite',
        progress: 6,
        quip: quips[0],
      });
      soundFx.playWooHooFanfare();
      setGameplay((prev) => {
        const next = applyRomanceChange(prev, npcId, 12, 16);
        const rec = next.romances[npcId];
        return {
          ...next,
          afterglowUntilMs: Date.now() + 5 * 60 * 1000,
          romances: {
            ...next.romances,
            [npcId]: { ...rec, woohooCount: (rec?.woohooCount || 0) + 1 },
          },
        };
      });
    },
    [],
  );

  // Live 250ms Gameplay Loop: GTA Patrols/Busted/Escaped, Freight Delivery GPS, Vending Sales & WooHoo Cutaway
  useEffect(() => {
    if (!isPlaying) return;
    let tickCount = 0;
    const interval = window.setInterval(() => {
      tickCount += 1;
      const s = simRef.current;
      const lp = localPlayerId ? s.players.find((p) => p.playerId === localPlayerId) || null : null;

      // 0. Check queued Sims walk-to-interact arrival
      if (playModeActive && lp && pendingSimsActionRef.current) {
        const pending = pendingSimsActionRef.current;
        const dist = Math.hypot(pending.targetX - lp.x, pending.targetZ - lp.z);
        if (dist <= pending.arriveDist || lp.waypoints.length === 0) {
          pendingSimsActionRef.current = null;
          setActiveQueueLabel(null);
          lp.waypoints = [];
          pending.onArrive();
        }
      }

      // 1. GTA Campus Security Chase / Escape / Busted loop
      if (playModeActive && lp) {
        const isSafeHideout = lp.activity === 'inside_building';
        const spdKmh =
          lp.activity === 'driving_car' ? drivingTelemetryRef.current.speedKmh : Math.abs(lp.carSpeed || 0) * 3.6;
        // Speeding past 92 km/h draws heat!
        if (lp.activity === 'driving_car' && spdKmh > 92 && tickCount % 8 === 0) {
          const h = addWantedHeat(gtaStateRef.current, 18, 'Excessive campus speeding!', 8, -2);
          if (h.starsChanged) soundFx.playWantedStar();
        }
        const gtaEvt = stepGtaSystem(gtaStateRef.current, lp.x, lp.z, spdKmh, isSafeHideout, 0.25);
        if (gtaEvt.event === 'busted') {
          soundFx.playBusted();
          if (lp.activity === 'driving_car' && lp.activityTargetId) {
            const car = s.cars.find((c) => c.id === lp.activityTargetId);
            if (car) {
              car.drivenByPlayerId = null;
              car.speed = 0;
            }
          }
          lp.activity = 'walking';
          lp.activityTargetId = null;
          lp.x = 4;
          lp.z = 38;
          lp.netX = 4;
          lp.netZ = 38;
          setGameplay((prev) => addNokAndXp(prev, -gtaEvt.fineNok, 0));
          showFeedback(`BUSTED! Campus Security fined you ${gtaEvt.fineNok} NOK.`);
          handleHudTick();
        } else if (gtaEvt.event === 'escaped') {
          soundFx.playCoin();
          setGameplay((prev) => addNokAndXp(prev, gtaEvt.bonusNok, 45));
          showFeedback(`ESCAPED! +${gtaEvt.bonusNok} NOK & Street Cred!`);
          handleHudTick();
        }
      }

      // 2. Euro Truck Campus Freight Delivery timer + Pickup/Dropoff proximity check
      if (playModeActive && lp) {
        setGameplay((prev) => {
          if (!prev.activeDelivery) return prev;
          const d = prev.activeDelivery;
          const nextTime = Math.max(0, d.timeRemainingSec - 0.25);
          if (nextTime <= 0) {
            soundFx.playArcadeHit(false);
            showFeedback(`Freight contract "${d.route.title}" expired! Try again from Garage.`);
            return { ...prev, activeDelivery: null };
          }
          const tx = d.phase === 'to_pickup' ? d.route.pickupX : d.route.dropoffX;
          const tz = d.phase === 'to_pickup' ? d.route.pickupZ : d.route.dropoffZ;
          const dist = Math.hypot(tx - lp.x, tz - lp.z);
          if (dist < 10.5) {
            if (d.phase === 'to_pickup') {
              soundFx.playCoin();
              showFeedback(`Loaded ${d.route.cargo}! Drive to ${d.route.toLabel}!`);
              return {
                ...prev,
                activeDelivery: { ...d, phase: 'to_dropoff', timeRemainingSec: nextTime },
              };
            }
            const integrityMult = 0.55 + (d.integrity / 100) * 0.45;
            const timeBonus = Math.round(nextTime * 1.5);
            const payout = Math.round(d.route.basePayoutNok * integrityMult) + timeBonus;
            soundFx.playCoin();
            showFeedback(`Freight Delivered! +${payout} NOK (+${timeBonus} express bonus)!`);
            const rewarded = addNokAndXp(prev, payout, 65);
            return {
              ...rewarded,
              activeDelivery: null,
              deliveriesCompleted: rewarded.deliveriesCompleted + 1,
            };
          }
          return {
            ...prev,
            activeDelivery: { ...d, timeRemainingSec: nextTime },
          };
        });
      }

      // 3. Passive Vending Machine Tycoon student sales every ~7 seconds
      if (tickCount % 28 === 0) {
        const simTime = formatSimTime(s.simMinuteOfDay);
        const randomNpc = s.npcs[(tickCount * 7) % Math.max(1, s.npcs.length)];
        const buyerName = randomNpc ? randomNpc.name.split(' ')[0] : 'NTNU Student';
        const eventMult = s.activeEvent ? 1.45 : 1.0;
        setGameplay((prev) => {
          const { nextState } = simulateVendingSaleTick(prev, simTime, buyerName, eventMult);
          return nextState;
        });
      }

      // 4. Advance Sims-style WooHoo cutaway progress
      setWooHooState((prev) => {
        if (!prev || !prev.active || prev.progress >= 100) return prev;
        const nextProg = Math.min(100, prev.progress + 9);
        const quip =
          nextProg < 40
            ? 'Heart confetti & rose petals swirling outside the door...'
            : nextProg < 80
              ? 'Sunnmøre fireworks bursting over Borgundfjorden!'
              : 'Pure campus bliss! Afterglow buff unlocked!';
        return { ...prev, progress: nextProg, quip };
      });
    }, 250);

    return () => window.clearInterval(interval);
  }, [handleHudTick, isPlaying, localPlayerId, playModeActive, showFeedback]);

  const handleToggleFlight = useCallback(() => {
    if (!localPlayerId) return;
    const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
    if (!player) return;
    const flying = toggleGodModeFlight(player);
    showFeedback(flying ? 'God Mode Flight ON — Space to rise, Ctrl/C to descend' : 'Flight OFF');
    void publishOrUpdatePlayer(player);
    handleHudTick();
  }, [handleHudTick, localPlayerId, publishOrUpdatePlayer, showFeedback]);

  const handleSelectHeldBuildItem = useCallback(
    (itemType: BuiltItemType | null) => {
      if (!localPlayerId) return;
      const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (!player) return;
      player.heldBuildItem = itemType;
      handleHudTick();
    },
    [handleHudTick, localPlayerId],
  );

  const handlePlaceHeldItem = useCallback(() => {
    if (!localPlayerId) return;
    const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
    if (!player || !player.heldBuildItem) return;
    const created = placeGodModeItemInFront(
      simRef.current,
      player,
      player.heldBuildItem,
      fbStatus.user?.displayName || player.name,
    );
    if (created) {
      showFeedback(`Placed ${player.heldBuildItem.replace(/_/g, ' ')} in front of you!`);
      void publishBuildItem(created);
      void publishOrUpdatePlayer(player);
      handleHudTick();
    }
  }, [fbStatus.user, handleHudTick, localPlayerId, publishBuildItem, publishOrUpdatePlayer, showFeedback]);

  const handleSayHiToNpc = useCallback(
    (npcId: string) => {
      const npc = simRef.current.npcs.find((n) => n.id === npcId);
      if (!npc) return;
      const partnerPlayer =
        playModeActive && localPlayerId
          ? simRef.current.players.find((p) => p.playerId === localPlayerId) || null
          : null;
      const partnerName = partnerPlayer?.name || fbStatus.user?.displayName || 'Campus Visitor';

      greetNpcFromPlayer(
        simRef.current,
        npcId,
        partnerPlayer ? { playerId: partnerPlayer.playerId, x: partnerPlayer.x, z: partnerPlayer.z } : undefined,
        partnerName,
      );
      handleHudTick();

      if (!gemmaConfigured || gemmaInFlightRef.current) {
        syncLatestStory();
        return;
      }

      gemmaInFlightRef.current = true;
      setGemmaBusyNpcId(npcId);
      setGemmaError(null);
      void streamNpcSpeech(
        {
          speaker: npc,
          partnerName,
          playerMessage: 'Hi!',
          weather: aiWeatherLabel(simRef.current.weather),
          simTimeLabel: formatSimTime(getAlesundMinuteOfDay()),
          model: gemmaModel,
        },
        npc.id,
      )
        .then((res) => {
          if (res.ok && res.result) {
            applyGemmaConversation(simRef.current, npc.id, partnerName, res.result);
            syncLatestStory();
            handleHudTick();
          } else {
            npc.speechNo = null;
            npc.speechEn = null;
            npc.speechTimer = 0;
            if (res.error) setGemmaError(res.error);
          }
        })
        .catch((err: unknown) => {
          npc.speechNo = null;
          npc.speechEn = null;
          npc.speechTimer = 0;
          setGemmaError(err instanceof Error ? err.message : 'NPC AI reply failed');
        })
        .finally(() => {
          gemmaInFlightRef.current = false;
          setGemmaBusyNpcId(null);
        });
    },
    [
      fbStatus.user,
      gemmaConfigured,
      gemmaModel,
      handleHudTick,
      localPlayerId,
      playModeActive,
      streamNpcSpeech,
      syncLatestStory,
    ],
  );

  greetNpcHandlerRef.current = handleSayHiToNpc;

  const handleSendPlayChat = useCallback(
    (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => {
      if (!localPlayerId) return;
      const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (!player) return;
      const clean = sendPlayerChat(simRef.current, player.playerId, msg);
      if (!clean) return;
      void sendCampusChat(player, clean, audioDataUrl, audioDurationMs);
      // Pause nearest NPC immediately so they turn toward the player and listen
      const heldNpc = holdNearbyNpcForChat(simRef.current, player.playerId, 22);
      handleHudTick();

      const pFloor = player.insideFloor ?? 0;
      const nearby = simRef.current.npcs
        .filter((n) => {
          if (n.state === 'riding_bus' || n.state === 'driving_car') return false;
          if (player.activity === 'inside_building') {
            return (
              n.state === 'inside_building' &&
              n.insideBuildingId === player.activityTargetId &&
              (n.insideFloor ?? 0) === pFloor &&
              Math.hypot(n.x - player.x, n.z - player.z) < 12
            );
          }
          return n.state !== 'inside_building' && Math.hypot(n.x - player.x, n.z - player.z) < 12;
        })
        .sort(
          (a, b) =>
            Math.hypot(a.x - player.x, a.z - player.z) -
            Math.hypot(b.x - player.x, b.z - player.z),
        );

      const speaker = nearby[0] || heldNpc;
      if (!speaker) return;

      const bystander = nearby.find((n) => n.id !== speaker.id) || null;
      const asksForDate = /\b(date|go out with me|coffee together|hang out together|be my)\b/i.test(clean);
      const isFlirty = /\b(cute|pretty|handsome|love|flirt|kiss|gorgeous|hot|crush|marry)\b/i.test(clean);

      const pushNpcReplyToChat = (replyText: string) => {
        const entry: HumanChatEntry = {
          chatId: `npc_ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          playerId: speaker.id,
          senderName: `${speaker.name} (${speaker.personality.mbti})`,
          message: replyText,
          worldX: speaker.x,
          worldZ: speaker.z,
          createdMs: Date.now(),
        };
        setLocalNpcChats((prev) => [entry, ...prev].slice(0, 40));
      };

      const maybeTriggerDateAndRomance = (deltaAff: number, deltaRom: number) => {
        const extraRom = isFlirty ? Math.max(deltaRom, 7) : deltaRom;
        if (deltaAff !== 0 || extraRom !== 0) {
          setGameplay((prev) => applyRomanceChange(prev, speaker.id, deltaAff, extraRom));
        }
        if (asksForDate && extraRom >= 0) {
          const venue = DATE_VENUES[0];
          setGameplay((prev) => ({
            ...prev,
            activeDate: {
              npcId: speaker.id,
              npcName: speaker.name,
              venueId: venue.id,
              chemistry: 24,
              step: 0,
              completed: false,
            },
          }));
          soundFx.playRomanceChime();
          showFeedback(
            `${speaker.name.split(' ')[0]} said yes to a date! Follow the pink beacon to ${venue.name}!`,
          );
        } else if (extraRom >= 6) {
          soundFx.playRomanceChime();
        }
      };

      // Pull fast Gemini AI response (free-tier eco flash-lite) so chatting is always live via Enter
      if (!gemmaInFlightRef.current) {
        gemmaInFlightRef.current = true;
        setGemmaBusyNpcId(speaker.id);
        const rel = gameplay.romances[speaker.id];
        const history = localNpcChats
          .filter((c) => c.playerId === speaker.id || c.playerId === player.playerId)
          .slice(0, 4)
          .reverse()
          .map((c) => ({
            who: c.playerId === speaker.id ? speaker.name.split(' ')[0] : player.name.split(' ')[0],
            text: c.message,
          }));

        void streamNpcSpeech(
          {
            speaker,
            partnerName: player.name,
            playerMessage: clean,
            bystander,
            weather: aiWeatherLabel(simRef.current.weather),
            simTimeLabel: formatSimTime(getAlesundMinuteOfDay()),
            model: gemmaModel,
            romanceTier: rel?.tier,
            romanceScore: rel?.romance,
            history,
          },
          speaker.id,
        )
          .then((res) => {
            if (res.ok && res.result) {
              applyGemmaConversation(
                simRef.current,
                speaker.id,
                player.name,
                res.result,
                bystander?.id,
              );
              speaker.pauseForPlayerTimer = Math.max(speaker.pauseForPlayerTimer ?? 0, 18.0);
              const replyText = res.result.replyEn || res.result.replyNo;
              if (replyText) pushNpcReplyToChat(replyText);
              maybeTriggerDateAndRomance(
                res.result.deltaAffinity ?? 4,
                res.result.romanceDelta ?? (isFlirty ? 7 : 0),
              );
              if (res.usage) {
                setGameplay((prev) => ({
                  ...prev,
                  geminiUsage: {
                    ...prev.geminiUsage,
                    calls: prev.geminiUsage.calls + 1,
                    promptTokens: prev.geminiUsage.promptTokens + (res.usage?.promptTokens || 0),
                    outputTokens: prev.geminiUsage.outputTokens + (res.usage?.outputTokens || 0),
                    cacheHits: prev.geminiUsage.cacheHits + (res.cached ? 1 : 0),
                  },
                }));
              }
              syncLatestStory();
              handleHudTick();
            } else {
              // AI-only: never invent a scripted line when the provider fails.
              greetNpcFromPlayer(
                simRef.current,
                speaker.id,
                { playerId: player.playerId, x: player.x, z: player.z },
                player.name,
              );
              speaker.pauseForPlayerTimer = Math.max(speaker.pauseForPlayerTimer ?? 0, 18.0);
              if (res.error) setGemmaError(res.error);
              handleHudTick();
            }
          })
          .catch((err: unknown) => {
            greetNpcFromPlayer(
              simRef.current,
              speaker.id,
              { playerId: player.playerId, x: player.x, z: player.z },
              player.name,
            );
            speaker.pauseForPlayerTimer = Math.max(speaker.pauseForPlayerTimer ?? 0, 18.0);
            setGemmaError(err instanceof Error ? err.message : 'NPC AI reply failed');
            handleHudTick();
          })
          .finally(() => {
            gemmaInFlightRef.current = false;
            setGemmaBusyNpcId(null);
          });
      }
    },
    [
      gameplay.romances,
      gemmaModel,
      handleHudTick,
      localNpcChats,
      localPlayerId,
      sendCampusChat,
      showFeedback,
      streamNpcSpeech,
      syncLatestStory,
    ],
  );

  const handleSendCreatorChat = useCallback(
    (msg: string, audioDataUrl?: string | null, _audioDurationMs?: number) => {
      const authorName = fbStatus.user?.displayName || 'Campus Guest';
      void sendCreatorChat(authorName, msg, audioDataUrl);
      handleHudTick();
    },
    [fbStatus.user, handleHudTick, sendCreatorChat],
  );

  const cancelSimsQueue = useCallback(() => {
    pendingSimsActionRef.current = null;
    setActiveQueueLabel(null);
    if (localPlayerId) {
      const lp = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (lp) lp.waypoints = [];
    }
  }, [localPlayerId]);

  const queueSimsAction = useCallback(
    (
      label: string,
      targetX: number,
      targetZ: number,
      arriveDist: number,
      onArrive: () => void,
      run = false,
    ) => {
      if (!localPlayerId) return;
      const lp = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (!lp) return;
      if (lp.activity === 'arriving_car') {
        skipArrivalCar(lp);
      }
      const dist = Math.hypot(targetX - lp.x, targetZ - lp.z);
      if (dist <= arriveDist) {
        pendingSimsActionRef.current = null;
        setActiveQueueLabel(null);
        lp.waypoints = [];
        onArrive();
        return;
      }
      commandPlayerWalkTo(simRef.current, lp, targetX, targetZ, run);
      pendingSimsActionRef.current = { label, targetX, targetZ, arriveDist, onArrive };
      setActiveQueueLabel(label);
      handleHudTick();
    },
    [handleHudTick, localPlayerId],
  );

  const handlePlayWorldClick = useCallback(
    (hit: PlayWorldClickHit) => {
      if (!playModeActive || !localPlayerId) return;
      const s = simRef.current;
      const lp = s.players.find((p) => p.playerId === localPlayerId);
      if (!lp) return;

      // LEFT-CLICK = Inspect entity stats OR walk to clicked ground spot
      if (hit.button === 'left') {
        setSimsPieMenu(null);

        if (hit.kind === 'entity' && hit.ref) {
          if (hit.ref.type === 'player' && hit.ref.id === lp.playerId) return;
          if (hit.ref.type === 'hitbox') {
            const hb = s.hitboxes.find((h) => h.id === hit.ref?.id);
            if (hb && (hb.kind === 'tree' || hb.kind === 'terrace' || hb.kind === 'plaza')) {
              setSelectedRef(null);
              pendingSimsActionRef.current = null;
              setActiveQueueLabel(null);
              if (lp.activity !== 'driving_car') {
                if (lp.activity === 'arriving_car') skipArrivalCar(lp);
                commandPlayerWalkTo(s, lp, hit.worldX, hit.worldZ, hit.doubleClick);
                handleHudTick();
              }
              return;
            }
          }
          setSelectedRef(hit.ref);
          setInspectorMinimized(false);
          return;
        }

        // Left-click empty ground: close inspector and walk/jog there
        setSelectedRef(null);
        pendingSimsActionRef.current = null;
        setActiveQueueLabel(null);
        if (lp.activity === 'driving_car') return;
        if (lp.activity === 'arriving_car') {
          skipArrivalCar(lp);
        }
        commandPlayerWalkTo(s, lp, hit.worldX, hit.worldZ, hit.doubleClick);
        handleHudTick();
        return;
      }

      // RIGHT-CLICK = Animated radial Action Menu (physical actions ONLY — chatting/flirting/dating is via [Enter] chat!)
      if (hit.kind === 'ground') {
        setSimsPieMenu(null);
        return;
      }

      const ref = hit.ref;
      if (!ref) return;
      if (ref.type === 'player' && ref.id === lp.playerId) return;

      const actions: SimsPieAction[] = [];
      let title = 'Actions';
      let subtitle: string | undefined;
      let badge: string | undefined;

      if (ref.type === 'npc') {
        const npc = s.npcs.find((n) => n.id === ref.id);
        if (!npc) return;
        const firstName = npc.name.split(' ')[0];
        const rel = gameplay.romances[npc.id];
        title = npc.name;
        subtitle = `${npc.personality.mbti} · Press [Enter] to Chat`;
        badge = rel && rel.tier !== 'Stranger' ? `${rel.tier} (${Math.round(rel.romance)}%)` : npc.mood;

        actions.push({
          id: 'wave_npc',
          emoji: '👋',
          label: 'Wave',
          accent: 'default',
          onSelect: () =>
            queueSimsAction(`Wave to ${firstName}`, npc.x, npc.z, 4.4, () => {
              npc.pauseForPlayerTimer = Math.max(npc.pauseForPlayerTimer ?? 0, 18.0);
              npc.facing = Math.atan2(lp.x - npc.x, lp.z - npc.z);
              showFeedback(`Waved to ${firstName}! Press Enter to chat with them.`);
              handleHudTick();
            }),
        });
        actions.push({
          id: 'gift_coffee',
          emoji: '🎁',
          label: 'Give Gift (35 kr)',
          accent: 'money',
          disabled: gameplay.nok < 35,
          onSelect: () =>
            queueSimsAction(`Give Gift to ${firstName}`, npc.x, npc.z, 3.6, () => {
              setGameplay((prev) => {
                if (prev.nok < 35) return prev;
                const paid = addNokAndXp(prev, -35, 20);
                const withRel = applyRomanceChange(paid, npc.id, 12, 10);
                const rec = withRel.romances[npc.id];
                return {
                  ...withRel,
                  romances: {
                    ...withRel.romances,
                    [npc.id]: { ...rec, giftsGiven: (rec?.giftsGiven || 0) + 1 },
                  },
                };
              });
              npc.pauseForPlayerTimer = Math.max(npc.pauseForPlayerTimer ?? 0, 18.0);
              npc.facing = Math.atan2(lp.x - npc.x, lp.z - npc.z);
              soundFx.playRomanceChime();
              showFeedback(`Gave a warm café gift to ${firstName}! (+12 Affinity)`);
              handleHudTick();
            }),
        });
        actions.push({
          id: 'prank_npc',
          emoji: '😈',
          label: 'Foghorn Prank',
          accent: 'chaos',
          onSelect: () =>
            queueSimsAction(`Prank ${firstName}`, npc.x, npc.z, 4.2, () => {
              handleTriggerPrank('fire_alarm_prank');
            }),
        });
        const canWooHoo =
          (rel?.romance || 0) >= 65 ||
          ['Dating', 'Partner', 'Engaged'].includes(rel?.tier || '') ||
          npc.mood === 'Yr' ||
          npc.mood === 'Forelsket';
        if (canWooHoo) {
          actions.push({
            id: 'woohoo',
            emoji: '❤️‍🔥',
            label: 'WooHoo',
            accent: 'romance',
            onSelect: () =>
              queueSimsAction(`WooHoo with ${firstName}`, npc.x, npc.z, 3.8, () => {
                handleTriggerWooHoo(npc.id, npc.name);
              }),
          });
        }
      } else if (ref.type === 'car') {
        const car = s.cars.find((c) => c.id === ref.id);
        if (!car) return;
        title = car.id === 'car_player_personal' ? gameplay.carTuning.name : 'Campus Vehicle';
        subtitle = 'Drive, Customize or Freight';
        actions.push({
          id: 'drive_car',
          emoji: '🚗',
          label: 'Drive Car',
          accent: 'drive',
          onSelect: () =>
            queueSimsAction(
              'Drive Car',
              car.x,
              car.z,
              5.0,
              () => {
                const res = executePlayerInteraction(simRef.current, lp);
                if (!res.performed) {
                  summonPlayerPersonalCar(simRef.current, lp, gameplay.carTuning.paintColor);
                } else if (res.action === 'stole_car') {
                  addWantedHeat(gtaStateRef.current, 85, 'Borrowed a campus car GTA-style!', 40, -10);
                  soundFx.playWantedStar();
                }
                soundFx.playGearShift(true);
                showFeedback('Driving! WASD Steer · Space Drift · Shift Nitro · Click Exit Car');
                handleHudTick();
              },
              true,
            ),
        });
        actions.push({
          id: 'pimp_car',
          emoji: '🔧',
          label: 'Pimp My Car',
          accent: 'drive',
          onSelect: () => setGarageModalOpen(true),
        });
        actions.push({
          id: 'freight',
          emoji: '🚛',
          label: 'Freight Jobs',
          accent: 'money',
          onSelect: () => setGarageModalOpen(true),
        });
        actions.push({
          id: 'honk_prank',
          emoji: '📣',
          label: 'Honk Prank',
          accent: 'chaos',
          onSelect: () =>
            queueSimsAction('Honk Prank', car.x, car.z, 5.2, () => {
              handleTriggerPrank('horn_symphony');
            }),
        });
      } else if (ref.type === 'bus') {
        const bus = s.buses.find((b) => b.id === ref.id);
        if (!bus) return;
        title = bus.lineName;
        subtitle = 'Ålesund Campus Transit';
        actions.push({
          id: 'walk_bus',
          emoji: '🚌',
          label: 'Catch Bus',
          accent: 'drive',
          onSelect: () =>
            queueSimsAction('Catch Bus', bus.x, bus.z, 5.5, () => {
              handlePlayerInteract();
            }, true),
        });
        actions.push({
          id: 'honk_bus',
          emoji: '📣',
          label: 'Honk Prank',
          accent: 'chaos',
          onSelect: () => handleTriggerPrank('horn_symphony'),
        });
      } else if (ref.type === 'hitbox') {
        const hb = s.hitboxes.find((h) => h.id === ref.id);
        if (!hb) return;
        const spotX = hb.interactionSpotX ?? hb.x;
        const spotZ = hb.interactionSpotZ ?? hb.z + hb.halfD + 1.4;
        title = hb.label;

        if (hb.id === 'arcade_kiosk_ankeret') {
          subtitle = 'Club Penguin-Inspired Arcade';
          badge = '4 Mini-Games';
          actions.push({
            id: 'play_arcade',
            emoji: '🕹️',
            label: 'Play Arcade',
            accent: 'arcade',
            onSelect: () =>
              queueSimsAction('Play Club Arcade', spotX, spotZ, 3.2, () => {
                setArcadeModalOpen(true);
              }),
          });
          actions.push({
            id: 'walk_arcade',
            emoji: '🚶',
            label: 'Walk Here',
            accent: 'default',
            onSelect: () => commandPlayerWalkTo(s, lp, spotX, spotZ, false),
          });
        } else if (hb.id === 'garage_kiosk_lot') {
          subtitle = 'Tuning, Manual/Auto & Freight';
          badge = gameplay.carTuning.name;
          actions.push({
            id: 'open_garage',
            emoji: '🔧',
            label: 'Pimp My Car',
            accent: 'drive',
            onSelect: () =>
              queueSimsAction('Visit Auto Works', spotX, spotZ, 3.6, () => {
                setGarageModalOpen(true);
              }),
          });
          actions.push({
            id: 'summon_ride',
            emoji: '🚗',
            label: 'Summon & Drive',
            accent: 'drive',
            onSelect: () => {
              summonPlayerPersonalCar(simRef.current, lp, gameplay.carTuning.paintColor);
              drivingTelemetryRef.current.fuel = Math.max(40, drivingTelemetryRef.current.fuel);
              soundFx.playGearShift(true);
              showFeedback(`Summoned ${gameplay.carTuning.name}! WASD Drive • Space Drift • Shift Nitro!`);
              handleHudTick();
            },
          });
          actions.push({
            id: 'freight_desk',
            emoji: '🚛',
            label: 'Freight Jobs',
            accent: 'money',
            onSelect: () =>
              queueSimsAction('Check Freight Board', spotX, spotZ, 3.6, () => {
                setGarageModalOpen(true);
              }),
          });
          actions.push({
            id: 'donut_prank',
            emoji: '🔥',
            label: 'Drift Donut Prank',
            accent: 'chaos',
            onSelect: () => handleTriggerPrank('burnout_donut'),
          });
        } else if (hb.kind === 'vending' || hb.id.startsWith('vending_')) {
          const machine = gameplay.vendingMachines.find((m) => m.id === hb.id);
          subtitle = machine?.owned ? 'Your Vending Empire' : 'Campus Vending Machine';
          badge = machine?.owned ? `${machine.cashboxNok} kr cashbox` : 'Buy / Snack';
          actions.push({
            id: 'manage_vending',
            emoji: '🏪',
            label: 'Manage Tycoon',
            accent: 'money',
            onSelect: () =>
              queueSimsAction(`Manage ${hb.label}`, spotX, spotZ, 3.2, () => {
                setVendingFocusId(hb.id);
                setVendingModalOpen(true);
                soundFx.playVending();
              }),
          });
          actions.push({
            id: 'buy_snack',
            emoji: '🥤',
            label: 'Buy Snack (30 kr)',
            accent: 'default',
            disabled: gameplay.nok < 30,
            onSelect: () =>
              queueSimsAction('Grab Cold Snack', spotX, spotZ, 3.2, () => {
                setGameplay((prev) => (prev.nok >= 30 ? addNokAndXp(prev, -30, 5) : prev));
                if (lp.needs) {
                  lp.needs.hunger = Math.min(100, lp.needs.hunger + 22);
                  lp.needs.energy = Math.min(100, lp.needs.energy + 18);
                }
                soundFx.playVending();
                showFeedback('Grabbed a cold snack from the vending machine!');
                handleHudTick();
              }),
          });
          actions.push({
            id: 'shake_vending',
            emoji: '💥',
            label: 'Shake Machine',
            accent: 'chaos',
            onSelect: () =>
              queueSimsAction('Shake Vending Machine', spotX, spotZ, 3.2, () => {
                handleTriggerPrank('vending_shake');
              }),
          });
        } else if (hb.id === 'wardrobe_tent') {
          subtitle = 'Nordic Campus Outfits';
          actions.push({
            id: 'open_wardrobe',
            emoji: '👕',
            label: 'Change Outfit',
            accent: 'default',
            onSelect: () =>
              queueSimsAction('Change Outfit', spotX, spotZ, 3.4, () => {
                setWardrobeOpen(true);
              }),
          });
        } else if (hb.kind === 'bench') {
          subtitle = 'Take a Fjord Breather';
          actions.push({
            id: 'sit_bench',
            emoji: '🪑',
            label: 'Sit & Relax',
            accent: 'default',
            onSelect: () =>
              queueSimsAction(`Sit at ${hb.label}`, spotX, spotZ, 2.8, () => {
                handlePlayerInteract();
              }),
          });
        } else if (hb.kind === 'building' || hb.kind === 'house' || hb.kind === 'boathouse') {
          subtitle = hb.description?.slice(0, 36) || 'NTNU Campus Landmark';
          actions.push({
            id: 'enter_bldg',
            emoji: '🚪',
            label: 'Go Inside',
            accent: 'default',
            onSelect: () =>
              queueSimsAction(`Enter ${hb.label}`, spotX, spotZ, 4.2, () => {
                handlePlayerInteract();
              }),
          });
          if (hb.id === 'bldg_ankeret') {
            actions.push({
              id: 'ankeret_arcade',
              emoji: '🕹️',
              label: 'Club Arcade',
              accent: 'arcade',
              onSelect: () =>
                queueSimsAction('Play Club Arcade', 14.4, 39.2, 3.5, () => {
                  setArcadeModalOpen(true);
                }),
            });
          }
          if (hb.kind === 'boathouse') {
            actions.push({
              id: 'kayak_game',
              emoji: '🛶',
              label: 'Kayak Surfer',
              accent: 'arcade',
              onSelect: () =>
                queueSimsAction('Play Kayak Surfer', spotX, spotZ, 4.4, () => {
                  setArcadeModalOpen(true);
                }),
            });
          }
          if (hb.id === 'bldg_nmk') {
            actions.push({
              id: 'nmk_foghorn',
              emoji: '🚨',
              label: 'Foghorn Prank',
              accent: 'chaos',
              onSelect: () =>
                queueSimsAction('Trigger NMK Foghorn', spotX, spotZ, 4.8, () => {
                  handleTriggerPrank('fire_alarm_prank');
                }),
            });
          }
        } else if (hb.kind === 'tree' || hb.kind === 'terrace' || hb.kind === 'plaza') {
          // Decorative foliage/scenery acts like ground in Sims Play Mode (walk there instead of popping a fake menu!)
          setSimsPieMenu(null);
          pendingSimsActionRef.current = null;
          setActiveQueueLabel(null);
          if (lp.activity !== 'driving_car') {
            commandPlayerWalkTo(s, lp, hit.worldX, hit.worldZ, hit.doubleClick);
            handleHudTick();
          }
          return;
        } else {
          subtitle = 'Campus Object';
          actions.push({
            id: 'use_obj',
            emoji: '✨',
            label: 'Interact',
            accent: 'default',
            onSelect: () =>
              queueSimsAction(`Use ${hb.label}`, spotX, spotZ, 3.2, () => {
                handlePlayerInteract();
              }),
          });
          actions.push({
            id: 'walk_obj',
            emoji: '🚶',
            label: 'Walk Here',
            accent: 'default',
            onSelect: () => commandPlayerWalkTo(s, lp, hit.worldX, hit.worldZ, false),
          });
        }
      } else if (ref.type === 'player') {
        const other = s.players.find((p) => p.playerId === ref.id);
        if (!other) return;
        title = other.name;
        subtitle = other.role;
        actions.push({
          id: 'walk_player',
          emoji: '👋',
          label: 'Walk Over & Wave',
          accent: 'default',
          onSelect: () =>
            queueSimsAction(`Meet ${other.name}`, other.x, other.z, 3.5, () => {
              showFeedback(`Waved hi to ${other.name}!`);
            }),
        });
      }

      if (actions.length === 0) return;
      setSimsPieMenu({
        screenX: hit.screenX,
        screenY: hit.screenY,
        title,
        subtitle,
        badge,
        actions,
      });
    },
    [
      gameplay.carTuning.name,
      gameplay.carTuning.paintColor,
      gameplay.nok,
      gameplay.romances,
      gameplay.vendingMachines,
      handleHudTick,
      handlePlayerInteract,
      handleTriggerPrank,
      handleTriggerWooHoo,
      localPlayerId,
      playModeActive,
      queueSimsAction,
      showFeedback,
    ],
  );

  // Keyboard shortcuts & Play Mode WASD/Arrows/Driving (zero [E] interact & zero 1st-person POV)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      if (!isPlaying) return;

      if (isPlaying && (e.key === 'h' || e.key === 'H')) {
        const lp = simRef.current.players.find((p) => p.playerId === localPlayerId);
        if (playModeActive && !modalBlocking && lp?.activity === 'driving_car') {
          e.preventDefault();
          soundFx.playHorn();
          showFeedback('Beep beep! Honked campus horn!');
          return;
        }
        setZenMode((z) => !z);
        return;
      }

      if (
        isPlaying &&
        !modalBlocking &&
        (e.code === 'KeyW' ||
          e.code === 'KeyA' ||
          e.code === 'KeyS' ||
          e.code === 'KeyD' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'ShiftLeft' ||
          e.code === 'ShiftRight')
      ) {
        if (e.code.startsWith('Arrow')) e.preventDefault();
        if (playModeActive && pendingSimsActionRef.current) {
          pendingSimsActionRef.current = null;
          setActiveQueueLabel(null);
        }
        setSimsPieMenu(null);
        pressedKeysRef.current.add(e.code);
        recomputePlayerInput();
        return;
      }

      if (isPlaying && playModeActive && !modalBlocking) {
        const lp = simRef.current.players.find((p) => p.playerId === localPlayerId);
        if (
          e.code === 'ControlLeft' ||
          e.code === 'ControlRight' ||
          e.code === 'KeyC' ||
          e.code === 'Space'
        ) {
          if (e.code === 'Space') e.preventDefault();
          pressedKeysRef.current.add(e.code);
          recomputePlayerInput();
          return;
        }
        if (e.code === 'KeyG') {
          e.preventDefault();
          setGarageModalOpen(true);
          return;
        }
        if (lp?.activity === 'driving_car' && drivingTelemetryRef.current.transmission === 'manual') {
          if (e.code === 'KeyQ') {
            e.preventDefault();
            shiftGear(drivingTelemetryRef.current, -1);
            soundFx.playGearShift(false);
            handleHudTick();
            return;
          }
          if (e.code === 'KeyX') {
            e.preventDefault();
            shiftGear(drivingTelemetryRef.current, 1);
            soundFx.playGearShift(true);
            handleHudTick();
            return;
          }
          if (e.code === 'KeyR') {
            e.preventDefault();
            drivingTelemetryRef.current.gear = -1;
            soundFx.playGearShift(false);
            handleHudTick();
            return;
          }
          if (e.code === 'Digit0') {
            e.preventDefault();
            drivingTelemetryRef.current.gear = 0;
            handleHudTick();
            return;
          }
          if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
            e.preventDefault();
            const g = Number(e.code.replace('Digit', ''));
            drivingTelemetryRef.current.gear = g;
            soundFx.playGearShift(true);
            handleHudTick();
            return;
          }
        }
        if (e.code === 'KeyF') {
          if (lp?.godModeActive) {
            e.preventDefault();
            handleToggleFlight();
            return;
          }
        }
        if (e.key === 'Escape') {
          if (simsPieMenu) setSimsPieMenu(null);
          else if (selectedRef) setSelectedRef(null);
          else if (chatNpcId) setChatNpcId(null);
          else handleExitPlayMode();
          return;
        }
      }

      if (isPlaying && !playModeActive && !modalBlocking) {
        if (e.key === 'm' || e.key === 'M') {
          setMoveMode((m) => !m);
          setSelectedBuildType(null);
          setDemolishMode(false);
        } else if ((e.key === 'r' || e.key === 'R') && selectedBuildType) {
          setBuildRotationDeg((deg) => (deg + 45) % 360);
        } else if (e.key === 'Escape') {
          if (moveMode) setMoveMode(false);
          else if (selectedBuildType) setSelectedBuildType(null);
          else if (demolishMode) setDemolishMode(false);
          else if (selectedRef) handleSelectEntity(null);
          else if (searchOpen) setSearchOpen(false);
          else if (storiesOpen) setStoriesOpen(false);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (pressedKeysRef.current.has(e.code)) {
        pressedKeysRef.current.delete(e.code);
        recomputePlayerInput();
      }
    };

    const onBlur = () => {
      if (pressedKeysRef.current.size > 0) {
        pressedKeysRef.current.clear();
        recomputePlayerInput();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    isPlaying,
    playModeActive,
    modalBlocking,
    localPlayerId,
    handleExitPlayMode,
    handleHudTick,
    handleToggleFlight,
    recomputePlayerInput,
    showFeedback,
    simsPieMenu,
    chatNpcId,
    moveMode,
    selectedBuildType,
    demolishMode,
    selectedRef,
    searchOpen,
    storiesOpen,
    handleSelectEntity,
  ]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      syncLatestStory();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isPlaying, syncLatestStory]);

  const sim = simRef.current;

  const combinedStories = useMemo(() => {
    void hudVersion;
    const seen = new Set<string>();
    const merged = [...sim.stories, ...fbStatus.remoteStories].filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    merged.sort((a, b) => b.createdMs - a.createdMs);
    return merged.slice(0, 30);
  }, [hudVersion, sim.stories, fbStatus.remoteStories]);

  const localPlayer = localPlayerId
    ? sim.players.find((p) => p.playerId === localPlayerId) || null
    : null;

  const nearbyNpcName = useMemo(() => {
    void hudVersion;
    if (!playModeActive || !localPlayer) return null;
    const pFloor = localPlayer.insideFloor ?? 0;
    let bestName: string | null = null;
    let bestDist = 10.0;
    for (const n of sim.npcs) {
      if (n.state === 'driving_car' || n.state === 'riding_bus') continue;
      if (localPlayer.activity === 'inside_building') {
        if (
          n.state !== 'inside_building' ||
          n.insideBuildingId !== localPlayer.activityTargetId ||
          (n.insideFloor ?? 0) !== pFloor
        ) {
          continue;
        }
      } else if (n.state === 'inside_building') {
        continue;
      }
      const d = Math.hypot(n.x - localPlayer.x, n.z - localPlayer.z);
      if (d < bestDist) {
        bestDist = d;
        bestName = n.name.split(' ')[0];
      }
    }
    return bestName;
  }, [hudVersion, localPlayer, playModeActive, sim.npcs]);

  const mergedPlayChats = useMemo(() => {
    const merged = [...localNpcChats, ...fbStatus.chats];
    merged.sort((a, b) => b.createdMs - a.createdMs);
    return merged.slice(0, 50);
  }, [fbStatus.chats, localNpcChats]);

  const myUid = fbStatus.user ? fbStatus.user.uid : null;
  const pendingIncomingCount = fbStatus.friendships.filter(
    (f) => f.status === 'pending' && f.requesterUid !== myUid,
  ).length;
  const unreadInboxCount = fbStatus.inbox.filter(
    (m) => m.recipientUid === myUid && !m.read,
  ).length;
  const socialBadgeCount = pendingIncomingCount + unreadInboxCount;

  const handleSelectWeather = useCallback(
    (w: WeatherType) => {
      setAlesundLiveWeather(false);
      setCampusWeather(simRef.current, w);
      handleHudTick();
      void broadcastWorldSnapshot(true);
    },
    [broadcastWorldSnapshot, handleHudTick],
  );

  const handleTriggerEvent = useCallback(
    (ev: CampusEventType) => {
      triggerCampusEvent(simRef.current, ev);
      handleHudTick();
      void broadcastWorldSnapshot(true);
      syncLatestStory();
    },
    [broadcastWorldSnapshot, handleHudTick, syncLatestStory],
  );

  const handlePlaceBuildItem = useCallback(
    (itemType: BuiltItemType, x: number, z: number, rotation: number) => {
      const builderName = fbStatus.user?.displayName || 'Campus Guest';
      const placed = placeBuiltItem(simRef.current, itemType, x, z, rotation, builderName);
      if (placed) {
        handleHudTick();
        void publishBuildItem(placed);
      }
    },
    [fbStatus.user, handleHudTick, publishBuildItem],
  );

  const handleRemoveBuildItem = useCallback(
    (buildId: string) => {
      const removed = removeBuiltItem(simRef.current, buildId);
      if (removed) {
        if (selectedRef?.type === 'hitbox' && selectedRef.id === buildId) {
          handleSelectEntity(null);
        }
        handleHudTick();
        void deleteBuildItem(buildId);
      }
    },
    [deleteBuildItem, handleHudTick, handleSelectEntity, selectedRef],
  );

  const handleDeleteEntity = useCallback(
    (ref: SelectedEntityRef) => {
      if (!ref) return;
      if (ref.type === 'player') {
        if (!fbStatus.isAdmin) return;
        void adminDeletePlayer(ref.id).then((ok) => {
          if (ok) handleSelectEntity(null);
        });
        return;
      }
      if (ref.type === 'hitbox' && ref.id.startsWith('build_')) {
        handleRemoveBuildItem(ref.id);
        return;
      }
      const deleted = deleteWorldEntity(simRef.current, ref, fbStatus.isAdmin);
      if (deleted) {
        handleSelectEntity(null);
        handleHudTick();
        void broadcastWorldSnapshot(true);
      }
    },
    [adminDeletePlayer, broadcastWorldSnapshot, fbStatus.isAdmin, handleHudTick, handleRemoveBuildItem, handleSelectEntity],
  );

  const handleSparkThought = useCallback(
    (npcId: string, textNo: string, textEn: string, mood?: MoodType) => {
      const sparked = sparkNpcThought(simRef.current, npcId, textNo, textEn, mood);
      if (sparked) {
        handleHudTick();
        void broadcastWorldSnapshot(true);
        syncLatestStory();
      }
    },
    [broadcastWorldSnapshot, handleHudTick, syncLatestStory],
  );

  const handleMoveEntity = useCallback(
    (ref: SelectedEntityRef, x: number, z: number) => {
      if (!ref) return;
      if (ref.type === 'player') {
        if (!fbStatus.isAdmin) return;
        void adminMovePlayer(ref.id, x, z);
        return;
      }
      const moved = moveWorldEntity(simRef.current, ref, x, z, fbStatus.isAdmin);
      if (!moved) return;
      handleHudTick();
      if (ref.type === 'hitbox' && ref.id.startsWith('build_')) {
        const built = simRef.current.builtItems.find((b) => b.id === ref.id);
        if (built) {
          void updateBuildItemPosition(built.id, built.x, built.z, built.rotation);
        }
      } else {
        void broadcastWorldSnapshot(true);
      }
    },
    [adminMovePlayer, broadcastWorldSnapshot, fbStatus.isAdmin, handleHudTick, updateBuildItemPosition],
  );

  const handleJumpToLocation = useCallback(
    (x: number, z: number) => {
      if (playModeActive) return;
      handleSelectEntity(null);
      setCameraJumpTarget({ x, z, nonce: Date.now() });
    },
    [handleSelectEntity, playModeActive],
  );

  return (
    <main
      data-play-mode={playModeActive ? 'play' : 'free'}
      data-player-pos={localPlayer ? `${localPlayer.x.toFixed(1)},${localPlayer.z.toFixed(1)}` : ''}
      className="relative w-screen h-screen overflow-hidden bg-[#7DC4EA] select-none"
    >
      <CampusViewport
        simRef={simRef}
        isPlaying={isPlaying}
        timeScale={1}
        selectedRef={selectedRef}
        followSelected={followSelected}
        playModeActive={playModeActive}
        localPlayerId={localPlayerId}
        playerInputRef={playerInputRef}
        themeTokens={themeTokens}
        cameraJumpTarget={cameraJumpTarget}
        peekBuildingId={playModeActive ? null : peekBuildingId}
        peekFloor={playModeActive ? 0 : peekFloor}
        buildTool={playModeActive ? null : selectedBuildType}
        demolishMode={playModeActive ? false : demolishMode}
        moveMode={playModeActive ? false : moveMode}
        buildRotation={(buildRotationDeg * Math.PI) / 180}
        onPlaceBuildItem={handlePlaceBuildItem}
        onRemoveBuildItem={handleRemoveBuildItem}
        onMoveEntity={handleMoveEntity}
        onSelectEntity={handleSelectEntity}
        onPlayWorldClick={handlePlayWorldClick}
        onHudTick={handleHudTick}
        onPlayerSyncTick={syncLocalPlayerThrottle}
        modalOpen={modalBlocking}
        isAdmin={fbStatus.isAdmin}
        carTuningRef={carTuningRef}
        drivingTelemetryRef={drivingTelemetryRef}
        gtaStateRef={gtaStateRef}
        waypointTargetRef={waypointTargetRef}
        datePartnerNpcIdRef={datePartnerNpcIdRef}
        onCarCollision={handleCarCollision}
      />

      <VersionBadge />

      {!isPlaying ? (
        <TitleScreen
          onStart={handleStart}
          themeTokens={themeTokens}
        />
      ) : (
        <>
          <OfflineIndicator themeTokens={themeTokens} />

          <TopBarHUD
            liveTimeLabel={liveSkyLabel}
            liveDateLabel={liveDateLabel}
            liveIsNight={liveSkyIsNight}
            weather={sim.weather}
            onSelectWeather={handleSelectWeather}
            alesundLiveWeather={alesundLiveWeather}
            onToggleAlesundLive={() => setAlesundLiveWeather((v) => !v)}
            alesundTempC={alesundTempC}
            alesundCondition={alesundCondition}
            playModeActive={playModeActive}
            localPlayer={localPlayer}
            insideBuildingSpec={
              localPlayer?.activity === 'inside_building' && localPlayer.activityTargetId
                ? getBuildingInteriorSpec(localPlayer.activityTargetId)
                : null
            }
            socialBadgeCount={socialBadgeCount}
            feedbackBanner={playFeedback}
            onResumePlayOrCreate={handleClickPortrait}
            onLeaveBodyOrCreator={handleExitPlayMode}
            onEditCharacter={() => {
              setSetupModalMode('edit');
              setSetupModalOpen(true);
            }}
            onOpenWardrobe={() => setWardrobeOpen(true)}
            onOpenFriends={() => setFriendsOpen(true)}
            onChangeFloor={(targetFloor) => {
              if (!localPlayer) return;
              if (changeIndoorFloor(simRef.current, localPlayer, targetFloor)) {
                showFeedback(`Moved to ${floorCode(targetFloor)}`);
                void publishOrUpdatePlayer(localPlayer);
                handleHudTick();
              }
            }}
            onExitBuilding={() => {
              if (!localPlayer) return;
              exitIndoorBuilding(simRef.current, localPlayer);
              showFeedback('Stepped outdoors onto campus!');
              void publishOrUpdatePlayer(localPlayer);
              handleHudTick();
            }}
            storiesOpen={storiesOpen}
            onToggleStories={() => {
              setStoriesOpen((s) => {
                if (!s) setSearchOpen(false);
                return !s;
              });
            }}
            searchOpen={searchOpen}
            onToggleSearch={() => {
              setSearchOpen((s) => {
                if (!s) setStoriesOpen(false);
                return !s;
              });
            }}
            zenMode={zenMode}
            onToggleZen={() => setZenMode((z) => !z)}
            isAdmin={fbStatus.isAdmin}
            userDisplayName={
              fbStatus.user
                ? fbStatus.user.displayName || fbStatus.user.email || 'Account'
                : null
            }
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onOpenAdminPanel={() => setAdminPanelOpen(true)}
            themeTokens={themeTokens}
          />

          {fbStatus.banNotice && !zenMode && (
            <div
              role="alert"
              className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-2xl bg-rose-600 text-white border border-rose-800 shadow-lg px-3.5 py-2 text-xs font-extrabold max-w-[92vw]"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{fbStatus.banNotice}</span>
              <button
                type="button"
                onClick={dismissBanNotice}
                aria-label="Dismiss ban notice"
                className="p-0.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {fbStatus.onlineFriendAlert && !zenMode && (
            <div
              role="status"
              className={`fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-2xl ${themeTokens.surface} border-2 border-emerald-500 ${themeTokens.shadow} ${themeTokens.ink} px-3 py-1.5 text-xs font-extrabold max-w-[92vw]`}
            >
              <Bell className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{fbStatus.onlineFriendAlert.name} is online on campus!</span>
              <button
                type="button"
                onClick={dismissFriendAlert}
                aria-label="Dismiss friend alert"
                className={`p-0.5 rounded-lg ${themeTokens.surfaceAlt} cursor-pointer`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {fbStatus.syncError && !zenMode && (
            <div
              role="alert"
              className={`fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-3 py-1.5 text-xs font-bold max-w-[90vw]`}
            >
              <span>{fbStatus.syncError}</span>
              <button
                type="button"
                onClick={clearSyncError}
                aria-label="Dismiss notice"
                className={`p-0.5 rounded-lg ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} cursor-pointer`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!zenMode && (
            <>
              {playModeActive && localPlayer ? (
                <>
                  <PlayModeControls
                    player={localPlayer}
                    modalBlocking={modalBlocking}
                    activeQueueLabel={activeQueueLabel}
                    onCancelQueue={cancelSimsQueue}
                    onSkipArrival={() => {
                      skipArrivalCar(localPlayer);
                      handleHudTick();
                    }}
                    onExitActivity={handlePlayerInteract}
                    onToggleFlight={handleToggleFlight}
                    onSelectHeldBuildItem={handleSelectHeldBuildItem}
                    onPlaceHeldItem={handlePlaceHeldItem}
                    chats={mergedPlayChats}
                    onSendChat={handleSendPlayChat}
                    onChatFocusChange={(focused) => {
                      if (focused && localPlayerId) {
                        holdNearbyNpcForChat(simRef.current, localPlayerId, 24);
                      }
                    }}
                    nearbyNpcName={nearbyNpcName}
                    playerNok={gameplay.nok}
                    themeTokens={themeTokens}
                  />

                  {!modalBlocking && (
                    <SimsPieMenu
                      menu={simsPieMenu}
                      onClose={() => setSimsPieMenu(null)}
                    />
                  )}
                </>
              ) : (
                <>
                  <BottomDock
                    activeEvent={sim.activeEvent}
                    onTriggerEvent={handleTriggerEvent}
                    selectedBuildType={selectedBuildType}
                    onSelectBuildType={(type) => {
                      setSelectedBuildType(type);
                      if (type) {
                        setMoveMode(false);
                        handleSelectEntity(null);
                      }
                    }}
                    demolishMode={demolishMode}
                    onToggleDemolish={() => {
                      setDemolishMode((d) => !d);
                      setSelectedBuildType(null);
                      setMoveMode(false);
                    }}
                    moveMode={moveMode}
                    onToggleMove={() => {
                      setMoveMode((m) => !m);
                      setSelectedBuildType(null);
                      setDemolishMode(false);
                    }}
                    buildRotationDeg={buildRotationDeg}
                    onRotateBuild={() => setBuildRotationDeg((deg) => (deg + 45) % 360)}
                    builtCount={sim.builtItems.length}
                    chats={fbStatus.chats}
                    localPlayerId={localPlayerId}
                    onSendChat={handleSendCreatorChat}
                    modalBlocking={modalBlocking}
                    themeTokens={themeTokens}
                  />

                  <PeopleSearch
                    open={searchOpen}
                    onClose={() => setSearchOpen(false)}
                    npcs={sim.npcs}
                    selectedNpcId={selectedRef?.type === 'npc' ? selectedRef.id : null}
                    themeTokens={themeTokens}
                    onSelectNpc={(id) => {
                      handleSelectEntity({ type: 'npc', id });
                      setSearchOpen(false);
                    }}
                  />
                </>
              )}

              <EntityInspector
                sim={sim}
                selectedRef={selectedRef}
                followSelected={followSelected}
                onToggleFollow={() => setFollowSelected((f) => !f)}
                minimized={inspectorMinimized}
                onToggleMinimize={() => setInspectorMinimized((m) => !m)}
                onSelectEntity={handleSelectEntity}
                onDeleteEntity={handleDeleteEntity}
                onSparkThought={handleSparkThought}
                onClose={() => handleSelectEntity(null)}
                playModeActive={playModeActive}
                localPlayerId={localPlayerId}
                myUid={myUid}
                isAnonymousUser={!fbStatus.user}
                friendships={fbStatus.friendships}
                peekBuildingId={peekBuildingId}
                peekFloor={peekFloor}
                onTogglePeekInterior={(buildingId) => {
                  setPeekFloor(0);
                  setPeekBuildingId((curr) => (curr === buildingId ? null : buildingId));
                }}
                onChangePeekFloor={(nextFloor) => setPeekFloor(nextFloor)}
                gemmaStatus={{
                  configured: gemmaConfigured,
                  model: gemmaModel,
                  busyNpcId: gemmaBusyNpcId,
                  lastError: gemmaError,
                }}
                onChangeGemmaModel={setGemmaModel}
                onSayHiToNpc={handleSayHiToNpc}
                onSendFriendRequest={async (target) => {
                  if (!localPlayer) return false;
                  if (!target.ownerUid || target.ownerUid === 'guest') {
                    showFeedback('Only signed-in players can receive friend requests.');
                    return false;
                  }
                  const ok = await sendFriendRequest(
                    { uid: target.ownerUid, name: target.name },
                    localPlayer,
                  );
                  if (ok) showFeedback(`Friend request sent to ${target.name}!`);
                  return ok;
                }}
                onRespondFriendRequest={async (friendshipId, accept) => {
                  const ok = await respondFriendRequest(friendshipId, accept);
                  if (ok) showFeedback(accept ? 'Friend added!' : 'Request declined.');
                  return ok;
                }}
                onOpenFriendsModal={() => setFriendsOpen(true)}
                onOpenAuthModal={() => setAuthModalOpen(true)}
                isAdmin={fbStatus.isAdmin}
                rolesList={fbStatus.rolesList}
                onAdminMovePlayer={(pid, x, z) => {
                  void adminMovePlayer(pid, x, z).then((ok) => {
                    if (ok) {
                      showFeedback('Moved player to Ankeret Plaza');
                      handleHudTick();
                    }
                  });
                }}
                onAdminDeletePlayer={(pid) => {
                  void adminDeletePlayer(pid).then((ok) => {
                    if (ok) handleSelectEntity(null);
                  });
                }}
                onAdminKickPlayer={(pid) => {
                  void adminKickPlayer(pid, 'Removed from Play Mode by campus administrator.').then((ok) => {
                    if (ok) showFeedback('Kicked player out of Play Mode.');
                  });
                }}
                onAdminBanAccount={(uid, email) => {
                  void adminBanAccount(uid, `Suspended account ${email || uid}.`).then((ok) => {
                    if (ok) showFeedback(`Banned account ${uid}.`);
                  });
                }}
                onAdminSetRole={(uid, email, grant) => {
                  void adminSetRole(uid, email, grant).then((ok) => {
                    if (ok) showFeedback(grant ? 'Promoted account to Admin.' : 'Revoked Admin.');
                  });
                }}
                themeTokens={themeTokens}
              />

              <StoriesDrawer
                open={storiesOpen}
                onClose={() => setStoriesOpen(false)}
                stories={combinedStories}
                notes={fbStatus.notes}
                isSignedIn={Boolean(fbStatus.user)}
                onSignIn={() => setAuthModalOpen(true)}
                onJumpToLocation={handleJumpToLocation}
                onPostNote={(landmark, message) =>
                  postLandmarkNote({
                    noteId: `note_${Date.now()}`,
                    authorUid: fbStatus.user?.uid ?? 'guest',
                    authorName: localPlayer?.name ?? 'Campus Guest',
                    targetLandmark: landmark,
                    message,
                    createdAtLabel: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  })
                }
                themeTokens={themeTokens}
              />
            </>
          )}

          <PlayerSetupModal
            open={setupModalOpen}
            mode={setupModalMode}
            initialProfile={setupModalMode !== 'create' ? localPlayer : null}
            userDisplayName={
              fbStatus.user
                ? fbStatus.user.displayName || fbStatus.user.email || null
                : null
            }
            themeTokens={themeTokens}
            onCancel={() => setSetupModalOpen(false)}
            onConfirm={handleConfirmPlayerSetup}
          />

          <AuthModal
            open={authModalOpen}
            user={fbStatus.user}
            isAdmin={fbStatus.isAdmin}
            themeTokens={themeTokens}
            onClose={() => setAuthModalOpen(false)}
            onSignInGoogle={signInHost}
            onSignInApple={signInApple}
            onSignInPassword={signInWithPassword}
            onSignUpPassword={signUpWithPassword}
            onResetPassword={resetPasswordByIdentifier}
            onResendVerification={resendVerificationEmail}
            onRefreshUser={refreshAuthUser}
            onSignOut={signOutHost}
            providers={fbStatus.providers}
            authNotice={fbStatus.authNotice}
            pendingResetToken={fbStatus.pendingResetToken}
            onConfirmPasswordReset={confirmPasswordReset}
            onClearResetToken={clearPendingResetToken}
            onClearAuthNotice={clearAuthNotice}
          />

          <AdminPanelModal
            open={adminPanelOpen}
            isAdmin={fbStatus.isAdmin}
            localPlayerId={localPlayerId}
            playModeActive={playModeActive}
            players={fbStatus.remotePlayers}
            remoteBuildsCount={fbStatus.remoteBuilds.length}
            chats={fbStatus.chats}
            notes={fbStatus.notes}
            stories={combinedStories}
            rolesList={fbStatus.rolesList}
            bansList={fbStatus.bansList}
            themeTokens={themeTokens}
            onClose={() => setAdminPanelOpen(false)}
            onMovePlayer={adminMovePlayer}
            onDeletePlayer={adminDeletePlayer}
            onKickPlayer={(playerId, reason) =>
              adminKickPlayer(playerId, reason || 'Removed from Play Mode by campus administrator.')
            }
            onBanAccount={(uid, email, reason) =>
              adminBanAccount(uid, reason || `Suspended account ${email || uid}.`)
            }
            onUnbanAccount={adminUnbanAccount}
            onSetRole={adminSetRole}
            onPurgeStalePlayers={adminPurgeStalePlayers}
            onUnstickTraffic={() => {
              unstickAllVehicles(simRef.current);
              handleHudTick();
              showFeedback('All campus traffic unstuck!');
            }}
            onClearAllBuilds={adminClearAllBuilds}
            onDeleteChat={adminDeleteChat}
            onDeleteNote={adminDeleteNote}
            onDeleteStory={adminDeleteStory}
            onSwitchCreatorMode={handleExitPlayMode}
            onSwitchPlayMode={() => {
              if (!localPlayerId) {
                setSetupModalMode('create');
                setSetupModalOpen(true);
              } else if (!playModeActive) {
                handleClickPortrait();
              }
            }}
            onTeleportTo={(x, z, label) => {
              if (playModeActive && localPlayerId) {
                const pl = simRef.current.players.find((p) => p.playerId === localPlayerId);
                if (pl) {
                  pl.x = x;
                  pl.z = z;
                  pl.netX = x;
                  pl.netZ = z;
                  pl.activity = 'walking';
                  void publishOrUpdatePlayer(pl);
                  handleHudTick();
                  showFeedback(`Teleported to ${label}`);
                }
              } else {
                setCameraJumpTarget({ x, z, nonce: Date.now() });
                showFeedback(`Jumped camera to ${label}`);
              }
            }}
          />

          {/* Play Mode-only HUD Overlays: GTA Wanted Stars (only when wanted), Driving Telemetry & Dating/WooHoo */}
          {!zenMode && playModeActive && localPlayer && (
            <>
              <GtaHudOverlay
                gta={gtaStateRef.current}
                playerNok={gameplay.nok}
                onPayBribe={() => {
                  const cost = Math.max(90, gtaStateRef.current.wantedStars * 95);
                  if (gameplay.nok < cost) return;
                  setGameplay((prev) => addNokAndXp(prev, -cost, 0));
                  clearWantedState(gtaStateRef.current, 'free');
                  soundFx.playCoin();
                  showFeedback(`Paid ${cost} NOK campus fine. Wanted level cleared!`);
                  handleHudTick();
                }}
              />

              {localPlayer.activity === 'driving_car' && (
                <DrivingHUD
                  telemetry={drivingTelemetryRef.current}
                  tuning={gameplay.carTuning}
                  activeDelivery={gameplay.activeDelivery}
                  playerX={localPlayer.x}
                  playerZ={localPlayer.z}
                  onShiftGear={(delta) => {
                    shiftGear(drivingTelemetryRef.current, delta);
                    soundFx.playGearShift(delta > 0);
                    handleHudTick();
                  }}
                  onToggleTransmission={() => {
                    const next: TransmissionMode =
                      drivingTelemetryRef.current.transmission === 'manual' ? 'automatic' : 'manual';
                    drivingTelemetryRef.current.transmission = next;
                    if (next === 'manual' && drivingTelemetryRef.current.gear <= 0) {
                      drivingTelemetryRef.current.gear = 1;
                    }
                    soundFx.playGearShift(true);
                    showFeedback(
                      next === 'manual'
                        ? 'Manual 5-Speed Gearbox ON! Shift with Q/X, 1–5, or HUD buttons.'
                        : 'Automatic Gearbox ON!',
                    );
                    handleHudTick();
                  }}
                  onHonk={() => {
                    soundFx.playHorn();
                    showFeedback('Honk honk!');
                  }}
                  onOpenGarage={() => setGarageModalOpen(true)}
                  onCancelDelivery={() => {
                    setGameplay((prev) => ({ ...prev, activeDelivery: null }));
                    showFeedback('Freight contract cancelled.');
                  }}
                  onExitVehicle={handlePlayerInteract}
                />
              )}

              <DatingOverlay
                activeDate={gameplay.activeDate}
                wooHoo={wooHooState}
                playerX={localPlayer?.x ?? 0}
                playerZ={localPlayer?.z ?? 32}
                afterglowActive={gameplay.afterglowUntilMs > Date.now()}
                onAdvanceDateBeat={(quality) => {
                  soundFx.playRomanceChime();
                  setGameplay((prev) => {
                    if (!prev.activeDate) return prev;
                    const chemGain = quality === 'romantic' ? 32 : quality === 'deep' ? 28 : 24;
                    const nextChem = Math.min(100, prev.activeDate.chemistry + chemGain);
                    const nextStep = prev.activeDate.step + 1;
                    if (nextStep >= 3) {
                      const venue = DATE_VENUES.find((v) => v.id === prev.activeDate?.venueId);
                      const romBonus = (venue?.bonusRomance || 16) + Math.round(nextChem * 0.14);
                      const updated = applyRomanceChange(prev, prev.activeDate.npcId, 16, romBonus);
                      const rec = updated.romances[prev.activeDate.npcId];
                      showFeedback(
                        `Unforgettable date with ${prev.activeDate.npcName}! +${romBonus} Romance & +120 XP!`,
                      );
                      return addNokAndXp(
                        {
                          ...updated,
                          activeDate: null,
                          romances: {
                            ...updated.romances,
                            [prev.activeDate.npcId]: {
                              ...rec,
                              datesCompleted: (rec?.datesCompleted || 0) + 1,
                            },
                          },
                        },
                        0,
                        120,
                      );
                    }
                    return {
                      ...prev,
                      activeDate: { ...prev.activeDate, step: nextStep, chemistry: nextChem },
                    };
                  });
                }}
                onEndDate={() => {
                  setGameplay((prev) => ({ ...prev, activeDate: null }));
                  showFeedback('Wrapped up your scenic date.');
                }}
                onCloseWooHoo={() => {
                  setWooHooState(null);
                  showFeedback('Feeling refreshed with Afterglow Buff!');
                }}
              />
            </>
          )}

          {/* Dedicated Gemini AI NPC Chat, Backstory, Gifts & Dating (Play Mode only) */}
          {playModeActive && chatNpcId && (() => {
            const targetNpc = sim.npcs.find((n) => n.id === chatNpcId);
            if (!targetNpc) return null;
            const bystanderNpc =
              sim.npcs.find(
                (n) =>
                  n.id !== targetNpc.id &&
                  n.state !== 'driving_car' &&
                  n.state !== 'riding_bus' &&
                  Math.hypot(n.x - targetNpc.x, n.z - targetNpc.z) < 7,
              ) || null;
            return (
              <NpcChatModal
                npc={targetNpc}
                playerName={localPlayer?.name || fbStatus.user?.displayName || 'Student'}
                weather={aiWeatherLabel(sim.weather)}
                simTimeLabel={formatSimTime(getAlesundMinuteOfDay())}
                bystander={bystanderNpc}
                gameplay={gameplay}
                geminiConfigured={gemmaConfigured}
                onClose={() => setChatNpcId(null)}
                onPlayerInteracting={markNpcLiveInteraction}
                onApplyConversation={(npcId, result, bystanderId, usage) => {
                  markNpcLiveInteraction(npcId);
                  applyGemmaConversation(
                    simRef.current,
                    npcId,
                    localPlayer?.name || 'Student',
                    result,
                    bystanderId ?? undefined,
                  );
                  setGameplay((prev) => {
                    const withRel = applyRomanceChange(
                      prev,
                      npcId,
                      result.deltaAffinity ?? 4,
                      result.romanceDelta ?? 0,
                    );
                    return {
                      ...withRel,
                      geminiUsage: {
                        ...withRel.geminiUsage,
                        calls: withRel.geminiUsage.calls + 1,
                        promptTokens: withRel.geminiUsage.promptTokens + usage.promptTokens,
                        outputTokens: withRel.geminiUsage.outputTokens + usage.outputTokens,
                        cacheHits: withRel.geminiUsage.cacheHits + (usage.cached ? 1 : 0),
                      },
                    };
                  });
                  syncLatestStory();
                  handleHudTick();
                }}
                onSetEcoMode={(mode) => {
                  setGemmaModel(mode === 'flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen');
                  setGameplay((prev) => ({
                    ...prev,
                    geminiUsage: { ...prev.geminiUsage, ecoMode: mode },
                  }));
                }}
                onGiveGift={(npcId, itemId, isFavorite) => {
                  const itemDef = SHOP_ITEMS.find((i) => i.id === itemId);
                  if (!itemDef) return;
                  setGameplay((prev) => {
                    const owned = prev.inventory[itemId] || 0;
                    if (owned <= 0 && prev.nok < itemDef.priceNok) return prev;
                    const mult = isFavorite ? 2 : 1;
                    const nextInv =
                      owned > 0
                        ? { ...prev.inventory, [itemId]: owned - 1 }
                        : prev.inventory;
                    const base = owned > 0 ? prev : addNokAndXp(prev, -itemDef.priceNok, 15);
                    const withRel = applyRomanceChange(
                      { ...base, inventory: nextInv },
                      npcId,
                      itemDef.affinityBonus * mult,
                      itemDef.romanceBonus * mult,
                    );
                    const rec = withRel.romances[npcId];
                    return {
                      ...withRel,
                      romances: {
                        ...withRel.romances,
                        [npcId]: { ...rec, giftsGiven: (rec?.giftsGiven || 0) + 1 },
                      },
                    };
                  });
                  soundFx.playRomanceChime();
                }}
                onStartDate={(npcId, npcName, venueId: DateVenueId) => {
                  setGameplay((prev) => ({
                    ...prev,
                    activeDate: {
                      npcId,
                      npcName,
                      venueId,
                      chemistry: 20,
                      step: 0,
                      completed: false,
                    },
                  }));
                  setChatNpcId(null);
                  soundFx.playRomanceChime();
                  const v = DATE_VENUES.find((x) => x.id === venueId);
                  showFeedback(
                    `Date started with ${npcName}! Follow the pink beacon to ${v?.name || 'the venue'}!`,
                  );
                }}
                onAdvanceRelationship={(npcId, targetTier: RomanceTier) => {
                  setGameplay((prev) => applyRomanceChange(prev, npcId, 10, 12, targetTier));
                  soundFx.playRomanceChime();
                  showFeedback(`Relationship milestone unlocked: ${targetTier}!`);
                }}
                onTriggerWooHoo={handleTriggerWooHoo}
              />
            );
          })()}

          {/* Vending Machine Tycoon Empire Modal (Play Mode only) */}
          {playModeActive && vendingModalOpen && (
            <VendingTycoonModal
              gameplay={gameplay}
              initialMachineId={vendingFocusId}
              onClose={() => setVendingModalOpen(false)}
              onBuyMachine={(machineId) => {
                setGameplay((prev) => {
                  const target = prev.vendingMachines.find((m) => m.id === machineId);
                  if (!target || target.owned || prev.nok < target.purchasePriceNok) return prev;
                  soundFx.playCoin();
                  const paid = addNokAndXp(prev, -target.purchasePriceNok, 80);
                  return {
                    ...paid,
                    vendingMachines: paid.vendingMachines.map((m) =>
                      m.id === machineId ? { ...m, owned: true } : m,
                    ),
                  };
                });
              }}
              onRestockSlot={(machineId, productId: VendingProductId, qty) => {
                const pDef = VENDING_PRODUCTS.find((p) => p.id === productId);
                if (!pDef) return;
                setGameplay((prev) => {
                  const machine = prev.vendingMachines.find((m) => m.id === machineId);
                  if (!machine) return prev;
                  const maxCap = getVendingMaxCapacity(machine);
                  const slot = machine.slots.find((s) => s.productId === productId);
                  if (!slot) return prev;
                  const addQty = Math.min(qty, Math.max(0, maxCap - slot.stock));
                  const cost = addQty * pDef.wholesaleNok;
                  if (addQty <= 0 || prev.nok < cost) return prev;
                  soundFx.playVending();
                  const paid = addNokAndXp(prev, -cost, 8);
                  return {
                    ...paid,
                    vendingMachines: paid.vendingMachines.map((m) =>
                      m.id === machineId
                        ? {
                            ...m,
                            slots: m.slots.map((s) =>
                              s.productId === productId ? { ...s, stock: s.stock + addQty } : s,
                            ),
                          }
                        : m,
                    ),
                  };
                });
              }}
              onSetSlotPrice={(machineId, productId: VendingProductId, nextPrice) => {
                setGameplay((prev) => ({
                  ...prev,
                  vendingMachines: prev.vendingMachines.map((m) =>
                    m.id === machineId
                      ? {
                          ...m,
                          slots: m.slots.map((s) =>
                            s.productId === productId ? { ...s, priceNok: nextPrice } : s,
                          ),
                        }
                      : m,
                  ),
                }));
              }}
              onBuyUpgrade={(machineId, upgradeId: VendingUpgradeId) => {
                const upg = VENDING_UPGRADES.find((u) => u.id === upgradeId);
                if (!upg) return;
                setGameplay((prev) => {
                  const machine = prev.vendingMachines.find((m) => m.id === machineId);
                  if (!machine || machine.upgrades.includes(upgradeId) || prev.nok < upg.costNok) {
                    return prev;
                  }
                  soundFx.playCoin();
                  const paid = addNokAndXp(prev, -upg.costNok, 50);
                  return {
                    ...paid,
                    vendingMachines: paid.vendingMachines.map((m) =>
                      m.id === machineId ? { ...m, upgrades: [...m.upgrades, upgradeId] } : m,
                    ),
                  };
                });
              }}
              onCollectAllCash={() => {
                setGameplay((prev) => {
                  const total = prev.vendingMachines.reduce(
                    (acc, m) => acc + (m.owned ? m.cashboxNok : 0),
                    0,
                  );
                  if (total <= 0) return prev;
                  soundFx.playCoin();
                  showFeedback(`Collected ${total} NOK from your vending machine empire!`);
                  const rewarded = addNokAndXp(prev, total, Math.round(total * 0.15));
                  return {
                    ...rewarded,
                    vendingMachines: rewarded.vendingMachines.map((m) =>
                      m.owned ? { ...m, cashboxNok: 0 } : m,
                    ),
                  };
                });
              }}
              onBuyPersonalSnack={(costNok) => {
                setGameplay((prev) => {
                  if (prev.nok < costNok) return prev;
                  soundFx.playVending();
                  if (localPlayer?.needs) {
                    localPlayer.needs.hunger = Math.min(100, localPlayer.needs.hunger + 22);
                    localPlayer.needs.energy = Math.min(100, localPlayer.needs.energy + 18);
                  }
                  showFeedback('Grabbed a cold snack from the machine!');
                  return addNokAndXp(prev, -costNok, 5);
                });
              }}
            />
          )}

          {/* Pimp My Car Garage & Euro Truck Campus Freight Modal (Play Mode only) */}
          {playModeActive && garageModalOpen && (
            <CarGarageModal
              gameplay={gameplay}
              telemetry={drivingTelemetryRef.current}
              onClose={() => setGarageModalOpen(false)}
              onSummonPersonalCar={() => {
                let targetPlayer = localPlayer;
                if (!targetPlayer) {
                  const baseStats = randomizePlayerStats('Woman');
                  const profile: HumanPlayerProfile = {
                    playerId: `pl_${Date.now().toString(36)}`,
                    name: fbStatus.user?.displayName || 'Campus Driver',
                    gender: 'Woman',
                    ...baseStats,
                  };
                  targetPlayer = spawnHumanPlayer(simRef.current, profile, fbStatus.user?.uid || 'guest', false);
                  setLocalPlayerId(profile.playerId);
                }
                setPlayerHumanControl(simRef.current, targetPlayer.playerId, true);
                setPlayModeActive(true);
                setSelectedRef(null);
                setPeekBuildingId(null);
                summonPlayerPersonalCar(simRef.current, targetPlayer, gameplay.carTuning.paintColor);
                drivingTelemetryRef.current.fuel = Math.max(40, drivingTelemetryRef.current.fuel);
                setGarageModalOpen(false);
                soundFx.playGearShift(true);
                showFeedback(`Summoned ${gameplay.carTuning.name}! WASD Drive • Space Drift • Shift Nitro!`);
                handleHudTick();
              }}
              onSetTransmission={(mode: TransmissionMode) => {
                drivingTelemetryRef.current.transmission = mode;
                if (mode === 'manual' && drivingTelemetryRef.current.gear <= 0) {
                  drivingTelemetryRef.current.gear = 1;
                }
                soundFx.playGearShift(true);
                handleHudTick();
              }}
              onRefuel={() => {
                setGameplay((prev) => {
                  if (prev.nok < 35) return prev;
                  drivingTelemetryRef.current.fuel = 100;
                  drivingTelemetryRef.current.nitrous = 100;
                  soundFx.playCoin();
                  showFeedback('Tank topped up to 100% Fuel & Nitro!');
                  return addNokAndXp(prev, -35, 5);
                });
              }}
              onBuyOrEquipPaint={(hex, price) => {
                setGameplay((prev) => {
                  const unlocked = prev.unlockedColors.includes(hex);
                  if (!unlocked && prev.nok < price) return prev;
                  const base = unlocked ? prev : addNokAndXp(prev, -price, 25);
                  return {
                    ...base,
                    unlockedColors: unlocked ? base.unlockedColors : [...base.unlockedColors, hex],
                    carTuning: { ...base.carTuning, paintColor: hex },
                  };
                });
              }}
              onBuyOrEquipVisual={(slot, value, price) => {
                setGameplay((prev) => {
                  if (slot === 'spoiler') {
                    const v = value as SpoilerStyle;
                    const ok = prev.unlockedSpoilers.includes(v);
                    if (!ok && prev.nok < price) return prev;
                    const base = ok ? prev : addNokAndXp(prev, -price, 30);
                    return {
                      ...base,
                      unlockedSpoilers: ok ? base.unlockedSpoilers : [...base.unlockedSpoilers, v],
                      carTuning: { ...base.carTuning, spoiler: v },
                    };
                  }
                  if (slot === 'underglow') {
                    const v = value as UnderglowColor;
                    const ok = prev.unlockedUnderglows.includes(v);
                    if (!ok && prev.nok < price) return prev;
                    const base = ok ? prev : addNokAndXp(prev, -price, 30);
                    return {
                      ...base,
                      unlockedUnderglows: ok ? base.unlockedUnderglows : [...base.unlockedUnderglows, v],
                      carTuning: { ...base.carTuning, underglow: v },
                    };
                  }
                  if (slot === 'rims') {
                    const v = value as RimStyle;
                    const ok = prev.unlockedRims.includes(v);
                    if (!ok && prev.nok < price) return prev;
                    const base = ok ? prev : addNokAndXp(prev, -price, 30);
                    return {
                      ...base,
                      unlockedRims: ok ? base.unlockedRims : [...base.unlockedRims, v],
                      carTuning: { ...base.carTuning, rims: v },
                    };
                  }
                  const v = value as RoofModStyle;
                  const ok = prev.unlockedRoofMods.includes(v);
                  if (!ok && prev.nok < price) return prev;
                  const base = ok ? prev : addNokAndXp(prev, -price, 30);
                  return {
                    ...base,
                    unlockedRoofMods: ok ? base.unlockedRoofMods : [...base.unlockedRoofMods, v],
                    carTuning: { ...base.carTuning, roofMod: v },
                  };
                });
              }}
              onUpgradePerf={(stat, cost) => {
                setGameplay((prev) => {
                  if (prev.nok < cost) return prev;
                  const paid = addNokAndXp(prev, -cost, 45);
                  return {
                    ...paid,
                    carTuning: {
                      ...paid.carTuning,
                      [stat]: paid.carTuning[stat] + 1,
                    },
                  };
                });
              }}
              onAcceptDelivery={(routeId) => {
                setGameplay((prev) => startDeliveryContract(prev, routeId));
                let targetPlayer = localPlayer;
                if (!targetPlayer) {
                  const baseStats = randomizePlayerStats('Woman');
                  const profile: HumanPlayerProfile = {
                    playerId: `pl_${Date.now().toString(36)}`,
                    name: fbStatus.user?.displayName || 'Campus Driver',
                    gender: 'Woman',
                    ...baseStats,
                  };
                  targetPlayer = spawnHumanPlayer(simRef.current, profile, fbStatus.user?.uid || 'guest', false);
                  setLocalPlayerId(profile.playerId);
                }
                setPlayerHumanControl(simRef.current, targetPlayer.playerId, true);
                setPlayModeActive(true);
                setSelectedRef(null);
                if (targetPlayer.activity !== 'driving_car') {
                  summonPlayerPersonalCar(simRef.current, targetPlayer, gameplay.carTuning.paintColor);
                }
                setGarageModalOpen(false);
                soundFx.playCoin();
                showFeedback('Freight contract accepted! Follow the golden 3D beacon to pickup!');
                handleHudTick();
              }}
              onCancelDelivery={() => {
                setGameplay((prev) => ({ ...prev, activeDelivery: null }));
              }}
            />
          )}

          {/* Club Penguin-Inspired Mini-Games Arcade Hub (Play Mode only) */}
          <MiniGamesHubModal
            open={playModeActive && arcadeModalOpen}
            onClose={() => setArcadeModalOpen(false)}
            records={gameplay.miniGames}
            playerNok={gameplay.nok}
            onCompleteGame={(gameId: MiniGameId, score, nokEarned) => {
              setGameplay((prev) => recordMiniGameResult(prev, gameId, score, nokEarned));
              showFeedback(`Arcade Victory! +${nokEarned} NOK earned!`);
            }}
          />

          {localPlayer && (
            <>
              <WardrobeTentModal
                open={wardrobeOpen}
                player={localPlayer}
                themeTokens={themeTokens}
                onSelectOutfit={handleSelectWardrobeOutfit}
                onClose={() => setWardrobeOpen(false)}
              />

              <SocialFriendsModal
                open={friendsOpen}
                myPlayer={localPlayer}
                myUid={myUid}
                remotePlayers={fbStatus.remotePlayers}
                friendships={fbStatus.friendships}
                inbox={fbStatus.inbox}
                themeTokens={themeTokens}
                onSignInGoogle={() => setAuthModalOpen(true)}
                onAddFriend={(target) =>
                  target.ownerUid && target.ownerUid !== 'guest'
                    ? sendFriendRequest({ uid: target.ownerUid, name: target.name }, localPlayer)
                    : Promise.resolve(false)
                }
                onRespondFriend={respondFriendRequest}
                onRemoveFriend={removeFriend}
                onSendInboxMessage={(recipientUid, msg) =>
                  sendInboxMessage(recipientUid, localPlayer.name, msg)
                }
                onMarkInboxRead={(id) => void markInboxRead(id)}
                onClose={() => setFriendsOpen(false)}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CampusSimulatorApp />
    </ErrorBoundary>
  );
}
