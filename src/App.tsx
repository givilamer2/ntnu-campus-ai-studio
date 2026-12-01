import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ShieldAlert, X } from 'lucide-react';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AuthModal } from './components/AuthModal';
import { BottomDock } from './components/BottomDock';
import { EntityInspector } from './components/EntityInspector';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PeopleSearch } from './components/PeopleSearch';
import { PlayerSetupModal } from './components/PlayerSetupModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PlayModeControls } from './components/PlayModeControls';
import { SocialFriendsModal } from './components/SocialFriendsModal';
import { StoriesDrawer } from './components/StoriesDrawer';
import { TitleScreen } from './components/TitleScreen';
import { TopBarHUD } from './components/TopBarHUD';
import { WardrobeTentModal } from './components/WardrobeTentModal';
import { useCampusFirebaseSync } from './hooks/useCampusFirebaseSync';
import {
  fetchNpcAiHealth,
  streamNpcConversation,
  type NpcReplyResult,
} from './services/gemmaNpcService';
import { fetchAlesundWeather } from './services/weatherService';
import {
  applyNpcConversationMeta,
  beginNpcConversation,
  changeIndoorFloor,
  completeCabinDiary,
  completeCabinLooks,
  createInitialSimulation,
  deleteWorldEntity,
  executePlayerInteraction,
  exitIndoorBuilding,
  findNearestPlayerInteractable,
  formatSimTime,
  getBuildingInteriorSpec,
  greetNpcFromPlayer,
  leaveMortalBody,
  moveWorldEntity,
  placeBuiltItem,
  placeGodModeItemInFront,
  randomizePlayerStats,
  removeBuiltItem,
  sendPlayerChat,
  setCampusWeather,
  setPlayerHumanControl,
  sparkNpcThought,
  spawnHumanPlayer,
  toggleGodModeFlight,
  triggerCabinDeparture,
  triggerCampusEvent,
  unstickAllVehicles,
  updateHumanPlayerProfile,
  type PlayerControlInput,
} from './sim/campusEngine';
import { floorCode } from './sim/interiorCatalog';
import {
  applyOutfitToAppearance,
  type WardrobeOutfitPreset,
} from './sim/wardrobeCatalog';
import type {
  BuiltItemType,
  CampusEventType,
  GenderIdentity,
  HumanPlayerProfile,
  HumanPlayerState,
  MoodType,
  SelectedEntityRef,
  WeatherType,
} from './sim/types';
import { CAMPUS_THEMES } from './theme';
import { CampusViewport } from './three/CampusViewport';

function CampusSimulatorApp() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const simRef = useRef(createInitialSimulation(20261119));
  const [isPlaying, setIsPlaying] = useState(autostart);
  const [timeScale, setTimeScale] = useState(1);
  const [zenMode, setZenMode] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedRef, setSelectedRef] = useState<SelectedEntityRef>(null);
  const [followSelected, setFollowSelected] = useState(true);
  const [inspectorMinimized, setInspectorMinimized] = useState(false);
  const [firstPersonMode, setFirstPersonMode] = useState(false);
  const [cameraJumpTarget, setCameraJumpTarget] = useState<{
    x: number;
    z: number;
    nonce: number;
  } | null>(null);
  const [peekBuildingId, setPeekBuildingId] = useState<string | null>(null);
  const [peekFloor, setPeekFloor] = useState<number>(0);

  // Server-owned NPC dialogue state. The player never picks a model.
  const [npcAiConfigured, setNpcAiConfigured] = useState(false);
  const [npcBusyNpcId, setNpcBusyNpcId] = useState<string | null>(null);
  const [npcAiError, setNpcAiError] = useState<string | null>(null);
  const npcInFlightRef = useRef(false);
  const npcTypingRef = useRef<{ timer: number | null; controller: AbortController | null }>({
    timer: null,
    controller: null,
  });

  // Real Ålesund live weather sync state (default ON)
  const [alesundLiveWeather, setAlesundLiveWeather] = useState(true);
  const [alesundTempC, setAlesundTempC] = useState<number | null>(null);
  const [alesundCondition, setAlesundCondition] = useState<string | null>(null);

  // 3D Build & Move Mode state (Creator Mode is the default open sandbox)
  const [selectedBuildType, setSelectedBuildType] = useState<BuiltItemType | null>(null);
  const [demolishMode, setDemolishMode] = useState(false);
  const [moveMode, setMoveMode] = useState(false);
  const [buildRotationDeg, setBuildRotationDeg] = useState(0);

  // Play Mode (default entry after Greeting Screen -> Skogshytta Cabin -> Campus!)
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(() => {
    if (!autostart) return null;
    const baseStats = randomizePlayerStats('Woman', 202611);
    const demoProfile: HumanPlayerProfile = {
      playerId: 'pl_autostart_demo',
      name: 'Astrid Solberg',
      gender: 'Woman',
      ...baseStats,
    };
    spawnHumanPlayer(simRef.current, demoProfile, 'guest', false);
    return demoProfile.playerId;
  });
  const [playModeActive, setPlayModeActive] = useState(autostart);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [setupModalMode, setSetupModalMode] = useState<'create' | 'edit' | 'looks' | 'diary'>('create');
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [pointerCaptureWanted, setPointerCaptureWanted] = useState(true);
  const [sprintToggle, setSprintToggle] = useState(false);
  const [playFeedback, setPlayFeedback] = useState<string | null>(null);

  const playerInputRef = useRef<PlayerControlInput>({
    moveX: 0,
    moveZ: 0,
    sprint: false,
    jump: false,
    descend: false,
  });
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const joystickVecRef = useRef<{ moveX: number; moveZ: number }>({ moveX: 0, moveZ: 0 });
  const feedbackTimerRef = useRef<number | null>(null);
  const jumpPulseTimerRef = useRef<number | null>(null);

  const [, setHudVersion] = useState(0);
  const themeTokens = CAMPUS_THEMES.fjord;

  const handleHudTick = useCallback(() => {
    setHudVersion((v) => (v + 1) % 100000);
  }, []);

  const handleRemoteTimeScale = useCallback((nextScale: number) => {
    setTimeScale(nextScale);
  }, []);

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

  const handleAccountPlayerLoaded = useCallback(
    (accountPlayer: HumanPlayerState) => {
      setLocalPlayerId(accountPlayer.playerId);
      setSetupModalOpen(false);
      // Enter the campus in Creator Mode with the saved character so the
      // top-bar Play button can resume it. Just loading localPlayerId on the
      // title screen left returning players with no way to resume.
      setPlayerHumanControl(simRef.current, accountPlayer.playerId, false);
      setIsPlaying(true);
      document.body.dataset.state = 'playing';
      showFeedback(`Loaded character ${accountPlayer.name} — click Play anytime!`);
      handleHudTick();
    },
    [handleHudTick, showFeedback],
  );

  // Single-session lockout: another tab/device took control -> drop locally without overwriting remote owner session
  const handleRemoteSessionTakeover = useCallback(
    (playerName: string) => {
      pressedKeysRef.current.clear();
      joystickVecRef.current = { moveX: 0, moveZ: 0 };
      playerInputRef.current = { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false };
      setSprintToggle(false);
      setPlayModeActive(false);
      setFirstPersonMode(false);
      setWardrobeOpen(false);
      setFriendsOpen(false);
      showFeedback(`${playerName} was opened on another device — switched to Creator Mode`);
      handleHudTick();
    },
    [handleHudTick, showFeedback],
  );

  const handlePlayerKicked = useCallback(
    (reason: string) => {
      pressedKeysRef.current.clear();
      joystickVecRef.current = { moveX: 0, moveZ: 0 };
      playerInputRef.current = { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false };
      setSprintToggle(false);
      setPlayModeActive(false);
      setFirstPersonMode(false);
      setWardrobeOpen(false);
      setFriendsOpen(false);
      showFeedback(reason || 'Removed from Play Mode by campus administrator.');
      handleHudTick();
    },
    [handleHudTick, showFeedback],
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
    timeScale,
    localPlayerId,
    handleRemoteTimeScale,
    handleHudTick,
    handleAccountPlayerLoaded,
    handleRemoteSessionTakeover,
    handlePlayerKicked,
  );

  const modalBlocking =
    setupModalOpen || wardrobeOpen || friendsOpen || authModalOpen || adminPanelOpen;

  // A loaded account character may still carry isHumanControlled=true from a
  // previous tab. Clear it in Creator Mode so remote clients do not treat it as
  // a live player until this session actually enters Play Mode.
  useEffect(() => {
    if (!localPlayerId || playModeActive) return;
    const player = simRef.current.players.find((candidate) => candidate.playerId === localPlayerId);
    if (!player?.isHumanControlled) return;
    const updated = setPlayerHumanControl(simRef.current, localPlayerId, false);
    if (updated) void publishOrUpdatePlayer(updated);
  }, [localPlayerId, playModeActive, publishOrUpdatePlayer]);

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

  // Check server /api/health on mount for NPC AI availability
  useEffect(() => {
    const controller = new AbortController();
    void fetchNpcAiHealth(controller.signal)
      .then((h) => {
        setNpcAiConfigured(h.configured);
      })
      .catch(() => {
        setNpcAiConfigured(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => {
      if (npcTypingRef.current.timer !== null) {
        window.clearInterval(npcTypingRef.current.timer);
      }
      npcTypingRef.current.controller?.abort();
    };
  }, []);

  // A reset link opens the confirm form automatically.
  useEffect(() => {
    if (fbStatus.pendingResetToken) setAuthModalOpen(true);
  }, [fbStatus.pendingResetToken]);

  // Auto-dismiss friend online toast after 6s
  useEffect(() => {
    if (!fbStatus.onlineFriendAlert) return;
    const t = window.setTimeout(() => {
      dismissFriendAlert();
    }, 6000);
    return () => window.clearTimeout(t);
  }, [dismissFriendAlert, fbStatus.onlineFriendAlert]);

  const recomputePlayerInput = useCallback(
    (sprintOverride?: boolean) => {
      const keys = pressedKeysRef.current;
      let kx = 0;
      let kz = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) kz += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) kz -= 1;

      const jx = joystickVecRef.current.moveX;
      const jz = joystickVecRef.current.moveZ;
      const moveX = Math.max(-1, Math.min(1, kx + jx));
      const moveZ = Math.max(-1, Math.min(1, kz + jz));
      const keySprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const useSprint = sprintOverride !== undefined ? sprintOverride : sprintToggle;

      playerInputRef.current = {
        moveX,
        moveZ,
        sprint: keySprint || useSprint,
        jump: keys.has('Space'),
        descend: keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC'),
      };
    },
    [sprintToggle],
  );

  const handlePlayerJump = useCallback(() => {
    playerInputRef.current = { ...playerInputRef.current, jump: true };
    if (jumpPulseTimerRef.current !== null) {
      window.clearTimeout(jumpPulseTimerRef.current);
    }
    jumpPulseTimerRef.current = window.setTimeout(() => {
      recomputePlayerInput();
      jumpPulseTimerRef.current = null;
    }, 140);
  }, [recomputePlayerInput]);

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
      setLocalPlayerId(profile.playerId);
      setPlayModeActive(true);
      setPointerCaptureWanted(true);
      setSelectedRef(null);
      setPeekBuildingId(null);
      setFollowSelected(false);
      setFirstPersonMode(false);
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
      showFeedback('Welcome to Skogshytta! Check Mirror & Diary to unlock the green door.');
      void publishOrUpdatePlayer(spawned, true);
      syncLatestStory();
      handleHudTick();
    },
    [fbStatus.user, handleHudTick, publishOrUpdatePlayer, showFeedback, syncLatestStory],
  );

  const handleStartCreatorMode = useCallback(() => {
    // Sandbox entry: no character, no account. Creator Mode is the default open
    // sandbox, so this just drops the player straight into the campus.
    setPlayModeActive(false);
    setFirstPersonMode(false);
    setSelectedRef(null);
    setPeekBuildingId(null);
    setFollowSelected(true);
    setMoveMode(false);
    setSelectedBuildType(null);
    setDemolishMode(false);
    setSearchOpen(false);
    setIsPlaying(true);
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    showFeedback('Creator Mode — build, move, and explore freely. No account needed.');
    handleHudTick();
  }, [handleHudTick, showFeedback]);

  const handleSelectEntity = useCallback(
    (ref: SelectedEntityRef) => {
      // In Play Mode, never select own local avatar via raycast
      if (playModeActive && ref?.type === 'player' && ref.id === localPlayerId) {
        return;
      }
      setSelectedRef(ref);
      if (!ref) {
        if (!playModeActive) setFirstPersonMode(false);
        setInspectorMinimized(false);
        setFollowSelected(false);
        setPeekBuildingId(null);
        setPeekFloor(0);
        return;
      }
      setFollowSelected(!playModeActive);
      setInspectorMinimized(false);
      if (ref.type === 'hitbox') {
        if (!playModeActive) setFirstPersonMode(false);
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
      if (updated) void publishOrUpdatePlayer(updated);
    }
    pressedKeysRef.current.clear();
    joystickVecRef.current = { moveX: 0, moveZ: 0 };
    playerInputRef.current = { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false };
    setSprintToggle(false);
    setPlayModeActive(false);
    setFirstPersonMode(false);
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
      setPlayModeActive(true);
      setSelectedRef(null);
      setPeekBuildingId(null);
      setFollowSelected(false);
      setFirstPersonMode(false);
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
          showFeedback(`Updated ${updated.name}!`);
          void publishOrUpdatePlayer(updated, true);
          handleHudTick();
        }
        return;
      }

      const ownerUid = fbStatus.user?.uid || 'guest';
      const spawned = spawnHumanPlayer(simRef.current, profile, ownerUid, false);
      setLocalPlayerId(profile.playerId);
      setSetupModalOpen(false);
      setPlayModeActive(true);
      setPointerCaptureWanted(true);
      setSelectedRef(null);
      setPeekBuildingId(null);
      setFollowSelected(false);
      setFirstPersonMode(false);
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
        showFeedback(`Equipped ${preset.name}!`);
        void publishOrUpdatePlayer(updated, true);
        handleHudTick();
      }
    },
    [handleHudTick, localPlayerId, publishOrUpdatePlayer, showFeedback],
  );

  const handleTalkToNpc = useCallback(
    (npcId: string, message: string) => {
      const text = message.trim().slice(0, 140);
      if (!text) return;
      const npc = simRef.current.npcs.find((n) => n.id === npcId);
      if (!npc) return;
      if (!npcAiConfigured) {
        showFeedback('NPC dialogue is offline. Set NTNU_LLM_API_KEY on the server.');
        return;
      }

      if (npcInFlightRef.current) {
        showFeedback(`${npc.name.split(' ')[0]} is still talking...`);
        return;
      }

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
      beginNpcConversation(simRef.current, npcId);
      handleHudTick();

      npcInFlightRef.current = true;
      setNpcBusyNpcId(npcId);
      setNpcAiError(null);

      const noChars: string[] = [];
      const enChars: string[] = [];
      let revealedNo = 0;
      let revealedEn = 0;
      let noDone = false;
      let enDone = false;
      let streamFinished = false;
      let pauseTicks = 0;
      let lastNo = '';
      let lastEn = '';
      const controller = new AbortController();

      const stopTimer = () => {
        if (npcTypingRef.current.timer !== null) {
          window.clearInterval(npcTypingRef.current.timer);
          npcTypingRef.current.timer = null;
        }
      };

      const finishTyping = () => {
        stopTimer();
        const liveNpc = simRef.current.npcs.find((n) => n.id === npcId);
        if (liveNpc) liveNpc.speechTimer = 8.5;
        npcInFlightRef.current = false;
        npcTypingRef.current.controller = null;
        setNpcBusyNpcId(null);
        syncLatestStory();
        handleHudTick();
      };

      const tick = () => {
        const liveNpc = simRef.current.npcs.find((n) => n.id === npcId);
        if (!liveNpc) {
          finishTyping();
          return;
        }
        if (pauseTicks > 0) {
          pauseTicks -= 1;
          return;
        }

        let changed = false;
        if (!noDone) {
          if (revealedNo < noChars.length) {
            const ch = noChars[revealedNo];
            revealedNo += 1;
            changed = true;
            if (ch && '.?!'.includes(ch)) pauseTicks = 3;
            else if (ch && ',;:'.includes(ch)) pauseTicks = 1;
          }
          if (revealedNo >= noChars.length && streamFinished) noDone = true;
        }
        if (noDone && revealedEn < enChars.length) {
          const ch = enChars[revealedEn];
          revealedEn += 1;
          changed = true;
          if (ch && '.?!'.includes(ch)) pauseTicks = 2;
          else if (ch && ',;:'.includes(ch)) pauseTicks = 1;
        }
        if (noDone && revealedEn >= enChars.length && streamFinished) enDone = true;

        if (changed) {
          const nextNo = noChars.slice(0, revealedNo).join('') || (streamFinished ? '' : '…');
          const nextEn = noDone ? enChars.slice(0, revealedEn).join('') : '';
          if (nextNo !== lastNo || nextEn !== lastEn) {
            liveNpc.speechNo = nextNo;
            liveNpc.speechEn = nextEn;
            liveNpc.speechTimer = Math.max(liveNpc.speechTimer, 5);
            lastNo = nextNo;
            lastEn = nextEn;
            handleHudTick();
          }
        }
        if (streamFinished && noDone && enDone) finishTyping();
      };

      npcTypingRef.current.controller = controller;
      npcTypingRef.current.timer = window.setInterval(tick, 50);

      void streamNpcConversation(
        {
          speaker: npc,
          partnerName,
          playerMessage: text,
          bystander: null,
          state: simRef.current,
          signal: controller.signal,
        },
        {
          onQueued: (position) => {
            if (position > 1) {
              showFeedback(`Waiting for a free NPC voice (${position - 1} ahead)...`);
            }
          },
          onDelta: (field, deltaText) => {
            const chars = Array.from(deltaText);
            if (field === 'replyNo') noChars.push(...chars);
            else enChars.push(...chars);
          },
          onDone: (result: NpcReplyResult) => {
            streamFinished = true;
            applyNpcConversationMeta(simRef.current, npcId, partnerName, result);
            handleHudTick();
          },
        },
      ).catch((err) => {
        streamFinished = true;
        noDone = true;
        enDone = true;
        stopTimer();
        const replyError = err instanceof Error ? err.message : 'The campus AI reply failed';
        setNpcAiError(replyError);
        showFeedback(replyError);
        const liveNpc = simRef.current.npcs.find((n) => n.id === npcId);
        if (liveNpc) {
          if (!noChars.length) {
            liveNpc.speechNo = null;
            liveNpc.speechEn = null;
            liveNpc.speechTimer = 0;
          } else {
            liveNpc.speechTimer = 8.5;
          }
        }
        npcInFlightRef.current = false;
        npcTypingRef.current.controller = null;
        setNpcBusyNpcId(null);
        handleHudTick();
      });
    },
    [
      fbStatus.user,
      handleHudTick,
      localPlayerId,
      npcAiConfigured,
      playModeActive,
      showFeedback,
      syncLatestStory,
    ],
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
    } else if (res.action === 'cabin_depart') {
      triggerCabinDeparture(simRef.current, player);
    } else if (res.action === 'greet_npc' && res.npcId) {
      // Greeting an NPC in-world is a direct conversation: the AI answers it.
      handleTalkToNpc(res.npcId, 'Hei!');
    }
    if (res.message) showFeedback(res.message);
    void publishOrUpdatePlayer(player, res.action === 'ate_dumpling');
    void broadcastWorldSnapshot(true);
    handleHudTick();
  }, [
    broadcastWorldSnapshot,
    handleHudTick,
    handleTalkToNpc,
    localPlayerId,
    publishOrUpdatePlayer,
    showFeedback,
  ]);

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

  const handleSendPlayChat = useCallback(
    (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => {
      if (!localPlayerId) return;
      const player = simRef.current.players.find((p) => p.playerId === localPlayerId);
      if (!player) return;
      const clean = sendPlayerChat(simRef.current, player.playerId, msg);
      if (!clean) return;
      void sendCampusChat(player, clean, audioDataUrl, audioDurationMs);
      handleHudTick();
    },
    [handleHudTick, localPlayerId, sendCampusChat],
  );

  const handleSendCreatorChat = useCallback(
    (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => {
      void sendCreatorChat(msg, audioDataUrl ?? "");
      handleHudTick();
    },
    [handleHudTick, sendCreatorChat],
  );

  // Keyboard shortcuts & Play Mode WASD/Arrows/Space(Jump)/E(Interact)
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

      if (e.key === 'F1' && isPlaying && playModeActive && !modalBlocking) {
        e.preventDefault();
        setPointerCaptureWanted((prev) => !prev);
        return;
      }

      if (e.key === 'F5' && isPlaying && !modalBlocking) {
        e.preventDefault();
        if (playModeActive || selectedRef) {
          setFirstPersonMode((prev) => {
            const next = !prev;
            if (next && !playModeActive) setFollowSelected(true);
            return next;
          });
        }
        return;
      }

      if (isPlaying && (e.key === 'h' || e.key === 'H')) {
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
        pressedKeysRef.current.add(e.code);
        recomputePlayerInput();
        return;
      }

      if (isPlaying && playModeActive && !modalBlocking) {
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
        if (e.code === 'KeyF') {
          const lp = simRef.current.players.find((p) => p.playerId === localPlayerId);
          if (lp?.godModeActive) {
            e.preventDefault();
            handleToggleFlight();
            return;
          }
        }
        if (e.code === 'KeyE') {
          e.preventDefault();
          handlePlayerInteract();
          return;
        }
        if (e.key === 'Escape') {
          if (firstPersonMode) setFirstPersonMode(false);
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
          if (firstPersonMode) setFirstPersonMode(false);
          else if (moveMode) setMoveMode(false);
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
    handlePlayerInteract,
    handleExitPlayMode,
    handleToggleFlight,
    recomputePlayerInput,
    firstPersonMode,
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
    const seen = new Set<string>();
    const merged = [...sim.stories, ...fbStatus.remoteStories].filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    merged.sort((a, b) => b.createdMs - a.createdMs);
    return merged.slice(0, 30);
  }, [sim.stories, fbStatus.remoteStories]);

  const localPlayer = localPlayerId
    ? sim.players.find((p) => p.playerId === localPlayerId) || null
    : null;
  const nearestInteractable =
    playModeActive && localPlayer ? findNearestPlayerInteractable(sim, localPlayer) : null;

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

  const handleChangeTimeScale = useCallback(
    (nextScale: number) => {
      setTimeScale(nextScale);
      void broadcastWorldSnapshot(true);
    },
    [broadcastWorldSnapshot],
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

  const handleToggleFpv = useCallback(() => {
    setFirstPersonMode((prev) => {
      const next = !prev;
      if (next && !playModeActive) setFollowSelected(true);
      return next;
    });
  }, [playModeActive]);

  const handleJoystickMove = useCallback(
    (mx: number, mz: number) => {
      joystickVecRef.current = { moveX: mx, moveZ: mz };
      recomputePlayerInput();
    },
    [recomputePlayerInput],
  );

  const handleToggleSprint = useCallback(() => {
    setSprintToggle((prev) => {
      const next = !prev;
      recomputePlayerInput(next);
      return next;
    });
  }, [recomputePlayerInput]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#7DC4EA] select-none">
      <CampusViewport
        simRef={simRef}
        isPlaying={isPlaying}
        timeScale={timeScale}
        selectedRef={selectedRef}
        followSelected={followSelected}
        firstPersonMode={firstPersonMode}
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
        onHudTick={handleHudTick}
        onPlayerSyncTick={syncLocalPlayerThrottle}
        modalOpen={modalBlocking}
        isAdmin={fbStatus.isAdmin}
        pointerCaptureWanted={pointerCaptureWanted}
        onPointerLockChange={setPointerLocked}
      />

      {!isPlaying ? (
        <>
          <div className="fixed top-3 right-3 z-40 pointer-events-auto">
            <PWAInstallButton themeTokens={themeTokens} />
          </div>
          <TitleScreen
            onStart={handleStart}
            onStartCreatorMode={handleStartCreatorMode}
            onSignIn={() => setAuthModalOpen(true)}
            accountName={fbStatus.user?.displayName || fbStatus.user?.email || null}
            signingIn={!fbStatus.authReady}
            authError={fbStatus.syncError}
            authNotice={fbStatus.authNotice}
            themeTokens={themeTokens}
          />
        </>
      ) : (
        <>
          <OfflineIndicator themeTokens={themeTokens} />

          <TopBarHUD
            simTimeLabel={formatSimTime(sim.simMinuteOfDay)}
            dayCount={sim.dayCount}
            weather={sim.weather}
            onSelectWeather={handleSelectWeather}
            alesundLiveWeather={alesundLiveWeather}
            onToggleAlesundLive={() => setAlesundLiveWeather((v) => !v)}
            alesundTempC={alesundTempC}
            alesundCondition={alesundCondition}
            timeScale={timeScale}
            onChangeTimeScale={handleChangeTimeScale}
            playModeActive={playModeActive}
            localPlayer={localPlayer}
            firstPersonMode={firstPersonMode}
            pointerCaptureWanted={pointerCaptureWanted}
            pointerLocked={pointerLocked}
            insideBuildingSpec={
              localPlayer?.activity === 'inside_building' && localPlayer.activityTargetId
                ? getBuildingInteriorSpec(localPlayer.activityTargetId)
                : null
            }
            socialBadgeCount={socialBadgeCount}
            feedbackBanner={playFeedback}
            onResumePlayOrCreate={handleClickPortrait}
            onLeaveBodyOrCreator={handleExitPlayMode}
            onToggleFirstPerson={handleToggleFpv}
            onTogglePointerCapture={() => setPointerCaptureWanted((v) => !v)}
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
                <PlayModeControls
                  player={localPlayer}
                  firstPersonMode={firstPersonMode}
                  pointerLocked={pointerLocked}
                  pointerCaptureWanted={pointerCaptureWanted}
                  modalBlocking={modalBlocking}
                  nearestInteractable={nearestInteractable}
                  onInteract={handlePlayerInteract}
                  onJump={handlePlayerJump}
                  sprintActive={sprintToggle}
                  onToggleSprint={handleToggleSprint}
                  onToggleFlight={handleToggleFlight}
                  onSelectHeldBuildItem={handleSelectHeldBuildItem}
                  onPlaceHeldItem={handlePlaceHeldItem}
                  onJoystickMove={handleJoystickMove}
                  chats={fbStatus.chats}
                  onSendChat={handleSendPlayChat}
                  themeTokens={themeTokens}
                />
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

              {(!playModeActive || !firstPersonMode) && (
                <EntityInspector
                  sim={sim}
                  selectedRef={selectedRef}
                  followSelected={followSelected}
                  onToggleFollow={() => setFollowSelected((f) => !f)}
                  firstPersonMode={firstPersonMode}
                  onToggleFirstPerson={handleToggleFpv}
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
                  aiStatus={{
                    configured: npcAiConfigured,
                    busyNpcId: npcBusyNpcId,
                    lastError: npcAiError,
                  }}
                  onTalkToNpc={handleTalkToNpc}
                  onSendFriendRequest={async (target) => {
                    if (!localPlayer) return false;
                    const ok = await sendFriendRequest({ uid: target.ownerUid, name: target.name }, localPlayer);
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
                    void adminKickPlayer(pid, "Removed by admin").then((ok) => {
                      if (ok) showFeedback('Kicked player out of Play Mode.');
                    });
                  }}
                  onAdminBanAccount={(uid, email) => {
                    void adminBanAccount(uid, "Banned by admin").then((ok) => {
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
              )}

              <StoriesDrawer
                open={storiesOpen}
                onClose={() => setStoriesOpen(false)}
                stories={combinedStories}
                notes={fbStatus.notes}
                isSignedIn={Boolean(fbStatus.user)}
                onSignIn={() => setAuthModalOpen(true)}
                onJumpToLocation={handleJumpToLocation}
                onPostNote={(landmark, message) => postLandmarkNote({ noteId: `note_${Date.now()}`, authorUid: fbStatus.user?.uid ?? "guest", authorName: localPlayer?.name ?? "Guest", targetLandmark: landmark, message, createdAtLabel: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}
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
            onKickPlayer={(playerId, reason) => adminKickPlayer(playerId, reason ?? "Removed by admin")}
            onBanAccount={(uid, _email, reason) => adminBanAccount(uid, reason ?? "Banned by admin")}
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
            onRunBackup={adminRunBackup}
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
                onAddFriend={(target) => sendFriendRequest({ uid: target.ownerUid, name: target.name }, localPlayer)}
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

      {/* Rendered outside the isPlaying branch so the greeting page can sign in too. */}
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
