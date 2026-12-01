import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAMPUS_HALF_SIZE,
  CAMPUS_ROADS,
  CAMPUS_TREES,
  PARKED_CARS,
  ROUNDABOUT_CENTER,
  isPointOnRoad,
} from '../sim/campusData';
import {
  BUILD_CATALOG_MAP,
  getTerrainHeightAt,
  isValidBuildSpot,
} from '../sim/buildCatalog';
import { fjordShorelineX, isWaterPoint, resolveCircleVsOBB } from '../sim/collision';
import {
  canExitSetupCabin,
  deletedEntityCheck,
  getBuildingInteriorSpec,
  isEntityMovable,
  moveWorldEntity,
  stepHumanPlayers,
  stepSimulation,
  type PlayerControlInput,
} from '../sim/campusEngine';
import { FLOOR_HEIGHT_M } from '../sim/interiorCatalog';
import {
  ALESUND_LAT,
  equatorialToHorizontal,
  getSkyState,
  horizontalToScene,
  type SkyState,
} from '../services/astronomy';
import { BRIGHT_STARS, type StarRecord } from '../services/starCatalog';
import {
  MOOD_TRANSLATIONS,
  presentationForGender,
  type BuiltItemType,
  type SelectedEntityRef,
  type SimulationState,
  type WeatherType,
} from '../sim/types';
import {
  buildAnkeretRotundaBuilding,
  buildBicycleModel,
  buildCreatorDumplingModel,
  buildEntrancePortico,
  buildFullScaleBusModel,
  buildModernAcademicWing,
  buildNpcRig,
  buildPitchedHouse,
  buildPlacedPropMesh,
  buildSailboatModel,
  buildSingleParkedCarMesh,
  buildSingleTreeMesh,
  buildStreetDetailsGroup,
  buildTimberCabinModel,
  buildVendingMachineModel,
  buildWardrobeTentModel,
  type NpcRig,
} from './architectureModels';
import { createCampusTextures } from './proceduralTextures';
import { buildBuildingInteriorGroup, type BuiltInteriorVisual } from './interiorModels';
import {
  UNDERGLOW_HEX,
  type CarTuningConfig,
  type DrivingTelemetry,
} from '../sim/drivingPhysics';
import type { GtaState } from '../sim/gtaSystem';
import type { CampusThemeTokens } from '../theme';

interface CampusViewportProps {
  simRef: React.MutableRefObject<SimulationState>;
  isPlaying: boolean;
  timeScale: number;
  selectedRef: SelectedEntityRef;
  followSelected: boolean;
  playModeActive: boolean;
  localPlayerId: string | null;
  playerInputRef: React.MutableRefObject<PlayerControlInput>;
  themeTokens: CampusThemeTokens;
  cameraJumpTarget: { x: number; z: number; nonce: number } | null;
  peekBuildingId?: string | null;
  peekFloor?: number;
  buildTool: BuiltItemType | null;
  demolishMode: boolean;
  moveMode: boolean;
  buildRotation: number;
  onPlaceBuildItem: (itemType: BuiltItemType, x: number, z: number, rotation: number) => void;
  onRemoveBuildItem: (buildId: string) => void;
  onMoveEntity: (ref: SelectedEntityRef, x: number, z: number) => void;
  onSelectEntity: (ref: SelectedEntityRef) => void;
  onHudTick: () => void;
  onPlayerSyncTick?: () => void;
  modalOpen?: boolean;
  isAdmin?: boolean;
  carTuningRef?: React.MutableRefObject<CarTuningConfig>;
  drivingTelemetryRef?: React.MutableRefObject<DrivingTelemetry>;
  gtaStateRef?: React.MutableRefObject<GtaState>;
  waypointTargetRef?: React.MutableRefObject<{ x: number; z: number; color: number } | null>;
  datePartnerNpcIdRef?: React.MutableRefObject<string | null>;
  onCarCollision?: (speedKmh: number) => void;
  onPlayWorldClick?: (hit: PlayWorldClickHit) => void;
}

export interface PlayWorldClickHit {
  kind: 'ground' | 'entity';
  button: 'left' | 'right';
  ref?: SelectedEntityRef;
  worldX: number;
  worldZ: number;
  screenX: number;
  screenY: number;
  doubleClick: boolean;
}

const MAX_THOUGHT_SPEECH_BUBBLES = 6;
const MAX_PLAYER_OVERLAYS = 8;

// Pre-allocated scratch vectors outside render loop (zero GC)
const _v3 = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

export const CampusViewport: React.FC<CampusViewportProps> = ({
  simRef,
  isPlaying,
  timeScale,
  selectedRef,
  followSelected,
  playModeActive,
  localPlayerId,
  playerInputRef,
  themeTokens,
  cameraJumpTarget,
  peekBuildingId = null,
  peekFloor = 0,
  buildTool,
  demolishMode,
  moveMode,
  buildRotation,
  onPlaceBuildItem,
  onRemoveBuildItem,
  onMoveEntity,
  onSelectEntity,
  onHudTick,
  onPlayerSyncTick,
  modalOpen = false,
  isAdmin = false,
  carTuningRef,
  drivingTelemetryRef,
  gtaStateRef,
  waypointTargetRef,
  datePartnerNpcIdRef,
  onCarCollision,
  onPlayWorldClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const bubbleDomRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const playerDomRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const meteorNoticeRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs so React UI updates never tear down WebGL
  const isPlayingRef = useRef(isPlaying);
  const timeScaleRef = useRef(timeScale);
  const selectedRefMut = useRef<SelectedEntityRef>(selectedRef);
  const followRef = useRef(followSelected);
  const playModeActiveRef = useRef(playModeActive);
  const localPlayerIdRef = useRef<string | null>(localPlayerId);
  const peekBuildingIdRef = useRef<string | null>(peekBuildingId);
  const peekFloorRef = useRef<number>(peekFloor);
  const themeTokensRef = useRef(themeTokens);
  const buildToolRef = useRef<BuiltItemType | null>(buildTool);
  const demolishModeRef = useRef(demolishMode);
  const moveModeRef = useRef(moveMode);
  const buildRotationRef = useRef(buildRotation);
  const modalOpenRef = useRef(modalOpen);
  const isAdminRef = useRef(isAdmin);
  const onPlaceBuildItemRef = useRef(onPlaceBuildItem);
  const onRemoveBuildItemRef = useRef(onRemoveBuildItem);
  const onMoveEntityRef = useRef(onMoveEntity);
  const onSelectRef = useRef(onSelectEntity);
  const onHudTickRef = useRef(onHudTick);
  const onPlayWorldClickRef = useRef(onPlayWorldClick);
  onPlayWorldClickRef.current = onPlayWorldClick;
  const onPlayerSyncTickRef = useRef(onPlayerSyncTick);
  const onCarCollisionRef = useRef(onCarCollision);
  onCarCollisionRef.current = onCarCollision;

  const cameraGoalPosRef = useRef<THREE.Vector3 | null>(null);
  const cameraGoalTargetRef = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);

  useEffect(() => {
    playModeActiveRef.current = playModeActive;
  }, [playModeActive]);

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
  }, [localPlayerId]);

  useEffect(() => {
    peekBuildingIdRef.current = peekBuildingId ?? null;
  }, [peekBuildingId]);

  useEffect(() => {
    peekFloorRef.current = peekFloor ?? 0;
  }, [peekFloor]);

  useEffect(() => {
    themeTokensRef.current = themeTokens;
  }, [themeTokens]);

  useEffect(() => {
    timeScaleRef.current = timeScale;
  }, [timeScale]);

  useEffect(() => {
    selectedRefMut.current = selectedRef;
  }, [selectedRef]);

  useEffect(() => {
    followRef.current = followSelected;
  }, [followSelected]);

  useEffect(() => {
    buildToolRef.current = buildTool;
  }, [buildTool]);

  useEffect(() => {
    demolishModeRef.current = demolishMode;
  }, [demolishMode]);

  useEffect(() => {
    moveModeRef.current = moveMode;
  }, [moveMode]);

  useEffect(() => {
    buildRotationRef.current = buildRotation;
  }, [buildRotation]);

  useEffect(() => {
    onPlaceBuildItemRef.current = onPlaceBuildItem;
  }, [onPlaceBuildItem]);

  useEffect(() => {
    onRemoveBuildItemRef.current = onRemoveBuildItem;
  }, [onRemoveBuildItem]);

  useEffect(() => {
    onMoveEntityRef.current = onMoveEntity;
  }, [onMoveEntity]);

  useEffect(() => {
    onSelectRef.current = onSelectEntity;
  }, [onSelectEntity]);

  useEffect(() => {
    onHudTickRef.current = onHudTick;
  }, [onHudTick]);

  useEffect(() => {
    onPlayerSyncTickRef.current = onPlayerSyncTick;
  }, [onPlayerSyncTick]);

  useEffect(() => {
    modalOpenRef.current = modalOpen;
  }, [modalOpen]);

  // Jump camera to a story/entity coordinate
  useEffect(() => {
    if (!cameraJumpTarget) return;
    const { x, z } = cameraJumpTarget;
    cameraGoalTargetRef.current = new THREE.Vector3(x, 1.5, z);
    cameraGoalPosRef.current = new THREE.Vector3(x - 24, 22, z + 26);
  }, [cameraJumpTarget]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    interface WeatherAtmosphere {
      skyTop: string;
      skyMid: string;
      skyHorizon: string;
      fogHex: number;
      fogDensity: number;
      sunColor: number;
      sunIntensity: number;
      sunPos: [number, number, number];
      hemiSky: number;
      hemiGround: number;
      hemiIntensity: number;
      rimColor: number;
      rimIntensity: number;
      cloudColor: number;
      cloudEmissive: number;
      showSun: boolean;
      showMoon: boolean;
      sunVisPos: [number, number, number];
      sunDiscHex: number;
      exposure: number;
    }

    const WEATHER_ATMOSPHERE: Record<WeatherType, WeatherAtmosphere> = {
      sun: {
        skyTop: '#2b9fe8',
        skyMid: '#7fd2fa',
        skyHorizon: '#fff0c7',
        fogHex: 0xbde7fa,
        fogDensity: 0.00055,
        sunColor: 0xfff1d6,
        sunIntensity: 1.78,
        sunPos: [110, 145, 75],
        hemiSky: 0x9fd8ff,
        hemiGround: 0x455a36,
        hemiIntensity: 0.86,
        rimColor: 0x8bb6e8,
        rimIntensity: 0.44,
        cloudColor: 0xffffff,
        cloudEmissive: 0xdbeafe,
        showSun: true,
        showMoon: false,
        sunVisPos: [185, 22, -75],
        sunDiscHex: 0xffd24c,
        exposure: 0.96,
      },
      breeze: {
        skyTop: '#22a6df',
        skyMid: '#8be0f7',
        skyHorizon: '#e6fcff',
        fogHex: 0xbef0f9,
        fogDensity: 0.00058,
        sunColor: 0xfff6e5,
        sunIntensity: 1.72,
        sunPos: [110, 140, 75],
        hemiSky: 0xbae6fd,
        hemiGround: 0x435638,
        hemiIntensity: 0.86,
        rimColor: 0x7dd3fc,
        rimIntensity: 0.46,
        cloudColor: 0xf7feff,
        cloudEmissive: 0xe0f2fe,
        showSun: true,
        showMoon: false,
        sunVisPos: [180, 26, -78],
        sunDiscHex: 0xffe478,
        exposure: 0.96,
      },
      overcast: {
        skyTop: '#768ca3',
        skyMid: '#a7bacb',
        skyHorizon: '#dfe7ef',
        fogHex: 0xb8c7d4,
        fogDensity: 0.00095,
        sunColor: 0xd8e4f0,
        sunIntensity: 1.25,
        sunPos: [95, 140, 80],
        hemiSky: 0xcbd5e1,
        hemiGround: 0x4b5548,
        hemiIntensity: 1.06,
        rimColor: 0x94a3b8,
        rimIntensity: 0.4,
        cloudColor: 0xd4dee8,
        cloudEmissive: 0x94a3b8,
        showSun: true,
        showMoon: false,
        sunVisPos: [182, 24, -76],
        sunDiscHex: 0xf3f4f6,
        exposure: 1.02,
      },
      golden: {
        skyTop: '#4e3f80',
        skyMid: '#ef866c',
        skyHorizon: '#fde68a',
        fogHex: 0xf3b08c,
        fogDensity: 0.00072,
        sunColor: 0xffc178,
        sunIntensity: 2.28,
        sunPos: [135, 74, 65],
        hemiSky: 0xfda4af,
        hemiGround: 0x4a3d33,
        hemiIntensity: 0.82,
        rimColor: 0xfb923c,
        rimIntensity: 0.52,
        cloudColor: 0xffd5b8,
        cloudEmissive: 0xfda4af,
        showSun: true,
        showMoon: false,
        sunVisPos: [188, 13, -72],
        sunDiscHex: 0xff8a3d,
        exposure: 1.1,
      },
      rain: {
        skyTop: '#364d63',
        skyMid: '#5a7691',
        skyHorizon: '#94aab9',
        fogHex: 0x748ca0,
        fogDensity: 0.0011,
        sunColor: 0xb8cbe0,
        sunIntensity: 1.02,
        sunPos: [95, 140, 80],
        hemiSky: 0x94a3b8,
        hemiGround: 0x3b473a,
        hemiIntensity: 0.96,
        rimColor: 0x64748b,
        rimIntensity: 0.35,
        cloudColor: 0x677e94,
        cloudEmissive: 0x3b4d5e,
        showSun: false,
        showMoon: false,
        sunVisPos: [185, 22, -75],
        sunDiscHex: 0xcbd5e1,
        exposure: 0.98,
      },
      snow: {
        skyTop: '#7ca2c4',
        skyMid: '#c4dced',
        skyHorizon: '#f2f8fc',
        fogHex: 0xd5e6f2,
        fogDensity: 0.00088,
        sunColor: 0xeef6ff,
        sunIntensity: 1.58,
        sunPos: [105, 138, 78],
        hemiSky: 0xe0f2fe,
        hemiGround: 0x64748b,
        hemiIntensity: 1.16,
        rimColor: 0xbae6fd,
        rimIntensity: 0.55,
        cloudColor: 0xf1f7fc,
        cloudEmissive: 0xcfe4f5,
        showSun: true,
        showMoon: false,
        sunVisPos: [182, 25, -75],
        sunDiscHex: 0xfff7dc,
        exposure: 1.06,
      },
      aurora: {
        skyTop: '#070f24',
        skyMid: '#0f2547',
        skyHorizon: '#1b415e',
        fogHex: 0x122a46,
        fogDensity: 0.00075,
        sunColor: 0x7dd3fc,
        sunIntensity: 0.85,
        sunPos: [105, 130, 75],
        hemiSky: 0x38bdf8,
        hemiGround: 0x1e293b,
        hemiIntensity: 0.78,
        rimColor: 0x34d399,
        rimIntensity: 0.55,
        cloudColor: 0x263f63,
        cloudEmissive: 0x162b47,
        showSun: false,
        showMoon: true,
        sunVisPos: [184, 24, -76],
        sunDiscHex: 0xe2eeff,
        exposure: 1.05,
      },
    };

    // Real astronomical keyframes for Ålesund. Weather still modulates these
    // (clouds, rain, snow, fog), but the sun altitude drives the sky phase.
    interface TimeSkyKey {
      altitude: number;
      atmo: WeatherAtmosphere;
    }

    const TIME_SKY: TimeSkyKey[] = [
      {
        altitude: -18,
        atmo: {
          skyTop: '#01040d', skyMid: '#061226', skyHorizon: '#0c1c2e',
          fogHex: 0x06101c, fogDensity: 0.00085,
          sunColor: 0x9cc2f2, sunIntensity: 0.42, sunPos: [0, 0, 0],
          hemiSky: 0x132c47, hemiGround: 0x060a0e, hemiIntensity: 0.56,
          rimColor: 0x1e3a5a, rimIntensity: 0.12,
          cloudColor: 0x0a1424, cloudEmissive: 0x040912,
          showSun: false, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xdfe9ff, exposure: 0.8,
        },
      },
      {
        altitude: -12,
        atmo: {
          skyTop: '#041023', skyMid: '#0a2340', skyHorizon: '#24435c',
          fogHex: 0x0a1a2c, fogDensity: 0.00082,
          sunColor: 0xa6c4ef, sunIntensity: 0.46, sunPos: [0, 0, 0],
          hemiSky: 0x1a3a58, hemiGround: 0x0a1210, hemiIntensity: 0.6,
          rimColor: 0x2b5275, rimIntensity: 0.2,
          cloudColor: 0x13263e, cloudEmissive: 0x0a1624,
          showSun: false, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xdfe9ff, exposure: 0.84,
        },
      },
      {
        altitude: -6,
        atmo: {
          skyTop: '#0d2144', skyMid: '#284b70', skyHorizon: '#b8785e',
          fogHex: 0x3a4a5c, fogDensity: 0.0008,
          sunColor: 0xffb27a, sunIntensity: 0.5, sunPos: [0, 0, 0],
          hemiSky: 0x315a7a, hemiGround: 0x1b2218, hemiIntensity: 0.6,
          rimColor: 0xc97a5a, rimIntensity: 0.3,
          cloudColor: 0x5a4a5e, cloudEmissive: 0x3a2a3e,
          showSun: false, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xffd6a3, exposure: 0.88,
        },
      },
      {
        altitude: -2,
        atmo: {
          skyTop: '#2a2f66', skyMid: '#9c5a6e', skyHorizon: '#f2a15e',
          fogHex: 0xa06a5e, fogDensity: 0.00072,
          sunColor: 0xff9a55, sunIntensity: 1.05, sunPos: [0, 0, 0],
          hemiSky: 0xb06a7a, hemiGround: 0x3a2a22, hemiIntensity: 0.72,
          rimColor: 0xff8a4c, rimIntensity: 0.42,
          cloudColor: 0xffb08a, cloudEmissive: 0xb06a6a,
          showSun: false, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xff8a3d, exposure: 0.95,
        },
      },
      {
        altitude: 4,
        atmo: {
          skyTop: '#3a5fa8', skyMid: '#e08a6a', skyHorizon: '#ffe0a0',
          fogHex: 0xe0a080, fogDensity: 0.00068,
          sunColor: 0xffc07a, sunIntensity: 1.65, sunPos: [0, 0, 0],
          hemiSky: 0xf0b090, hemiGround: 0x4a3a2a, hemiIntensity: 0.82,
          rimColor: 0xffb060, rimIntensity: 0.5,
          cloudColor: 0xffd0b0, cloudEmissive: 0xe0a090,
          showSun: true, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xffb347, exposure: 1.0,
        },
      },
      {
        altitude: 15,
        atmo: {
          skyTop: '#2b9fe8', skyMid: '#7fd2fa', skyHorizon: '#fff0c7',
          fogHex: 0xbde7fa, fogDensity: 0.00055,
          sunColor: 0xfff1d6, sunIntensity: 1.78, sunPos: [0, 0, 0],
          hemiSky: 0x9fd8ff, hemiGround: 0x455a36, hemiIntensity: 0.86,
          rimColor: 0x8bb6e8, rimIntensity: 0.44,
          cloudColor: 0xffffff, cloudEmissive: 0xdbeafe,
          showSun: true, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xffd24c, exposure: 0.96,
        },
      },
      {
        altitude: 45,
        atmo: {
          skyTop: '#1a7fc9', skyMid: '#5fc0f0', skyHorizon: '#e8f7ff',
          fogHex: 0xb0e0f5, fogDensity: 0.0005,
          sunColor: 0xfffaf0, sunIntensity: 2.0, sunPos: [0, 0, 0],
          hemiSky: 0xaee4ff, hemiGround: 0x4a6038, hemiIntensity: 0.95,
          rimColor: 0x7aaee0, rimIntensity: 0.4,
          cloudColor: 0xffffff, cloudEmissive: 0xe0f2fe,
          showSun: true, showMoon: false, sunVisPos: [0, 0, 0],
          sunDiscHex: 0xfff4d6, exposure: 1.0,
        },
      },
    ];

    interface ComputedSkyAtmosphere {
      atmo: WeatherAtmosphere;
      starOpacity: number;
      nightFactor: number;
      environmentIntensity: number;
      sunScene: [number, number, number];
      moonScene: [number, number, number];
    }

    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const lerpHex = (a: number, b: number, t: number) =>
      new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
    const lerpCss = (a: string, b: string, t: number) =>
      `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

    const lerpAtmosphere = (a: WeatherAtmosphere, b: WeatherAtmosphere, t: number): WeatherAtmosphere => ({
      skyTop: lerpCss(a.skyTop, b.skyTop, t),
      skyMid: lerpCss(a.skyMid, b.skyMid, t),
      skyHorizon: lerpCss(a.skyHorizon, b.skyHorizon, t),
      fogHex: lerpHex(a.fogHex, b.fogHex, t),
      fogDensity: lerp(a.fogDensity, b.fogDensity, t),
      sunColor: lerpHex(a.sunColor, b.sunColor, t),
      sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
      sunPos: [0, 0, 0],
      hemiSky: lerpHex(a.hemiSky, b.hemiSky, t),
      hemiGround: lerpHex(a.hemiGround, b.hemiGround, t),
      hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
      rimColor: lerpHex(a.rimColor, b.rimColor, t),
      rimIntensity: lerp(a.rimIntensity, b.rimIntensity, t),
      cloudColor: lerpHex(a.cloudColor, b.cloudColor, t),
      cloudEmissive: lerpHex(a.cloudEmissive, b.cloudEmissive, t),
      showSun: false,
      showMoon: false,
      sunVisPos: [0, 0, 0],
      sunDiscHex: lerpHex(a.sunDiscHex, b.sunDiscHex, t),
      exposure: lerp(a.exposure, b.exposure, t),
    });

    const timeAtmosphere = (sunAltitude: number): WeatherAtmosphere => {
      if (sunAltitude <= TIME_SKY[0].altitude) return TIME_SKY[0].atmo;
      for (let i = 1; i < TIME_SKY.length; i++) {
        const hi = TIME_SKY[i];
        if (sunAltitude <= hi.altitude) {
          const lo = TIME_SKY[i - 1];
          const t = (sunAltitude - lo.altitude) / (hi.altitude - lo.altitude);
          return lerpAtmosphere(lo.atmo, hi.atmo, clamp01(t));
        }
      }
      return TIME_SKY[TIME_SKY.length - 1].atmo;
    };

    const computeSkyAtmosphere = (weather: WeatherType, sky: SkyState): ComputedSkyAtmosphere => {
      const sunScene = horizontalToScene(sky.sun.altitude, sky.sun.azimuth, 600);
      const moonScene = horizontalToScene(sky.moon.altitude, sky.moon.azimuth, 600);
      const nightFactor = clamp01((-sky.sun.altitude - 1) / 11);
      const daylight = clamp01((sky.sun.altitude + 6) / 18);
      const deepNight = TIME_SKY[0].atmo;
      let base = timeAtmosphere(sky.sun.altitude);

      if (weather === 'aurora') {
        base = { ...WEATHER_ATMOSPHERE.aurora, sunPos: [0, 0, 0], sunVisPos: [0, 0, 0] };
      } else if (weather === 'golden') {
        base = timeAtmosphere(0);
      } else if (weather === 'rain' || weather === 'overcast' || weather === 'snow') {
        const w = WEATHER_ATMOSPHERE[weather];
        // Overcast weather must not paint daylight over a dark sky. Keep the
        // cloud/fog palette but pull it toward the real night palette first.
        const nightWeather = lerpAtmosphere(w, deepNight, nightFactor * 0.92);
        const strength = weather === 'rain' ? 0.62 : weather === 'overcast' ? 0.68 : 0.5;
        const f = strength * (0.58 + daylight * 0.42);
        base = lerpAtmosphere(base, nightWeather, f);
        base.fogDensity = lerp(base.fogDensity, nightWeather.fogDensity, strength * (0.45 + daylight * 0.55));
        base.sunIntensity *= weather === 'rain' ? 0.35 : weather === 'overcast' ? 0.45 : 0.6;
        base.cloudColor = nightWeather.cloudColor;
        base.cloudEmissive = nightWeather.cloudEmissive;
      }

      const starClear = weather === 'rain' ? 0.04 : weather === 'overcast' ? 0.12 : weather === 'snow' ? 0.28 : weather === 'aurora' ? 1 : 1;
      const starOpacity = weather === 'aurora' ? 1 : nightFactor * starClear;
      const showSun = sky.sun.altitude > -1.5 && weather !== 'rain' && weather !== 'overcast' && weather !== 'snow';
      const showMoon = sky.moon.altitude > -1.5 && nightFactor > 0.04;
      const lightScene = sky.sun.altitude > -2 ? sunScene : moonScene;
      // The studio environment map is intentionally bright; dim it at night
      // so it cannot turn the whole diorama into daylight after sunset.
      const environmentIntensity =
        (0.075 + (1 - nightFactor) * 0.825) *
        (weather === 'overcast' ? 0.9 : weather === 'rain' ? 0.8 : 1);

      return {
        atmo: {
          ...base,
          sunPos: [lightScene[0] * 0.55, Math.max(25, lightScene[1] * 0.55), lightScene[2] * 0.55],
          showSun,
          showMoon,
          sunVisPos: sunScene,
        },
        starOpacity,
        nightFactor,
        environmentIntensity,
        sunScene,
        moonScene,
      };
    };

    scene.background = new THREE.Color(WEATHER_ATMOSPHERE.sun.fogHex);
    scene.fog = new THREE.FogExp2(WEATHER_ATMOSPHERE.sun.fogHex, WEATHER_ATMOSPHERE.sun.fogDensity);

    // Studio Environment Reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 1;
    pmremGenerator.dispose();

    // Near-isometric low-FOV perspective camera allowing deep street-level zoom!
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.8, 1600);
    camera.position.set(-275, 215, 275);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -6, 6);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 12;
    controls.maxDistance = 560;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.455;
    controls.screenSpacePanning = false;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    controls.addEventListener('start', () => {
      // Cancel scripted transitions immediately when user grabs camera
      cameraGoalPosRef.current = null;
      cameraGoalTargetRef.current = null;
    });

    // Warm Sun Key Light + Cool Nordic Sky Hemisphere Fill + Subtle Rim
    const hemiLight = new THREE.HemisphereLight(0x9fd8ff, 0x455a36, 0.86);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.78);
    sunLight.position.set(110, 145, 75);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 420;
    const d = 155;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x8bb6e8, 0.48);
    rimLight.position.set(-120, 60, -110);
    scene.add(rimLight);

    // =========================================================
    // CARTOON / CLUB PENGUIN CEL-SHADING & DARK INK OUTLINES
    // =========================================================
    const toonGradientData = new Uint8Array([122, 202, 255]);
    const toonGradientMap = new THREE.DataTexture(toonGradientData, 3, 1, THREE.RedFormat);
    toonGradientMap.minFilter = THREE.NearestFilter;
    toonGradientMap.magFilter = THREE.NearestFilter;
    toonGradientMap.generateMipmaps = false;
    toonGradientMap.needsUpdate = true;

    const cartoonEdgeMat = new THREE.LineBasicMaterial({ color: 0x102744 });
    const cartoonHullMat = new THREE.MeshBasicMaterial({
      color: 0x102744,
      side: THREE.BackSide,
    });
    const toonMatCache = new Map<THREE.Material, THREE.MeshToonMaterial>();
    const noopRaycast = () => {};

    const toCartoonToonMat = (src: THREE.Material): THREE.Material => {
      if (src.userData?.skipCartoon || src instanceof THREE.MeshToonMaterial) return src;
      if (
        !(src instanceof THREE.MeshStandardMaterial) &&
        !(src instanceof THREE.MeshLambertMaterial) &&
        !(src instanceof THREE.MeshPhongMaterial)
      ) {
        return src;
      }
      // Preserve glass, glowing windows/lanterns, and transparent overlays
      if (src.transparent && src.opacity < 0.85) return src;
      if ('emissiveIntensity' in src && (src.emissiveIntensity ?? 0) > 0.08) return src;

      const cached = toonMatCache.get(src);
      if (cached) return cached;

      const col = src.color ? src.color.clone() : new THREE.Color(0xffffff);
      const hsl = { h: 0, s: 0, l: 0 };
      col.getHSL(hsl);
      // Punch up saturation slightly for cheerful Club Penguin storybook vibrancy
      col.setHSL(hsl.h, Math.min(1, hsl.s * 1.18 + (hsl.s > 0.08 ? 0.04 : 0)), Math.min(0.95, hsl.l * 1.04));

      const litSrc = src as THREE.MeshStandardMaterial;
      const toon = new THREE.MeshToonMaterial({
        color: col,
        map: src.map ?? null,
        gradientMap: toonGradientMap,
        transparent: src.transparent,
        opacity: src.opacity,
        side: src.side,
        vertexColors: src.vertexColors,
        alphaTest: src.alphaTest,
        emissive: litSrc.emissive ?? new THREE.Color(0x000000),
        emissiveMap: litSrc.emissiveMap ?? null,
        emissiveIntensity: litSrc.emissiveIntensity ?? 0,
      });
      toon.userData = { ...src.userData };
      toonMatCache.set(src, toon);
      return toon;
    };

    const applyCartoonToonStyle = (root: THREE.Object3D, skipOutlines = false) => {
      const meshes: THREE.Mesh[] = [];
      root.traverse((obj) => {
        if (obj.userData?.isCartoonOutline || obj.userData?.skipCartoon) return;
        if (obj.layers.mask === 2) return; // Layer 1 = invisible click hit proxies
        if ((obj as THREE.Mesh).isMesh) {
          meshes.push(obj as THREE.Mesh);
        }
      });

      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i];
        if (mesh.userData?.cartoonStyled) continue;
        mesh.userData.cartoonStyled = true;

        // Convert standard/lambert materials into crisp 3-band toon materials
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => toCartoonToonMat(m));
        } else if (mesh.material) {
          mesh.material = toCartoonToonMat(mesh.material);
        }

        // Skip outlines on InstancedMeshes, transparent glass/water, or huge terrain/road slabs
        if (skipOutlines || (mesh as THREE.InstancedMesh).isInstancedMesh) continue;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (!mat || (mat.transparent && mat.opacity < 0.85)) continue;

        const geo = mesh.geometry;
        if (!geo) continue;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox;
        if (!bb) continue;
        const sx = bb.max.x - bb.min.x;
        const sy = bb.max.y - bb.min.y;
        const sz = bb.max.z - bb.min.z;
        const maxDim = Math.max(sx, sy, sz);
        const minDim = Math.min(sx, sy, sz);
        if (maxDim > 95 || maxDim < 0.16) continue;
        if (maxDim > 18 && minDim < 0.15) continue; // skip flat plaza/road decals

        const geoType = geo.type;
        const isOrganic =
          geoType === 'SphereGeometry' ||
          geoType === 'CapsuleGeometry' ||
          geoType === 'IcosahedronGeometry' ||
          geoType === 'DodecahedronGeometry' ||
          geoType === 'ConeGeometry' ||
          geoType === 'CylinderGeometry';

        if (isOrganic && maxDim < 6.5) {
          const hull = new THREE.Mesh(geo, cartoonHullMat);
          hull.scale.setScalar(maxDim < 0.8 ? 1.09 : 1.055);
          hull.castShadow = false;
          hull.receiveShadow = false;
          hull.raycast = noopRaycast;
          hull.userData.isCartoonOutline = true;
          mesh.add(hull);
        } else {
          const edgesGeo = new THREE.EdgesGeometry(geo, 26);
          const outline = new THREE.LineSegments(edgesGeo, cartoonEdgeMat);
          outline.raycast = noopRaycast;
          outline.userData.isCartoonOutline = true;
          mesh.add(outline);
        }
      }
    };

    // =========================================================
    // 0. PROCEDURAL SKY DOME, SUN/MOON, CLOUDS & WEATHER FX
    // =========================================================
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 16;
    skyCanvas.height = 256;
    const skyCtx = skyCanvas.getContext('2d')!;
    const skyTexture = new THREE.CanvasTexture(skyCanvas);
    skyTexture.colorSpace = THREE.SRGBColorSpace;

    const drawSkyGradient = (atmo: WeatherAtmosphere) => {
      const grad = skyCtx.createLinearGradient(0, 0, 0, skyCanvas.height);
      grad.addColorStop(0.0, atmo.skyTop);
      grad.addColorStop(0.38, atmo.skyMid);
      grad.addColorStop(0.56, atmo.skyHorizon);
      grad.addColorStop(1.0, atmo.skyHorizon);
      skyCtx.fillStyle = grad;
      skyCtx.fillRect(0, 0, skyCanvas.width, skyCanvas.height);
      skyTexture.needsUpdate = true;
    };
    drawSkyGradient(WEATHER_ATMOSPHERE.sun);

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(720, 32, 20),
      new THREE.MeshBasicMaterial({
        map: skyTexture,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    scene.add(skyDome);

    // Visible 3D Sun + Soft Halo + Crescent Moon
    const celestialGroup = new THREE.Group();
    scene.add(celestialGroup);

    const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xffd24c, fog: false });
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(8.5, 24, 24), sunDiscMat);
    celestialGroup.add(sunDisc);

    const sunHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffe89e,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      fog: false,
    });
    const sunHalo = new THREE.Mesh(new THREE.SphereGeometry(14.5, 24, 24), sunHaloMat);
    celestialGroup.add(sunHalo);

    const moonGroup = new THREE.Group();
    const moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(6.8, 22, 22),
      new THREE.MeshBasicMaterial({ color: 0xeaf2ff, fog: false }),
    );
    const moonGlow = new THREE.Mesh(
      new THREE.SphereGeometry(11.5, 20, 20),
      new THREE.MeshBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        fog: false,
      }),
    );
    moonGroup.add(moonDisc, moonGlow);
    moonGroup.visible = false;
    celestialGroup.add(moonGroup);

    // Cute Multi-Puff Drifting 3D Clouds (clearly visible across the sky!)
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.35,
      roughness: 0.92,
      metalness: 0.0,
      fog: false,
    });
    const cloudEntries: {
      group: THREE.Group;
      baseY: number;
      speed: number;
      phase: number;
    }[] = [];

    const cloudSpecs: [number, number, number, number, number][] = [
      [155, 28, -118, 1.35, 2.2],
      [92, 34, -155, 1.45, 1.8],
      [14, 38, -172, 1.5, 2.6],
      [-55, 36, -158, 1.3, 2.0],
      [172, 22, -24, 1.25, 1.6],
      [195, 25, 42, 1.2, 2.4],
      [126, 40, -142, 1.15, 1.4],
      [-115, 34, -125, 1.25, 2.1],
      [48, 30, -162, 1.1, 2.8],
      [165, 35, -82, 1.2, 1.5],
      [-16, 44, -148, 1.3, 1.7],
      [148, 18, 12, 1.1, 2.0],
      [74, 46, -120, 1.05, 1.9],
      [-86, 42, -135, 1.15, 2.3],
    ];
    const puffGeo = new THREE.SphereGeometry(3.2, 14, 12);
    for (let ci = 0; ci < cloudSpecs.length; ci++) {
      const [cx, cy, cz, sc, spd] = cloudSpecs[ci];
      const cg = new THREE.Group();
      const puffs: [number, number, number, number][] = [
        [0, 0.5, 0, 1.25],
        [-3.1, -0.1, 0.4, 0.95],
        [3.1, -0.05, -0.3, 1.0],
        [-1.4, 1.2, -0.4, 0.92],
        [1.5, 1.0, 0.5, 0.88],
      ];
      for (const [px, py, pz, ps] of puffs) {
        const pm = new THREE.Mesh(puffGeo, cloudMat);
        pm.position.set(px, py, pz);
        pm.scale.set(ps * 1.15, ps * 0.78, ps * 0.95);
        cg.add(pm);
      }
      cg.position.set(cx, cy, cz);
      cg.scale.setScalar(sc);
      cg.rotation.y = (ci % 3) * 0.45 - 0.35;
      scene.add(cg);
      cloudEntries.push({ group: cg, baseY: cy, speed: spd, phase: ci * 1.3 });
    }

    // Northern Lights (Aurora) Ribbons & Sky Stars
    const auroraGroup = new THREE.Group();
    auroraGroup.visible = false;
    scene.add(auroraGroup);

    const auroraBands: {
      geo: THREE.PlaneGeometry;
      basePos: Float32Array;
      phase: number;
    }[] = [];
    const bandSpecs = [
      { x: 55, y: 36, z: -175, ry: 0.45, w: 260, h: 28, phase: 0 },
      { x: 165, y: 32, z: -65, ry: -0.78, w: 220, h: 26, phase: 2.1 },
    ];
    for (const bs of bandSpecs) {
      const geo = new THREE.PlaneGeometry(bs.w, bs.h, 40, 2);
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const cA = new THREE.Color(0x34d399);
      const cB = new THREE.Color(0x22d3ee);
      const cC = new THREE.Color(0xa855f7);
      for (let i = 0; i < count; i++) {
        const u = (geo.attributes.position.getX(i) / bs.w) + 0.5;
        const v = (geo.attributes.position.getY(i) / bs.h) + 0.5;
        const c = u < 0.5 ? cA.clone().lerp(cB, u * 2) : cB.clone().lerp(cC, (u - 0.5) * 2);
        const fade = Math.sin(v * Math.PI);
        colors[i * 3] = c.r * fade;
        colors[i * 3 + 1] = c.g * fade;
        colors[i * 3 + 2] = c.b * fade;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const basePos = new Float32Array(geo.attributes.position.array);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      );
      mesh.position.set(bs.x, bs.y, bs.z);
      mesh.rotation.y = bs.ry;
      auroraGroup.add(mesh);
      auroraBands.push({ geo, basePos, phase: bs.phase });
    }

    // Real night sky: bright stars from the HYG catalogue, projected for
    // Ålesund's latitude and the current local sidereal time.
    const starTextureCanvas = document.createElement('canvas');
    starTextureCanvas.width = 64;
    starTextureCanvas.height = 64;
    const starTexCtx = starTextureCanvas.getContext('2d')!;
    const starGrad = starTexCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    starGrad.addColorStop(0, 'rgba(255,255,255,1)');
    starGrad.addColorStop(0.22, 'rgba(255,255,255,0.92)');
    starGrad.addColorStop(0.55, 'rgba(255,255,255,0.25)');
    starGrad.addColorStop(1, 'rgba(255,255,255,0)');
    starTexCtx.fillStyle = starGrad;
    starTexCtx.fillRect(0, 0, 64, 64);
    const starTexture = new THREE.CanvasTexture(starTextureCanvas);
    starTexture.colorSpace = THREE.SRGBColorSpace;

    const starColor = (colorIndex: number): THREE.Color => {
      if (colorIndex < -0.1) return new THREE.Color(0xaac8ff);
      if (colorIndex < 0.3) return new THREE.Color(0xd6e2ff);
      if (colorIndex < 0.65) return new THREE.Color(0xfff8f0);
      if (colorIndex < 1.1) return new THREE.Color(0xffe4c4);
      if (colorIndex < 1.6) return new THREE.Color(0xffc890);
      return new THREE.Color(0xffb070);
    };

    interface StarLayer {
      records: readonly StarRecord[];
      points: THREE.Points;
      positions: Float32Array;
      material: THREE.PointsMaterial;
      baseOpacity: number;
    }
    const STAR_RADIUS = 660;
    const starLayers: StarLayer[] = [];
    const starBuckets = [
      { maxMagnitude: 1.5, size: 4.8, opacity: 1 },
      { maxMagnitude: 3.0, size: 3.2, opacity: 0.95 },
      { maxMagnitude: 4.6, size: 2.1, opacity: 0.8 },
    ];
    let starMinMagnitude = -2;
    for (const bucket of starBuckets) {
      const records = BRIGHT_STARS.filter(
        (star) => star[2] > starMinMagnitude && star[2] <= bucket.maxMagnitude,
      );
      starMinMagnitude = bucket.maxMagnitude;
      if (records.length === 0) continue;
      const positions = new Float32Array(records.length * 3);
      const colors = new Float32Array(records.length * 3);
      for (let i = 0; i < records.length; i++) {
        const c = starColor(records[i][3]);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const material = new THREE.PointsMaterial({
        size: bucket.size,
        map: starTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: false,
        alphaTest: 0.02,
        fog: false,
      });
      const points = new THREE.Points(geometry, material);
      points.frustumCulled = false;
      scene.add(points);
      starLayers.push({ records, points, positions, material, baseOpacity: bucket.opacity });
    }

    const updateStarField = (localSiderealTime: number) => {
      for (const layer of starLayers) {
        for (let i = 0; i < layer.records.length; i++) {
          const star = layer.records[i];
          const horizontal = equatorialToHorizontal(
            star[0],
            star[1],
            ALESUND_LAT,
            localSiderealTime,
          );
          if (horizontal.altitude < -1) {
            layer.positions[i * 3] = 0;
            layer.positions[i * 3 + 1] = -1000;
            layer.positions[i * 3 + 2] = 0;
          } else {
            const [x, y, z] = horizontalToScene(
              horizontal.altitude,
              horizontal.azimuth,
              STAR_RADIUS,
            );
            layer.positions[i * 3] = x;
            layer.positions[i * 3 + 1] = y;
            layer.positions[i * 3 + 2] = z;
          }
        }
        const position = layer.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        position.needsUpdate = true;
      }
    };

    const setStarOpacity = (opacity: number) => {
      for (const layer of starLayers) {
        layer.material.opacity = opacity * layer.baseOpacity;
        layer.points.visible = opacity > 0.01;
      }
    };

    // =========================================================
    // 0b. METEOR FALLS — strays and showers, with impact craters
    // =========================================================
    const meteorRoot = new THREE.Group();
    meteorRoot.frustumCulled = false;
    scene.add(meteorRoot);

    const meteorUp = new THREE.Vector3(0, 1, 0);
    const meteorTailDir = new THREE.Vector3();
    const meteorHeadGeo = new THREE.SphereGeometry(0.72, 10, 8);
    const meteorOuterGeo = new THREE.CylinderGeometry(0.035, 1.25, 1, 7, 1, true);
    meteorOuterGeo.translate(0, 0.5, 0);
    const meteorInnerGeo = new THREE.CylinderGeometry(0.012, 0.46, 1, 6, 1, true);
    meteorInnerGeo.translate(0, 0.5, 0);

    interface MeteorFlight {
      group: THREE.Group;
      head: THREE.Mesh;
      headMat: THREE.MeshBasicMaterial;
      outerTrail: THREE.Mesh;
      outerMat: THREE.MeshBasicMaterial;
      innerTrail: THREE.Mesh;
      innerMat: THREE.MeshBasicMaterial;
      glow: THREE.Sprite;
      glowMat: THREE.SpriteMaterial;
      start: THREE.Vector3;
      end: THREE.Vector3;
      startedAt: number;
      duration: number;
      size: number;
      arc: number;
      active: boolean;
    }

    const meteorFlights: MeteorFlight[] = [];
    for (let i = 0; i < 6; i++) {
      const group = new THREE.Group();
      const headMat = new THREE.MeshBasicMaterial({
        color: 0xfff7d8,
        transparent: true,
        opacity: 1,
        fog: false,
        toneMapped: false,
      });
      const head = new THREE.Mesh(meteorHeadGeo, headMat);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xff7a24,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const outerTrail = new THREE.Mesh(meteorOuterGeo, outerMat);
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xfff2c0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const innerTrail = new THREE.Mesh(meteorInnerGeo, innerMat);
      const glowMat = new THREE.SpriteMaterial({
        map: starTexture,
        color: 0xffd66a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.renderOrder = 3;
      group.add(head, outerTrail, innerTrail, glow);
      group.visible = false;
      meteorRoot.add(group);
      meteorFlights.push({
        group,
        head,
        headMat,
        outerTrail,
        outerMat,
        innerTrail,
        innerMat,
        glow,
        glowMat,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        startedAt: 0,
        duration: 1,
        size: 1,
        arc: 0,
        active: false,
      });
    }

    const impactRingGeo = new THREE.RingGeometry(0.62, 0.9, 28);
    impactRingGeo.rotateX(-Math.PI / 2);
    const impactCraterGeo = new THREE.RingGeometry(0.55, 2.3, 28);
    impactCraterGeo.rotateX(-Math.PI / 2);
    const impactRockGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const impactRockSmallGeo = new THREE.IcosahedronGeometry(0.22, 0);
    const impactSparkCount = 22;

    interface MeteorImpact {
      group: THREE.Group;
      flash: THREE.Sprite;
      flashMat: THREE.SpriteMaterial;
      ring: THREE.Mesh;
      ringMat: THREE.MeshBasicMaterial;
      sparks: THREE.Points;
      sparkMat: THREE.PointsMaterial;
      sparkPositions: Float32Array;
      sparkVelocities: Float32Array;
      rockGroup: THREE.Group;
      rockMats: THREE.MeshStandardMaterial[];
      crater: THREE.Mesh;
      craterMat: THREE.MeshBasicMaterial;
      glow: THREE.Sprite;
      glowMat: THREE.SpriteMaterial;
      light: THREE.PointLight;
      startedAt: number;
      active: boolean;
    }

    const meteorImpacts: MeteorImpact[] = [];
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const flashMat = new THREE.SpriteMaterial({
        map: starTexture,
        color: 0xfff2c7,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      });
      const flash = new THREE.Sprite(flashMat);
      flash.position.y = 1.35;
      flash.scale.setScalar(0.01);
      group.add(flash);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffc56d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const ring = new THREE.Mesh(impactRingGeo, ringMat);
      ring.position.y = 0.08;
      group.add(ring);

      const craterMat = new THREE.MeshBasicMaterial({
        color: 0x26170d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const crater = new THREE.Mesh(impactCraterGeo, craterMat);
      crater.position.y = 0.045;
      group.add(crater);

      const sparkPositions = new Float32Array(impactSparkCount * 3);
      const sparkVelocities = new Float32Array(impactSparkCount * 3);
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
      const sparkMat = new THREE.PointsMaterial({
        color: 0xffb35c,
        size: 0.32,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      });
      const sparks = new THREE.Points(sparkGeo, sparkMat);
      sparks.frustumCulled = false;
      group.add(sparks);

      const rockGroup = new THREE.Group();
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x4a423b,
        roughness: 0.82,
        metalness: 0.15,
        emissive: 0xff5b16,
        emissiveIntensity: 0.35,
      });
      const bigRock = new THREE.Mesh(impactRockGeo, rockMat);
      bigRock.position.y = 0.52;
      bigRock.scale.set(1.1, 0.82, 1);
      const smallRockA = new THREE.Mesh(impactRockSmallGeo, rockMat);
      smallRockA.position.set(0.54, 0.3, 0.18);
      const smallRockB = new THREE.Mesh(impactRockSmallGeo, rockMat);
      smallRockB.position.set(-0.38, 0.26, -0.42);
      smallRockB.scale.setScalar(0.8);
      rockGroup.add(bigRock, smallRockA, smallRockB);
      rockGroup.visible = false;
      group.add(rockGroup);

      const glowMat = new THREE.SpriteMaterial({
        map: starTexture,
        color: 0xff8a35,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.position.y = 0.48;
      glow.scale.setScalar(3.4);
      group.add(glow);

      const light = new THREE.PointLight(0xff7b2e, 0, 32, 2);
      light.position.y = 2.2;
      group.add(light);

      group.visible = false;
      scene.add(group);
      meteorImpacts.push({
        group,
        flash,
        flashMat,
        ring,
        ringMat,
        sparks,
        sparkMat,
        sparkPositions,
        sparkVelocities,
        rockGroup,
        rockMats: [rockMat],
        crater,
        craterMat,
        glow,
        glowMat,
        light,
        startedAt: 0,
        active: false,
      });
    }

    let nextMeteorShowerAt = 5.5;
    let showerMeteorsLeft = 0;
    let nextShowerMeteorAt = 0;
    let showerEndsAt = 0;
    let nextStrayMeteorAt = 12 + Math.random() * 8;
    let meteorPlayIntroDone = false;
    let meteorNoticeHideTimer = 0;

    const announceMeteorShower = () => {
      const notice = meteorNoticeRef.current;
      if (!notice) return;
      notice.textContent = '🌠 Meteor shower over campus — look up!';
      notice.style.opacity = '1';
      if (meteorNoticeHideTimer) window.clearTimeout(meteorNoticeHideTimer);
      meteorNoticeHideTimer = window.setTimeout(() => {
        if (meteorNoticeRef.current) meteorNoticeRef.current.style.opacity = '0';
        meteorNoticeHideTimer = 0;
      }, 5500);
    };

    const isClearMeteorImpactSpot = (x: number, z: number): boolean => {
      const margin = CAMPUS_HALF_SIZE - 10;
      if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
      if (Math.abs(x) > margin || Math.abs(z) > margin) return false;
      if (isWaterPoint(x, z)) return false;
      if (isPointOnRoad(x, z, 2.6)) return false;
      const hitboxes = simRef.current.hitboxes;
      const clearance = 2.2;
      for (let i = 0; i < hitboxes.length; i++) {
        const hb = hitboxes[i];
        if (!hb.solidForWalkers) continue;
        if (hb.shape === 'obb') {
          if (
            resolveCircleVsOBB(
              x,
              z,
              clearance,
              hb.x,
              hb.z,
              hb.halfW,
              hb.halfD,
              hb.angle,
            )
          ) {
            return false;
          }
        } else if (Math.hypot(x - hb.x, z - hb.z) < hb.radius + clearance) {
          return false;
        }
      }
      return true;
    };

    const pickMeteorImpactSpot = (): { x: number; y: number; z: number } => {
      const focusX = controls.target.x;
      const focusZ = controls.target.z;
      for (let attempt = 0; attempt < 36; attempt++) {
        const x = Math.max(
          -(CAMPUS_HALF_SIZE - 12),
          Math.min(
            CAMPUS_HALF_SIZE - 12,
            focusX + (Math.random() * 2 - 1) * 72,
          ),
        );
        const z = Math.max(
          -(CAMPUS_HALF_SIZE - 12),
          Math.min(
            CAMPUS_HALF_SIZE - 12,
            focusZ + (Math.random() * 2 - 1) * 66,
          ),
        );
        if (isClearMeteorImpactSpot(x, z)) {
          return { x, y: getTerrainHeightAt(x, z), z };
        }
      }
      return { x: 48, y: getTerrainHeightAt(48, 22), z: 22 };
    };

    const spawnMeteor = (nowSec: number) => {
      const flight = meteorFlights.find((m) => !m.active);
      if (!flight) return;
      const target = pickMeteorImpactSpot();
      flight.end.set(target.x, target.y, target.z);
      flight.start.set(
        target.x + (Math.random() * 2 - 1) * 52,
        165 + Math.random() * 95,
        target.z + (Math.random() * 2 - 1) * 46,
      );
      flight.size = 0.7 + Math.random() * 0.85;
      flight.duration = 1.05 + Math.random() * 0.75;
      flight.arc = (Math.random() * 2 - 1) * 10;
      flight.startedAt = nowSec;
      flight.active = true;
      flight.group.position.copy(flight.start);
      meteorTailDir.subVectors(flight.start, flight.end).normalize();
      flight.group.quaternion.setFromUnitVectors(meteorUp, meteorTailDir);
      flight.head.scale.setScalar(flight.size);
      flight.outerTrail.scale.set(
        flight.size * 1.35,
        9 + flight.size * 9,
        flight.size * 1.35,
      );
      flight.innerTrail.scale.set(
        flight.size * 0.95,
        6 + flight.size * 7,
        flight.size * 0.95,
      );
      flight.glow.scale.setScalar(14 * flight.size);
      flight.headMat.opacity = 1;
      flight.outerMat.opacity = 0.62;
      flight.innerMat.opacity = 0.92;
      flight.glowMat.opacity = 0.82;
      flight.group.visible = true;
    };

    const triggerMeteorImpact = (x: number, z: number, nowSec: number) => {
      const fx = meteorImpacts.find((m) => !m.active);
      if (!fx) return;
      fx.active = true;
      fx.startedAt = nowSec;
      fx.group.position.set(x, getTerrainHeightAt(x, z), z);
      fx.group.visible = true;
      fx.flash.scale.setScalar(4);
      fx.flashMat.opacity = 1;
      fx.ring.scale.setScalar(0.9);
      fx.ringMat.opacity = 0.9;
      fx.craterMat.opacity = 0.48;
      fx.crater.scale.setScalar(0.9);
      fx.rockGroup.visible = true;
      fx.rockGroup.scale.setScalar(0.08);
      fx.rockGroup.rotation.set(0, Math.random() * Math.PI, 0);
      for (const mat of fx.rockMats) mat.emissiveIntensity = 0.8;
      fx.glowMat.opacity = 0.85;
      fx.light.intensity = 55;
      fx.sparkMat.opacity = 1;
      for (let i = 0; i < impactSparkCount; i++) {
        fx.sparkPositions[i * 3] = 0;
        fx.sparkPositions[i * 3 + 1] = 0.35;
        fx.sparkPositions[i * 3 + 2] = 0;
        const angle = Math.random() * Math.PI * 2;
        const speed = 2 + Math.random() * 12;
        fx.sparkVelocities[i * 3] = Math.cos(angle) * speed;
        fx.sparkVelocities[i * 3 + 1] = 2 + Math.random() * 11;
        fx.sparkVelocities[i * 3 + 2] = Math.sin(angle) * speed;
      }
      (fx.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    };

    const updateMeteorFalls = (nowSec: number, dt: number) => {
      // Guarantee the first shower arrives shortly after entering the campus,
      // even if the title screen has been open for a while.
      if (!meteorPlayIntroDone && isPlayingRef.current) {
        meteorPlayIntroDone = true;
        nextMeteorShowerAt = Math.min(nextMeteorShowerAt, nowSec + 2.2);
        nextStrayMeteorAt = Math.min(nextStrayMeteorAt, nowSec + 2.2);
      }
      if (nowSec >= nextMeteorShowerAt) {
        showerMeteorsLeft = 5 + Math.floor(Math.random() * 4);
        nextShowerMeteorAt = nowSec;
        showerEndsAt = nowSec + 7.5;
        nextMeteorShowerAt = nowSec + 34 + Math.random() * 22;
        nextStrayMeteorAt = Math.max(
          nextStrayMeteorAt,
          showerEndsAt + 8 + Math.random() * 8,
        );
        announceMeteorShower();
      }

      if (
        showerMeteorsLeft > 0 &&
        nowSec >= nextShowerMeteorAt &&
        nowSec <= showerEndsAt
      ) {
        if (meteorFlights.some((m) => !m.active)) {
          spawnMeteor(nowSec);
          showerMeteorsLeft -= 1;
        } else {
          showerMeteorsLeft = 0;
        }
        nextShowerMeteorAt = nowSec + 0.35 + Math.random() * 0.75;
      } else if (showerMeteorsLeft <= 0 && nowSec >= nextStrayMeteorAt) {
        if (meteorFlights.some((m) => !m.active)) spawnMeteor(nowSec);
        nextStrayMeteorAt = nowSec + 14 + Math.random() * 12;
      }

      for (const flight of meteorFlights) {
        if (!flight.active) continue;
        const t = (nowSec - flight.startedAt) / flight.duration;
        if (t >= 1) {
          triggerMeteorImpact(flight.end.x, flight.end.z, nowSec);
          flight.active = false;
          flight.group.visible = false;
          continue;
        }
        const eased = t * t;
        const arc = Math.sin(t * Math.PI) * flight.arc;
        flight.group.position.set(
          flight.start.x + (flight.end.x - flight.start.x) * eased + arc,
          flight.start.y + (flight.end.y - flight.start.y) * eased,
          flight.start.z + (flight.end.z - flight.start.z) * eased,
        );
        const fade = Math.min(1, t / 0.07) * Math.min(1, (1 - t) / 0.1);
        flight.headMat.opacity = Math.max(0.1, fade);
        flight.outerMat.opacity = 0.62 * fade;
        flight.innerMat.opacity = 0.92 * fade;
        flight.glowMat.opacity = 0.82 * fade;
        const pulse = 1 + Math.sin(nowSec * 22 + flight.size * 10) * 0.18;
        flight.glow.scale.setScalar(14 * flight.size * pulse);
      }

      for (const fx of meteorImpacts) {
        if (!fx.active) continue;
        const age = nowSec - fx.startedAt;
        if (age > 44) {
          fx.active = false;
          fx.group.visible = false;
          continue;
        }
        if (age < 0.32) {
          fx.flashMat.opacity = 1 - age / 0.32;
          fx.flash.scale.setScalar(4 + age * 36);
          fx.light.intensity = 55 * (1 - age / 0.32);
        } else {
          fx.flashMat.opacity = 0;
          fx.light.intensity = 0;
        }
        fx.ring.scale.setScalar(0.9 + age * 11);
        fx.ringMat.opacity = Math.max(0, 0.9 - age * 1.7);
        if (age < 1.1) {
          for (let i = 0; i < impactSparkCount; i++) {
            fx.sparkPositions[i * 3] += fx.sparkVelocities[i * 3] * dt;
            fx.sparkPositions[i * 3 + 1] += fx.sparkVelocities[i * 3 + 1] * dt;
            fx.sparkPositions[i * 3 + 2] += fx.sparkVelocities[i * 3 + 2] * dt;
            fx.sparkVelocities[i * 3 + 1] -= 12 * dt;
          }
          (fx.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
          fx.sparkMat.opacity = 1 - age / 1.1;
        } else {
          fx.sparkMat.opacity = 0;
        }
        const rockT = Math.min(1, age / 0.28);
        fx.rockGroup.scale.setScalar(0.08 + 0.92 * rockT);
        fx.rockGroup.rotation.y += dt * 0.16;
        const rockFade = Math.max(0, Math.min(1, (44 - age) / 6));
        fx.glowMat.opacity =
          0.65 * rockFade * (0.65 + 0.35 * Math.sin(nowSec * 2.6));
        fx.craterMat.opacity = 0.48 * Math.max(0, Math.min(1, (44 - age) / 10));
        for (const mat of fx.rockMats) mat.emissiveIntensity = 0.65 * rockFade;
      }
    };

    // Rain Streak System (500 drops around camera target)
    const rainCount = 500;
    const rainOffsets = new Float32Array(rainCount * 3);
    const rainVerts = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      rainOffsets[i * 3] = (((i * 73) % 1000) / 1000 - 0.5) * 180;
      rainOffsets[i * 3 + 1] = ((i * 41) % 60);
      rainOffsets[i * 3 + 2] = (((i * 97) % 1000) / 1000 - 0.5) * 180;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainVerts, 3));
    const rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    rainLines.visible = false;
    rainLines.frustumCulled = false;
    scene.add(rainLines);

    // Snow Flake System (560 swirling flakes)
    const snowCount = 560;
    const snowOffsets = new Float32Array(snowCount * 3);
    const snowVerts = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowOffsets[i * 3] = (((i * 67) % 1000) / 1000 - 0.5) * 190;
      snowOffsets[i * 3 + 1] = ((i * 31) % 58);
      snowOffsets[i * 3 + 2] = (((i * 89) % 1000) / 1000 - 0.5) * 190;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowVerts, 3));
    const snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 1.5,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    snowPoints.visible = false;
    snowPoints.frustumCulled = false;
    scene.add(snowPoints);

    // Breeze Drifting Leaves/Specks (120 light drifting wisps)
    const breezeCount = 120;
    const breezeOffsets = new Float32Array(breezeCount * 3);
    const breezeVerts = new Float32Array(breezeCount * 3);
    for (let i = 0; i < breezeCount; i++) {
      breezeOffsets[i * 3] = (((i * 53) % 1000) / 1000 - 0.5) * 190;
      breezeOffsets[i * 3 + 1] = 2 + ((i * 17) % 24);
      breezeOffsets[i * 3 + 2] = (((i * 79) % 1000) / 1000 - 0.5) * 190;
    }
    const breezeGeo = new THREE.BufferGeometry();
    breezeGeo.setAttribute('position', new THREE.BufferAttribute(breezeVerts, 3));
    const breezePoints = new THREE.Points(
      breezeGeo,
      new THREE.PointsMaterial({
        color: 0xbef264,
        size: 1.05,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    breezePoints.visible = false;
    breezePoints.frustumCulled = false;
    scene.add(breezePoints);

    // Rain Splash Ripple Rings (18 expanding rings on asphalt & plazas)
    const rainRipplePool: {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      rx: number;
      rz: number;
      age: number;
      life: number;
    }[] = [];
    const rippleRingGeo = new THREE.RingGeometry(0.18, 0.28, 16);
    rippleRingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 18; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(rippleRingGeo, rMat);
      rMesh.visible = false;
      scene.add(rMesh);
      rainRipplePool.push({
        mesh: rMesh,
        mat: rMat,
        rx: (((i * 47) % 100) - 50) * 1.1,
        rz: (((i * 83) % 100) - 50) * 1.1,
        age: (i * 0.14) % 0.9,
        life: 0.75 + (i % 4) * 0.12,
      });
    }

    // Coastal Mist Ribbons (visible during 'overcast' Mist weather!)
    const mistGroup = new THREE.Group();
    mistGroup.visible = false;
    scene.add(mistGroup);
    const mistPlanes: { mesh: THREE.Mesh; baseX: number; baseY: number; speed: number; phase: number }[] = [];
    const mistGeo = new THREE.PlaneGeometry(110, 42);
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xe2ecf4,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mistSpecs: [number, number, number, number, number][] = [
      [-92, 5.5, -18, 1.8, 0],
      [-76, 8.2, 22, 1.4, 1.2],
      [-28, 11.0, -40, 2.1, 2.3],
      [25, 9.5, 16, 1.6, 3.1],
      [-60, 4.2, 54, 1.9, 4.0],
    ];
    for (const [mx, my, mz, mspd, mp] of mistSpecs) {
      const mPlane = new THREE.Mesh(mistGeo, mistMat);
      mPlane.position.set(mx, my, mz);
      mPlane.rotation.x = -Math.PI * 0.38;
      mistGroup.add(mPlane);
      mistPlanes.push({ mesh: mPlane, baseX: mx, baseY: my, speed: mspd, phase: mp });
    }

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createCampusTextures(maxAniso);

    // =========================================================
    // 1. CUTAWAY DIORAMA SLAB & BORGUNDFJORDEN WATER CROSS-SECTION
    // =========================================================
    const slabGroup = new THREE.Group();
    scene.add(slabGroup);

    // Sculpted grass terrain mesh (carving out the fjord bay cleanly!)
    const segs = 64;
    const terrainGeo = new THREE.PlaneGeometry(CAMPUS_HALF_SIZE * 2, CAMPUS_HALF_SIZE * 2, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      let vy = 0;

      // Carve fjord seabed on the left coast; otherwise match getTerrainHeightAt exact surface
      const shore = fjordShorelineX(vz);
      if (vx < shore + 2.5 && vz > -62 && vz < 82) {
        const depthT = Math.min(1, (shore + 2.5 - vx) / 28);
        vy = -depthT * 10.5;
      } else {
        vy = Math.max(0, getTerrainHeightAt(vx, vz) - 0.04);
      }
      posAttr.setY(i, vy);
    }
    terrainGeo.computeVertexNormals();

    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassTop,
      roughness: 0.92,
      metalness: 0.0,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, grassMat);
    terrainMesh.receiveShadow = true;
    slabGroup.add(terrainMesh);

    // Stratified rocky/earthy cutaway skirt walls around the 260m x 260m block
    const skirtHeight = 18;
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.soilCutaway,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const wallSpecs: { w: number; x: number; z: number; ry: number; isFjordWall?: boolean }[] = [
      { w: CAMPUS_HALF_SIZE * 2, x: 0, z: CAMPUS_HALF_SIZE, ry: 0 }, // Front-right
      { w: CAMPUS_HALF_SIZE * 2, x: 0, z: -CAMPUS_HALF_SIZE, ry: Math.PI }, // Back-left
      { w: CAMPUS_HALF_SIZE * 2, x: -CAMPUS_HALF_SIZE, z: 0, ry: -Math.PI / 2, isFjordWall: true }, // Front-left (Fjord!)
      { w: CAMPUS_HALF_SIZE * 2, x: CAMPUS_HALF_SIZE, z: 0, ry: Math.PI / 2 }, // Back-right
    ];
    for (const ws of wallSpecs) {
      const wallGeo = new THREE.PlaneGeometry(ws.w, skirtHeight, ws.isFjordWall ? 48 : 1, 1);
      if (ws.isFjordWall) {
        // Carve top edge down to seabed depth along z in [-58, +78] so water cross-section shows!
        const p = wallGeo.attributes.position;
        for (let vi = 0; vi < p.count; vi++) {
          const ly = p.getY(vi);
          if (ly > 0) {
            const worldZ = -p.getX(vi); // rotated -PI/2 around Y maps local +X to +Z or -Z
            const absZ = Math.abs(worldZ);
            if (worldZ > -58 && worldZ < 78) {
              const tShore = Math.min(1, Math.min(worldZ - -58, 78 - worldZ) / 22);
              p.setY(vi, ly - tShore * 10.2);
            } else if (absZ > 90 && worldZ < -90) {
              p.setY(vi, ly + 3.2);
            }
          }
        }
        wallGeo.computeVertexNormals();
      }
      const wMesh = new THREE.Mesh(wallGeo, skirtMat);
      wMesh.position.set(ws.x, -skirtHeight / 2 + 0.05, ws.z);
      wMesh.rotation.y = ws.ry;
      slabGroup.add(wMesh);
    }

    // Bottom dark slab cap
    const bottomCap = new THREE.Mesh(
      new THREE.PlaneGeometry(CAMPUS_HALF_SIZE * 2, CAMPUS_HALF_SIZE * 2),
      new THREE.MeshStandardMaterial({ color: 0x22201f, roughness: 0.98 }),
    );
    bottomCap.rotation.x = Math.PI / 2;
    bottomCap.position.y = -skirtHeight;
    slabGroup.add(bottomCap);

    // Translucent Borgundfjorden Water Volume (matching left cutaway corner in image!)
    const waterShape = new THREE.Shape();
    waterShape.moveTo(-130, -58);
    waterShape.lineTo(-94, -18);
    waterShape.lineTo(-97, 15);
    waterShape.lineTo(-95, 44);
    waterShape.lineTo(-130, 78);
    waterShape.closePath();

    const waterGeo = new THREE.ExtrudeGeometry(waterShape, {
      depth: 10.5,
      bevelEnabled: false,
    });
    waterGeo.rotateX(Math.PI / 2);

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x136f8a,
      roughness: 0.14,
      metalness: 0.08,
      bumpMap: textures.waterBump,
      bumpScale: 0.08,
      transparent: true,
      opacity: 0.78,
      clearcoat: 0.95,
      depthWrite: false,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = -1.1;
    waterMesh.renderOrder = 2;
    slabGroup.add(waterMesh);

    // =========================================================
    // 2. ROADS, ROUNDABOUT, PARKING LOTS & PLAZAS (Y >= 0.03)
    // =========================================================
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphalt,
      roughness: 0.85,
    });
    roadMat.userData.skipCartoon = true;
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const yellowLineMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });

    function addRoadSegment(x1: number, z1: number, x2: number, z2: number, rw: number) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) return;
      const ang = Math.atan2(dz, dx);
      const edgeOffset = rw * 0.5 - 0.42;

      const subSteps = Math.max(1, Math.ceil(len / 5.0));
      for (let sIdx = 0; sIdx < subSteps; sIdx++) {
        const t0 = sIdx / subSteps;
        const t1 = (sIdx + 1) / subSteps;
        const sx1 = x1 + dx * t0;
        const sz1 = z1 + dz * t0;
        const sx2 = x1 + dx * t1;
        const sz2 = z1 + dz * t1;
        const segLen = Math.hypot(sx2 - sx1, sz2 - sz1);
        const mx = (sx1 + sx2) * 0.5;
        const mz = (sz1 + sz2) * 0.5;
        const gy1 = getTerrainHeightAt(sx1, sz1);
        const gy2 = getTerrainHeightAt(sx2, sz2);
        const gyMid = Math.max(getTerrainHeightAt(mx, mz), (gy1 + gy2) * 0.5);
        const pitch = Math.atan2(gy2 - gy1, Math.max(0.1, segLen));

        const segGroup = new THREE.Group();
        segGroup.position.set(mx, gyMid, mz);
        segGroup.rotation.order = 'YXZ';
        segGroup.rotation.y = -ang;
        segGroup.rotation.z = pitch;

        const overlap = sIdx === subSteps - 1 ? 0.45 : 0.25;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(segLen + overlap, 0.08, rw), roadMat);
        seg.position.y = 0;
        seg.receiveShadow = true;
        segGroup.add(seg);

        // Norwegian yellow dashed centerline
        if (sIdx % 2 === 0 && segLen >= 1.6) {
          const dash = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.min(2.5, segLen * 0.72), 0.34),
            yellowLineMat,
          );
          dash.rotation.x = -Math.PI / 2;
          dash.position.set(0, 0.056, 0);
          segGroup.add(dash);
        }

        // Solid white outer edge lines along both curbs
        for (const side of [-1, 1]) {
          const edge = new THREE.Mesh(new THREE.PlaneGeometry(segLen + overlap * 0.6, 0.24), lineMat);
          edge.rotation.x = -Math.PI / 2;
          edge.position.set(0, 0.053, edgeOffset * side);
          segGroup.add(edge);
        }

        slabGroup.add(segGroup);
      }

      // Asphalt corner joint disc so multi-segment bends connect seamlessly without overlaps or gaps
      if (Math.hypot(x1 - ROUNDABOUT_CENTER.x, z1 - ROUNDABOUT_CENTER.z) > ROUNDABOUT_CENTER.outerRadius + 1.5) {
        const jGy = getTerrainHeightAt(x1, z1);
        const joint = new THREE.Mesh(new THREE.CylinderGeometry(rw * 0.5, rw * 0.5, 0.076, 16), roadMat);
        joint.position.set(x1, jGy - 0.003, z1);
        joint.receiveShadow = true;
        slabGroup.add(joint);
      }
    }

    for (const road of CAMPUS_ROADS) {
      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        addRoadSegment(a.x, a.z, b.x, b.z, road.width);
      }
    }

    // White zebra crosswalks (gangfelt) at campus crossings & bus stops
    const addCrosswalk = (cx: number, cz: number, roadWidth: number, roadAngle: number) => {
      const stripeCount = Math.max(5, Math.floor(roadWidth / 1.15));
      const group = new THREE.Group();
      for (let si = 0; si < stripeCount; si++) {
        const offset = (si - (stripeCount - 1) / 2) * 1.05;
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.55), lineMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(0, 0.062, offset);
        group.add(bar);
      }
      group.position.set(cx, getTerrainHeightAt(cx, cz), cz);
      group.rotation.y = roadAngle;
      slabGroup.add(group);
    };
    addCrosswalk(-79, 8, 9.2, Math.PI / 2); // Fjord bus stop crossing
    addCrosswalk(-1, 18, 9.0, Math.PI / 2); // Ankeret central boulevard crossing
    addCrosswalk(-32, 90, 9.0, 0.1); // Campus boulevard crossing near roundabout

    // Roundabout (Rundkjøring) ring, lane markings, yield lines & central green island
    const rbY = getTerrainHeightAt(ROUNDABOUT_CENTER.x, ROUNDABOUT_CENTER.z);
    const rbRing = new THREE.Mesh(
      new THREE.RingGeometry(ROUNDABOUT_CENTER.innerRadius, ROUNDABOUT_CENTER.outerRadius, 36),
      roadMat,
    );
    rbRing.rotation.x = -Math.PI / 2;
    rbRing.position.set(ROUNDABOUT_CENTER.x, rbY + 0.036, ROUNDABOUT_CENTER.z);
    rbRing.receiveShadow = true;
    slabGroup.add(rbRing);

    const rbOuterStripe = new THREE.Mesh(
      new THREE.RingGeometry(
        ROUNDABOUT_CENTER.outerRadius - 0.55,
        ROUNDABOUT_CENTER.outerRadius - 0.25,
        40,
      ),
      lineMat,
    );
    rbOuterStripe.rotation.x = -Math.PI / 2;
    rbOuterStripe.position.set(ROUNDABOUT_CENTER.x, rbY + 0.056, ROUNDABOUT_CENTER.z);
    slabGroup.add(rbOuterStripe);

    const rbMidR = (ROUNDABOUT_CENTER.innerRadius + ROUNDABOUT_CENTER.outerRadius) * 0.5;
    for (let a = 0; a < 16; a++) {
      if (a % 2 === 1) continue;
      const theta = (a / 16) * Math.PI * 2;
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.28), yellowLineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.rotation.z = -theta + Math.PI / 2;
      dash.position.set(
        ROUNDABOUT_CENTER.x + Math.cos(theta) * rbMidR,
        rbY + 0.058,
        ROUNDABOUT_CENTER.z + Math.sin(theta) * rbMidR,
      );
      slabGroup.add(dash);
    }

    // Yield triangles (vikeplikt) around roundabout entries
    for (const entryAng of [0.1, 1.8, 3.25, 4.9]) {
      for (let tri = -1; tri <= 1; tri++) {
        const tTheta = entryAng + tri * 0.08;
        const yieldBar = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.42), lineMat);
        yieldBar.rotation.x = -Math.PI / 2;
        yieldBar.rotation.z = -tTheta + Math.PI / 2;
        yieldBar.position.set(
          ROUNDABOUT_CENTER.x + Math.cos(tTheta) * (ROUNDABOUT_CENTER.outerRadius + 0.6),
          rbY + 0.058,
          ROUNDABOUT_CENTER.z + Math.sin(tTheta) * (ROUNDABOUT_CENTER.outerRadius + 0.6),
        );
        slabGroup.add(yieldBar);
      }
    }

    const rbCurb = new THREE.Mesh(
      new THREE.CylinderGeometry(
        ROUNDABOUT_CENTER.innerRadius + 0.4,
        ROUNDABOUT_CENTER.innerRadius + 0.6,
        0.35,
        28,
      ),
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8 }),
    );
    rbCurb.position.set(ROUNDABOUT_CENTER.x, rbY + 0.14, ROUNDABOUT_CENTER.z);
    slabGroup.add(rbCurb);

    const rbGrass = new THREE.Mesh(
      new THREE.CylinderGeometry(ROUNDABOUT_CENTER.innerRadius, ROUNDABOUT_CENTER.innerRadius, 0.42, 28),
      grassMat,
    );
    rbGrass.position.set(ROUNDABOUT_CENTER.x, rbY + 0.16, ROUNDABOUT_CENTER.z);
    rbGrass.receiveShadow = true;
    slabGroup.add(rbGrass);

    // Parking Lot Asphalt Aprons + White Stall Lines (cleanly aligned with shifted boulevard & Ankeret)
    const parkingLots = [
      { x: -37, z: 6, w: 62, d: 44, angle: -0.06 }, // Main NMK Lot
      { x: 10, z: 64, w: 22, d: 24, angle: 0 }, // Central-Front Ankeret Lot
      { x: 78, z: -43, w: 12, d: 54, angle: 0 }, // East Lot (clears northern terrace slope)
    ];
    for (const lot of parkingLots) {
      const lotY = getTerrainHeightAt(lot.x, lot.z);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(lot.w, 0.06, lot.d), roadMat);
      pad.position.set(lot.x, lotY + 0.005, lot.z);
      pad.rotation.y = lot.angle;
      pad.receiveShadow = true;
      slabGroup.add(pad);
    }

    // Crisp white parking lane stripes in Main NMK Lot & Central Lot
    for (let pz = -10; pz <= 22; pz += 8) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(54, 0.28), lineMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.rotation.z = -0.06;
      stripe.position.set(-37, getTerrainHeightAt(-37, pz) + 0.048, pz);
      slabGroup.add(stripe);
    }
    for (let pz = 56; pz <= 70; pz += 8) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.24), lineMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(10, getTerrainHeightAt(10, pz) + 0.048, pz);
      slabGroup.add(stripe);
    }

    // Ankeret Paved Stone Plaza & Coastal Gravel Trail
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.plazaStone,
      roughness: 0.82,
    });
    const ankeretPlaza = new THREE.Mesh(new THREE.BoxGeometry(46, 0.08, 18), plazaMat);
    ankeretPlaza.position.set(27, 0.04, 38);
    ankeretPlaza.receiveShadow = true;
    slabGroup.add(ankeretPlaza);

    // Sunlit gravel walking trail up the back forest hill (matching image!)
    const trailMat = new THREE.MeshStandardMaterial({ color: 0xd2c4a8, roughness: 0.92 });
    const forestTrail = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 34), trailMat);
    forestTrail.position.set(18, 2.2, -110);
    forestTrail.rotation.x = -0.11;
    slabGroup.add(forestTrail);

    // Stepped Concentric Green Terraces (Upper-Right Amphitheater!)
    const terraceGreenMat = new THREE.MeshStandardMaterial({ color: 0x5c8c3d, roughness: 0.88 });
    const stoneStepMat = new THREE.MeshStandardMaterial({ color: 0x868a82, roughness: 0.88 });
    for (let tIdx = 0; tIdx < 8; tIdx++) {
      const rOuter = 30 - tIdx * 2.8;
      const tierY = 0.55 + tIdx * 0.65;
      const tierGeo = new THREE.CylinderGeometry(rOuter, rOuter + 0.35, 0.55, 28, 1, false, 0, Math.PI * 0.85);
      const tier = new THREE.Mesh(tierGeo, terraceGreenMat);
      tier.position.set(74, tierY, -104);
      tier.rotation.y = -Math.PI * 0.42;
      tier.receiveShadow = true;
      slabGroup.add(tier);

      // Thin stone riser lip on each step
      const lipGeo = new THREE.CylinderGeometry(rOuter + 0.36, rOuter + 0.36, 0.18, 28, 1, true, 0, Math.PI * 0.85);
      const lip = new THREE.Mesh(lipGeo, stoneStepMat);
      lip.position.set(74, tierY - 0.15, -104);
      lip.rotation.y = -Math.PI * 0.42;
      slabGroup.add(lip);
    }

    // =========================================================
    // 3. ARCHITECTURAL BUILDINGS, BOATHOUSES, PIERS & SAILBOATS
    // =========================================================
    const interactables: THREE.Object3D[] = [];
    const hitboxProxyMap = new Map<string, THREE.Mesh>();
    const movableStaticMeshes = new Map<
      string,
      { mesh: THREE.Object3D; yOffset: number; phase?: number }
    >();

    const registerHitProxy = (
      ref: SelectedEntityRef,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle = 0,
    ) => {
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      proxy.position.set(x, y, z);
      proxy.rotation.y = angle;
      proxy.layers.set(1);
      proxy.userData.selectRef = ref;
      scene.add(proxy);
      interactables.push(proxy);
      if (ref?.type === 'hitbox') {
        hitboxProxyMap.set(ref.id, proxy);
      }
      return proxy;
    };

    // Interior & Exterior Building Registry (seamless cutaway multi-level views including B1 basements!)
    const buildingInteriorMap = new Map<
      string,
      {
        shell: THREE.Object3D;
        interior: THREE.Group | null;
        visual: BuiltInteriorVisual | null;
        baseY: number;
      }
    >();
    const getIndoorFloorOffsetY = (viewedFloor: number, entityFloor: number): number =>
      entityFloor * FLOOR_HEIGHT_M + (viewedFloor < 0 ? FLOOR_HEIGHT_M + 0.16 : 0);
    const isIndoorFloorVisible = (viewedFloor: number, entityFloor: number): boolean =>
      viewedFloor < 0 ? entityFloor === viewedFloor : entityFloor >= 0 && entityFloor <= viewedFloor;
    const registerBuildingShell = (id: string, shell: THREE.Object3D, baseY = 0) => {
      buildingInteriorMap.set(id, { shell, interior: null, visual: null, baseY });
    };
    const ensureInteriorVisual = (bldgId: string): THREE.Group | null => {
      const entry = buildingInteriorMap.get(bldgId);
      if (!entry) return null;
      if (entry.interior) return entry.interior;
      const hb = simRef.current.hitboxes.find((h) => h.id === bldgId);
      const spec = getBuildingInteriorSpec(bldgId);
      if (!hb || !spec) return null;
      const built = buildBuildingInteriorGroup(hb, spec, textures, isSoftwareGl);
      built.group.position.set(hb.x, entry.baseY, hb.z);
      built.group.rotation.y = -hb.angle;
      built.group.visible = false;
      applyCartoonToonStyle(built.group);
      scene.add(built.group);
      entry.visual = built;
      entry.interior = built.group;
      return built.group;
    };

    // NMK 3-Wing Maritime Complex + Skybridges + Flagpoles
    const nmkWings = [
      { id: 'bldg_nmk_south', x: -36, z: -36, w: 64, d: 19, h: 14 },
      { id: 'bldg_nmk_mid', x: -34, z: -62, w: 66, d: 19, h: 15 },
      { id: 'bldg_nmk_north', x: -32, z: -88, w: 68, d: 19, h: 16 },
    ];
    for (const w of nmkWings) {
      const wing = buildModernAcademicWing({
        width: w.w,
        depth: w.d,
        height: w.h,
        wallTint: 0xd8dce2,
        roofTint: 0x3b424d,
        textures,
      });
      wing.position.set(w.x, 0, w.z);
      wing.rotation.y = -0.08;
      scene.add(wing);
      registerBuildingShell(w.id, wing, 0);
      registerHitProxy({ type: 'hitbox', id: w.id }, w.x, w.h / 2, w.z, w.w, w.h, w.d, -0.08);
    }

    // Skybridges connecting NMK wings
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0x8bb6d6,
      roughness: 0.22,
      metalness: 0.4,
    });
    for (const bz of [-49, -75]) {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(10, 4.5, 10), bridgeMat);
      bridge.position.set(-22, 9.5, bz);
      bridge.castShadow = true;
      scene.add(bridge);
    }

    // Norwegian Flagpoles in front of NMK South Plaza
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.7, roughness: 0.3 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xba0c2f, roughness: 0.7, side: THREE.DoubleSide });
    const flagMeshes: { mesh: THREE.Mesh; phase: number }[] = [];
    for (let fi = 0; fi < 3; fi++) {
      const fx = [-26, -20, -14][fi];
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 11, 8), poleMat);
      pole.position.set(fx, 5.5, -20);
      scene.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.35), flagMat);
      flag.position.set(fx + 1.1, 10.1, -20);
      scene.add(flag);
      flagMeshes.push({ mesh: flag, phase: fi * 1.1 });
    }

    // Ankeret Main Rotunda Building
    const ankeret = buildAnkeretRotundaBuilding(textures, isSoftwareGl);
    ankeret.position.set(33, 0, 14);
    scene.add(ankeret);
    registerBuildingShell('bldg_ankeret', ankeret, 0);
    registerHitProxy({ type: 'hitbox', id: 'bldg_ankeret' }, 33, 7, 14, 46, 14, 42);

    const ankeretGlowMats: THREE.MeshStandardMaterial[] = [];
    ankeret.traverse((obj) => {
      const gm = (obj as THREE.Object3D).userData?.weatherGlowMat as THREE.MeshStandardMaterial | undefined;
      if (gm) ankeretGlowMats.push(gm);
    });

    // Lanternen 6-story Tower + Mechatronics/Nursing Lab Hall
    const lanternen = buildModernAcademicWing({
      width: 15,
      depth: 44,
      height: 21,
      wallTint: 0xe4e6ea,
      roofTint: 0x454c57,
      textures,
    });
    lanternen.position.set(28, 0, -48);
    scene.add(lanternen);
    registerBuildingShell('bldg_lanternen_tower', lanternen, 0);
    registerHitProxy({ type: 'hitbox', id: 'bldg_lanternen_tower' }, 28, 10.5, -48, 15, 21, 44);

    const labHall = buildModernAcademicWing({
      width: 32,
      depth: 38,
      height: 9.5,
      wallTint: 0xd9dde2,
      roofTint: 0x4a515d,
      textures,
    });
    labHall.position.set(52, 0, -46);
    scene.add(labHall);
    registerBuildingShell('bldg_lab_hall', labHall, 0);
    registerHitProxy({ type: 'hitbox', id: 'bldg_lab_hall' }, 52, 4.8, -46, 32, 9.5, 38);

    // Teknologibygget (Lower-Right Wedge White Building)
    const wedge = buildModernAcademicWing({
      width: 36,
      depth: 26,
      height: 12.5,
      wallTint: 0xf1f3f5,
      roofTint: 0x3b424d,
      textures,
    });
    wedge.position.set(56, 0, 70);
    wedge.rotation.y = 0.06;
    scene.add(wedge);
    registerBuildingShell('bldg_wedge_south', wedge, 0);
    registerHitProxy({ type: 'hitbox', id: 'bldg_wedge_south' }, 56, 6.2, 70, 36, 12.5, 26, 0.06);

    // Sundebygget (Far-Right East Wing)
    const eastWing = buildModernAcademicWing({
      width: 20,
      depth: 68,
      height: 14,
      wallTint: 0xf2f4f7,
      roofTint: 0x3f4652,
      textures,
    });
    eastWing.position.set(98, 0, -48);
    scene.add(eastWing);
    registerBuildingShell('bldg_east_wing', eastWing, 0);
    registerHitProxy({ type: 'hitbox', id: 'bldg_east_wing' }, 98, 7, -48, 20, 14, 68);

    // Fogdegården Historic Norwegian Houses
    const historicSpecs = [
      { id: 'house_fogde_red', x: -42, z: 54, w: 14, d: 11, wh: 5.5, rh: 3.6, wc: 0xf4ecd8, rc: 0x9b4432, rot: -0.15 },
      { id: 'house_fogde_white', x: -22, z: 56, w: 15, d: 11, wh: 6.0, rh: 3.8, wc: 0xf5f5f2, rc: 0x373f4a, rot: 0.25 },
      { id: 'house_cottage_west', x: -41, z: 74, w: 9, d: 8, wh: 4.0, rh: 2.8, wc: 0xf7f7f3, rc: 0x373f4a, rot: -0.1 },
      { id: 'house_cottage_east', x: -25, z: 77, w: 8.4, d: 7.6, wh: 3.8, rh: 2.6, wc: 0xf7f7f3, rc: 0x373f4a, rot: -0.08 },
    ];
    for (const hs of historicSpecs) {
      const house = buildPitchedHouse({
        width: hs.w,
        depth: hs.d,
        wallHeight: hs.wh,
        roofHeight: hs.rh,
        wallColor: hs.wc,
        roofColor: hs.rc,
        textures,
        withChimney: true,
      });
      house.position.set(hs.x, 0, hs.z);
      house.rotation.y = hs.rot;
      scene.add(house);
      registerBuildingShell(hs.id, house, 0);
      registerHitProxy({ type: 'hitbox', id: hs.id }, hs.x, (hs.wh + hs.rh) / 2, hs.z, hs.w, hs.wh + hs.rh, hs.d, hs.rot);
    }

    // Woods Onboarding Cabin (Skogshytta) in north pine clearing
    const cabinY = getTerrainHeightAt(20, -116);
    const setupCabin = buildTimberCabinModel(textures);
    setupCabin.position.set(20, cabinY, -116);
    scene.add(setupCabin);
    registerBuildingShell('bldg_setup_cabin', setupCabin, cabinY);
    registerHitProxy({ type: 'hitbox', id: 'bldg_setup_cabin' }, 20, cabinY + 3.4, -116, 11.4, 6.8, 9.4);

    // Fjord Boathouses (Naustene), Wooden Piers & Bobbing Sailboats
    const naustSpecs = [
      { id: 'naust_1', x: -96, z: 14, wc: 0xdca03c, rc: 0x3a3d42 },
      { id: 'naust_2', x: -97, z: 27, wc: 0xdfa745, rc: 0x454950 },
      { id: 'naust_3', x: -97, z: 42, wc: 0xa64632, rc: 0x3b3e45 },
    ];
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x8d6e4c, roughness: 0.9 });
    for (const ns of naustSpecs) {
      const naust = buildPitchedHouse({
        width: 9,
        depth: 6.4,
        wallHeight: 3.2,
        roofHeight: 2.4,
        wallColor: ns.wc,
        roofColor: ns.rc,
        textures,
      });
      naust.position.set(ns.x, -0.3, ns.z);
      naust.rotation.y = -0.1;
      scene.add(naust);
      registerBuildingShell(ns.id, naust, -0.3);
      registerHitProxy({ type: 'hitbox', id: ns.id }, ns.x, 2.5, ns.z, 10, 5.5, 7, -0.1);

      // Wooden timber dock jutting into Borgundfjorden
      const pier = new THREE.Mesh(new THREE.BoxGeometry(11, 0.35, 2.2), pierMat);
      pier.position.set(ns.x - 8.5, -0.55, ns.z);
      pier.castShadow = true;
      pier.receiveShadow = true;
      scene.add(pier);
    }

    // Render Visible 3D Doorway Porticos, Steps & Lanterns at all Building/House/Boathouse Entrances!
    const entranceGlowMats: {
      doorGlassMat: THREE.MeshStandardMaterial;
      lanternMat: THREE.MeshStandardMaterial;
    }[] = [];
    for (const hb of simRef.current.hitboxes) {
      if (!hb.entrances || hb.entrances.length === 0) continue;
      const porticoStyle =
        hb.id === 'bldg_ankeret'
          ? 'ankeret'
          : hb.kind === 'house'
            ? 'historic'
            : hb.kind === 'boathouse'
              ? 'boathouse'
              : 'modern';
      for (const ent of hb.entrances) {
        const portico = buildEntrancePortico(porticoStyle);
        const gy = hb.kind === 'boathouse' ? -0.3 : getTerrainHeightAt(ent.x, ent.z);
        portico.group.position.set(ent.x, gy, ent.z);
        portico.group.rotation.y = ent.angle;
        scene.add(portico.group);
        entranceGlowMats.push({
          doorGlassMat: portico.doorGlassMat,
          lanternMat: portico.lanternMat,
        });
      }
    }

    const boatConfigs = [
      { id: 'boat_1', x: -111, z: 8, rot: 0.25, color: 0xf8fafc },
      { id: 'boat_2', x: -112, z: 24, rot: -0.15, color: 0xf1f5f9 },
      { id: 'boat_3', x: -115, z: 40, rot: 0.35, color: 0xe2e8f0 },
    ];
    const boatMeshes: { id: string; mesh: THREE.Group; baseY: number; phase: number }[] = [];
    for (let i = 0; i < boatConfigs.length; i++) {
      const bc = boatConfigs[i];
      const boat = buildSailboatModel(bc.color);
      boat.position.set(bc.x, -1.2, bc.z);
      boat.rotation.y = bc.rot;
      scene.add(boat);
      boatMeshes.push({ id: bc.id, mesh: boat, baseY: -1.2, phase: i * 1.9 });
      movableStaticMeshes.set(bc.id, { mesh: boat, yOffset: -1.2, phase: i * 1.9 });
      registerHitProxy({ type: 'hitbox', id: bc.id }, bc.x, 3, bc.z, 5, 8, 9);
    }

    // Outdoor Coffee Kiosk, Vending Machines, Bus Shelters & Cedar Benches
    const kioskGroup = new THREE.Group();
    const kioskBase = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 2.2, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.78 }),
    );
    kioskBase.position.y = 1.1;
    kioskGroup.add(kioskBase);
    const kioskAwning = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.3, 3.0),
      new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.65 }),
    );
    kioskAwning.position.y = 2.6;
    kioskGroup.add(kioskAwning);
    kioskGroup.position.set(20, 0, 40);
    scene.add(kioskGroup);
    movableStaticMeshes.set('plaza_ankeret_coffee', { mesh: kioskGroup, yOffset: 0 });
    registerHitProxy({ type: 'hitbox', id: 'plaza_ankeret_coffee' }, 20, 1.5, 40, 4.8, 3, 3.6);

    // Campus Wardrobe Tent (Klesteltet) at Ankeret South Plaza
    const wardrobeTent = buildWardrobeTentModel();
    wardrobeTent.position.set(42, 0, 42);
    scene.add(wardrobeTent);
    registerHitProxy({ type: 'hitbox', id: 'tent_wardrobe' }, 42, 1.8, 42, 5.6, 3.6, 4.4);

    // Mystic Golden Creator Dumpling Shrine on the Green Amphitheater Ridge
    const dumplingTerrainY = getTerrainHeightAt(68, -82);
    const creatorDumpling = buildCreatorDumplingModel();
    creatorDumpling.group.position.set(68, dumplingTerrainY, -82);
    scene.add(creatorDumpling.group);
    registerHitProxy({ type: 'hitbox', id: 'creator_dumpling' }, 68, dumplingTerrainY + 1.3, -82, 2.8, 2.8, 2.8);

    // Instanced 1st-Person Street Detail Props (streetlamps, bistro tables, harbor bollards, timetable signs)
    const streetDetails = buildStreetDetailsGroup();
    scene.add(streetDetails);

    // 3 Interactable Campus Vending Machines
    const vendingSpots = [
      { id: 'vending_ankeret', x: 11, z: 37, ry: 0 },
      { id: 'vending_nmk', x: -8, z: -24, ry: 0 },
      { id: 'vending_wedge', x: 36, z: 66, ry: -Math.PI / 2 },
    ];
    for (const vm of vendingSpots) {
      const vmMesh = buildVendingMachineModel();
      vmMesh.position.set(vm.x, 0, vm.z);
      vmMesh.rotation.y = vm.ry;
      scene.add(vmMesh);
      movableStaticMeshes.set(vm.id, { mesh: vmMesh, yOffset: 0 });
      registerHitProxy({ type: 'hitbox', id: vm.id }, vm.x, 1.05, vm.z, 1.6, 2.2, 1.3, vm.ry);
    }

    // 3D Club Arcade Cabinet on Ankeret Plaza (physical in-world Mini-Games Hub!)
    const arcadeGroup = new THREE.Group();
    const arcadeBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 2.2, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.4 }),
    );
    arcadeBody.position.y = 1.1;
    arcadeBody.castShadow = true;
    arcadeGroup.add(arcadeBody);
    const arcadeScreen = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.85, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9, roughness: 0.1 }),
    );
    arcadeScreen.position.set(0, 1.38, 0.56);
    arcadeGroup.add(arcadeScreen);
    const arcadeMarquee = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.32, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x9333ea, emissiveIntensity: 1.0, roughness: 0.2 }),
    );
    arcadeMarquee.position.set(0, 2.02, 0.56);
    arcadeGroup.add(arcadeMarquee);
    const arcadeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.14, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.4 }),
    );
    arcadeDeck.position.set(0, 0.88, 0.68);
    arcadeGroup.add(arcadeDeck);
    arcadeGroup.position.set(14.4, 0, 37.0);
    scene.add(arcadeGroup);
    movableStaticMeshes.set('arcade_kiosk_ankeret', { mesh: arcadeGroup, yOffset: 0 });
    registerHitProxy({ type: 'hitbox', id: 'arcade_kiosk_ankeret' }, 14.4, 1.15, 37.0, 1.8, 2.4, 1.5, 0);

    // 3D Ålesund Auto Works & Freight Booth beside main parking lot
    const garageGroup = new THREE.Group();
    const garageBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.35, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.5 }),
    );
    garageBody.position.y = 1.175;
    garageBody.castShadow = true;
    garageGroup.add(garageBody);
    const garageStripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.28, 1.72),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.6, roughness: 0.3 }),
    );
    garageStripe.position.y = 2.22;
    garageGroup.add(garageStripe);
    const garageSign = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.45, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.75, roughness: 0.25 }),
    );
    garageSign.position.set(0, 1.68, 0.84);
    garageGroup.add(garageSign);
    garageGroup.position.set(-16.5, 0, 42.5);
    scene.add(garageGroup);
    movableStaticMeshes.set('garage_kiosk_lot', { mesh: garageGroup, yOffset: 0 });
    registerHitProxy({ type: 'hitbox', id: 'garage_kiosk_lot' }, -16.5, 1.25, 42.5, 2.6, 2.6, 1.9, 0);

    // Glowing Emerald Sims Click-to-Move Ground Marker Ring + Bobbing Plumbob Diamond
    const simsWalkMarker = new THREE.Group();
    const simsRing = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.58, 28),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    simsRing.rotation.x = -Math.PI / 2;
    simsRing.position.y = 0.08;
    simsWalkMarker.add(simsRing);
    const simsDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.85, roughness: 0.2 }),
    );
    simsDiamond.scale.set(0.75, 1.35, 0.75);
    simsDiamond.position.y = 0.85;
    simsWalkMarker.add(simsDiamond);
    simsWalkMarker.visible = false;
    scene.add(simsWalkMarker);

    // 3 Bus Stop Shelters
    const busStopSpots = [
      { id: 'stop_fjord', x: -74, z: 16, ry: Math.PI / 2 },
      { id: 'stop_ankeret', x: 4, z: 27, ry: -0.25 },
      { id: 'stop_nmk_north', x: -18, z: -104, ry: 0 },
    ];
    const shelterMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });
    const shelterGlass = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.45,
      roughness: 0.15,
    });
    for (const bs of busStopSpots) {
      const sg = new THREE.Group();
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 1.6), shelterMat);
      roof.position.y = 2.55;
      sg.add(roof);
      const back = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.12), shelterGlass);
      back.position.set(0, 1.25, -0.7);
      sg.add(back);
      sg.position.set(bs.x, 0, bs.z);
      sg.rotation.y = bs.ry;
      scene.add(sg);
      movableStaticMeshes.set(bs.id, { mesh: sg, yOffset: 0 });
      registerHitProxy({ type: 'hitbox', id: bs.id }, bs.x, 1.4, bs.z, 4, 3, 2.5);
    }

    // Cedar Benches
    const benchSpots = [
      { id: 'bench_plaza_1', x: 8, z: 36, ry: 0 },
      { id: 'bench_fjord_1', x: -88, z: 20, ry: Math.PI / 2 },
      { id: 'bench_fogde_1', x: -31, z: 65, ry: 0.2 },
    ];
    const benchWood = new THREE.MeshStandardMaterial({ color: 0xb47b44, roughness: 0.8 });
    for (const bn of benchSpots) {
      const bGroup = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.65), benchWood);
      seat.position.y = 0.5;
      bGroup.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.12), benchWood);
      back.position.set(0, 0.8, -0.26);
      bGroup.add(back);
      bGroup.position.set(bn.x, 0, bn.z);
      bGroup.rotation.y = bn.ry;
      scene.add(bGroup);
      movableStaticMeshes.set(bn.id, { mesh: bGroup, yOffset: 0 });
      registerHitProxy({ type: 'hitbox', id: bn.id }, bn.x, 0.6, bn.z, 2.6, 1.4, 1.4);
    }

    // Terraced Hill & Roundabout island (fixed landscape markers)
    registerHitProxy({ type: 'hitbox', id: 'terrace_amfi' }, 74, 4, -92, 26, 8, 22);
    registerHitProxy({ type: 'hitbox', id: 'roundabout_island' }, ROUNDABOUT_CENTER.x, 2, ROUNDABOUT_CENTER.z, 13, 5, 13);

    // =========================================================
    // 4. INSTANCED CAMPUS TREES (ALL MOVABLE!) & PARKED CARS
    // =========================================================
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.42, 3.2, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
    const leafGeo = new THREE.IcosahedronGeometry(2.35, 1);
    const leafSubGeo = new THREE.IcosahedronGeometry(1.75, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const pineGeo = new THREE.ConeGeometry(2.2, 5.2, 7);
    const pineTopGeo = new THREE.ConeGeometry(1.5, 4.0, 7);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });

    const deciduousTrees = CAMPUS_TREES.filter((t) => !t.isPine);
    const pineTrees = CAMPUS_TREES.filter((t) => t.isPine);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, CAMPUS_TREES.length);
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, deciduousTrees.length);
    const leafSubInst = new THREE.InstancedMesh(leafSubGeo, leafMat, deciduousTrees.length);
    const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, pineTrees.length);
    const pineTopInst = new THREE.InstancedMesh(pineTopGeo, pineMat, pineTrees.length);
    trunkInst.castShadow = !isSoftwareGl;
    leafInst.castShadow = !isSoftwareGl;
    leafSubInst.castShadow = !isSoftwareGl;
    pineInst.castShadow = !isSoftwareGl;

    const treeSlotLookup = new Map<
      string,
      { tree: (typeof CAMPUS_TREES)[number]; trunkIdx: number; subIdx: number }
    >();

    let dIdx = 0;
    let pIdx = 0;
    for (let i = 0; i < CAMPUS_TREES.length; i++) {
      const tr = CAMPUS_TREES[i];
      const baseY = tr.z < -92 ? ((-92 - tr.z) / 38) * 4.2 : 0;
      _scale.set(tr.scale, tr.scale, tr.scale);
      _quat.identity();
      _v3.set(tr.x, baseY + 1.6 * tr.scale, tr.z);
      _mat4.compose(_v3, _quat, _scale);
      trunkInst.setMatrixAt(i, _mat4);

      _color.set(tr.tint);
      if (tr.isPine) {
        treeSlotLookup.set(tr.id, { tree: tr, trunkIdx: i, subIdx: pIdx });
        _v3.set(tr.x, baseY + 4.0 * tr.scale, tr.z);
        _mat4.compose(_v3, _quat, _scale);
        pineInst.setMatrixAt(pIdx, _mat4);
        pineInst.setColorAt(pIdx, _color);

        _v3.set(tr.x, baseY + 6.4 * tr.scale, tr.z);
        _mat4.compose(_v3, _quat, _scale);
        pineTopInst.setMatrixAt(pIdx, _mat4);
        pineTopInst.setColorAt(pIdx, _color);
        pIdx++;
      } else {
        treeSlotLookup.set(tr.id, { tree: tr, trunkIdx: i, subIdx: dIdx });
        _v3.set(tr.x, baseY + 4.1 * tr.scale, tr.z);
        _mat4.compose(_v3, _quat, _scale);
        leafInst.setMatrixAt(dIdx, _mat4);
        leafInst.setColorAt(dIdx, _color);

        _v3.set(tr.x + 0.85 * tr.scale, baseY + 5.2 * tr.scale, tr.z - 0.65 * tr.scale);
        _mat4.compose(_v3, _quat, _scale);
        leafSubInst.setMatrixAt(dIdx, _mat4);
        leafSubInst.setColorAt(dIdx, _color);
        dIdx++;
      }

      registerHitProxy({ type: 'hitbox', id: tr.id }, tr.x, baseY + 3.5, tr.z, 3.2, 6.5, 3.2);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceMatrix.needsUpdate = true;
    leafSubInst.instanceMatrix.needsUpdate = true;
    pineInst.instanceMatrix.needsUpdate = true;
    pineTopInst.instanceMatrix.needsUpdate = true;
    if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    if (leafSubInst.instanceColor) leafSubInst.instanceColor.needsUpdate = true;
    if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
    if (pineTopInst.instanceColor) pineTopInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    leafInst.computeBoundingSphere();
    leafSubInst.computeBoundingSphere();
    pineInst.computeBoundingSphere();
    pineTopInst.computeBoundingSphere();
    scene.add(trunkInst, leafInst, leafSubInst, pineInst, pineTopInst);

    // Instanced Parked Cars (Multi-part: body + dark cabin glass, ALL MOVABLE!)
    const carBodyGeo = new THREE.BoxGeometry(4.1, 0.8, 1.8);
    const carCabinGeo = new THREE.BoxGeometry(2.1, 0.62, 1.5);
    const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.3 });
    const carCabinMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.4 });

    const parkedBodyInst = new THREE.InstancedMesh(carBodyGeo, carBodyMat, PARKED_CARS.length);
    const parkedCabinInst = new THREE.InstancedMesh(carCabinGeo, carCabinMat, PARKED_CARS.length);
    parkedBodyInst.castShadow = !isSoftwareGl;

    const parkedCarSlotLookup = new Map<
      string,
      { car: (typeof PARKED_CARS)[number]; idx: number }
    >();

    for (let i = 0; i < PARKED_CARS.length; i++) {
      const pc = PARKED_CARS[i];
      const gyC = getTerrainHeightAt(pc.x, pc.z);
      const fwdX = Math.cos(pc.angle);
      const fwdZ = -Math.sin(pc.angle);
      const gyF = getTerrainHeightAt(pc.x + fwdX * 1.4, pc.z + fwdZ * 1.4);
      const gyR = getTerrainHeightAt(pc.x - fwdX * 1.4, pc.z - fwdZ * 1.4);
      const baseGroundY = Math.max(gyC, (gyF + gyR) * 0.5);
      const pitch = Math.atan2(gyF - gyR, 2.8);
      parkedCarSlotLookup.set(pc.id, { car: pc, idx: i });
      _euler.set(0, pc.angle, pitch, 'YXZ');
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);

      _v3.set(0, 0.44, 0).applyQuaternion(_quat).add(new THREE.Vector3(pc.x, baseGroundY, pc.z));
      _mat4.compose(_v3, _quat, _scale);
      parkedBodyInst.setMatrixAt(i, _mat4);
      _color.set(pc.color);
      parkedBodyInst.setColorAt(i, _color);

      _v3.set(0, 1.09, 0).applyQuaternion(_quat).add(new THREE.Vector3(pc.x, baseGroundY, pc.z));
      _mat4.compose(_v3, _quat, _scale);
      parkedCabinInst.setMatrixAt(i, _mat4);

      registerHitProxy({ type: 'hitbox', id: pc.id }, pc.x, baseGroundY + 0.8, pc.z, 4.2, 1.6, 2.0, pc.angle);
    }
    parkedBodyInst.instanceMatrix.needsUpdate = true;
    parkedCabinInst.instanceMatrix.needsUpdate = true;
    if (parkedBodyInst.instanceColor) parkedBodyInst.instanceColor.needsUpdate = true;
    parkedBodyInst.computeBoundingSphere();
    parkedCabinInst.computeBoundingSphere();
    scene.add(parkedBodyInst, parkedCabinInst);

    const movedInstancedSet = new Set<string>();
    const movedDynamicMeshes = new Map<string, THREE.Group>();

    const syncMovedWorldObjects = () => {
      const s = simRef.current;

      // Sync static non-instanced props (kiosk, vending machines, bus shelters, benches, boats)
      for (const [id, entry] of movableStaticMeshes.entries()) {
        const hb = s.hitboxes.find((h) => h.id === id);
        if (!hb) continue;
        const gy = hb.kind === 'boat' ? entry.yOffset : getTerrainHeightAt(hb.x, hb.z) + entry.yOffset;
        if (entry.mesh.position.x !== hb.x || entry.mesh.position.z !== hb.z) {
          entry.mesh.position.x = hb.x;
          entry.mesh.position.z = hb.z;
          if (hb.kind !== 'boat') entry.mesh.position.y = gy;
        }
        const proxy = hitboxProxyMap.get(id);
        if (proxy) {
          proxy.position.x = hb.x;
          proxy.position.z = hb.z;
          if (hb.kind !== 'boat') proxy.position.y = gy + Math.max(0.6, hb.height * 0.5);
        }
      }

      // Convert any moved instanced tree/car into standalone movable mesh & hide original instance
      for (const id of Object.keys(s.movedEntities)) {
        const hb = s.hitboxes.find((h) => h.id === id);
        if (!hb) continue;

        if (!movedInstancedSet.has(id)) {
          const treeSlot = treeSlotLookup.get(id);
          if (treeSlot) {
            movedInstancedSet.add(id);
            _scale.set(0, 0, 0);
            _quat.identity();
            _v3.set(0, -100, 0);
            _mat4.compose(_v3, _quat, _scale);
            trunkInst.setMatrixAt(treeSlot.trunkIdx, _mat4);
            trunkInst.instanceMatrix.needsUpdate = true;
            if (treeSlot.tree.isPine) {
              pineInst.setMatrixAt(treeSlot.subIdx, _mat4);
              pineTopInst.setMatrixAt(treeSlot.subIdx, _mat4);
              pineInst.instanceMatrix.needsUpdate = true;
              pineTopInst.instanceMatrix.needsUpdate = true;
            } else {
              leafInst.setMatrixAt(treeSlot.subIdx, _mat4);
              leafSubInst.setMatrixAt(treeSlot.subIdx, _mat4);
              leafInst.instanceMatrix.needsUpdate = true;
              leafSubInst.instanceMatrix.needsUpdate = true;
            }
            const soloTree = buildSingleTreeMesh(
              treeSlot.tree.scale,
              treeSlot.tree.tint,
              Boolean(treeSlot.tree.isPine),
            );
            scene.add(soloTree);
            movedDynamicMeshes.set(id, soloTree);
          }

          const carSlot = parkedCarSlotLookup.get(id);
          if (carSlot) {
            movedInstancedSet.add(id);
            _scale.set(0, 0, 0);
            _quat.identity();
            _v3.set(0, -100, 0);
            _mat4.compose(_v3, _quat, _scale);
            parkedBodyInst.setMatrixAt(carSlot.idx, _mat4);
            parkedCabinInst.setMatrixAt(carSlot.idx, _mat4);
            parkedBodyInst.instanceMatrix.needsUpdate = true;
            parkedCabinInst.instanceMatrix.needsUpdate = true;
            const soloCar = buildSingleParkedCarMesh(carSlot.car.color);
            soloCar.rotation.y = carSlot.car.angle;
            scene.add(soloCar);
            movedDynamicMeshes.set(id, soloCar);
          }
        }

        const dyn = movedDynamicMeshes.get(id);
        if (dyn) {
          const gyC = getTerrainHeightAt(hb.x, hb.z);
          if (hb.kind === 'car') {
            const fwdX = Math.cos(hb.angle);
            const fwdZ = -Math.sin(hb.angle);
            const gyF = getTerrainHeightAt(hb.x + fwdX * 1.4, hb.z + fwdZ * 1.4);
            const gyR = getTerrainHeightAt(hb.x - fwdX * 1.4, hb.z - fwdZ * 1.4);
            dyn.position.set(hb.x, Math.max(gyC, (gyF + gyR) * 0.5) + 0.04, hb.z);
            dyn.rotation.order = 'YXZ';
            dyn.rotation.y = hb.angle;
            dyn.rotation.z = Math.atan2(gyF - gyR, 2.8);
          } else {
            dyn.position.set(hb.x, gyC, hb.z);
          }
        }
        const proxy = hitboxProxyMap.get(id);
        if (proxy) {
          const gy = getTerrainHeightAt(hb.x, hb.z);
          proxy.position.set(hb.x, gy + Math.max(0.8, hb.height * 0.5), hb.z);
        }
      }
    };

    // =========================================================
    // 5. DYNAMIC VEHICLES (3 x 30-SEAT BUSES + 10 MOVING CARS) & 52 CITIZENS
    // =========================================================
    const sim = simRef.current;

    const busVisuals = new Map<
      string,
      { group: THREE.Group; seatRiders: THREE.Group[]; doorsMesh: THREE.Mesh; hitProxy: THREE.Mesh }
    >();
    for (const bus of sim.buses) {
      const { group, seatRiders, doorsMesh } = buildFullScaleBusModel(
        new THREE.Color(bus.color).getHex(),
        isSoftwareGl,
      );
      scene.add(group);
      const hitProxy = registerHitProxy(
        { type: 'bus', id: bus.id },
        bus.x,
        1.6,
        bus.z,
        bus.length,
        3.2,
        bus.width,
        -bus.angle,
      );
      busVisuals.set(bus.id, { group, seatRiders, doorsMesh, hitProxy });
    }

    // Moving Cars (inspectable, player-drivable & dynamic with Pimp My Car 3D visual mods!)
    interface MovingCarVisualEntry {
      group: THREE.Group;
      hitProxy: THREE.Mesh;
      bodyMat: THREE.MeshToonMaterial;
      underglowMesh: THREE.Mesh;
      underglowMat: THREE.MeshBasicMaterial;
      spoilerLip: THREE.Mesh;
      spoilerGt: THREE.Group;
      spoilerRally: THREE.Group;
      hoodScoop: THREE.Mesh;
      roofRack: THREE.Group;
      taxiSign: THREE.Mesh;
      rimMat: THREE.MeshToonMaterial;
      nitroFlames: THREE.Group;
    }
    const movingCarVisuals = new Map<string, MovingCarVisualEntry>();
    const carWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
    carWheelGeo.rotateX(Math.PI / 2);
    const carTireMat = new THREE.MeshToonMaterial({ color: 0x1e293b, gradientMap: toonGradientMap });
    const carRimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10);
    carRimGeo.rotateX(Math.PI / 2);

    const ensureMovingCarVisual = (mc: (typeof sim.cars)[number]) => {
      if (movingCarVisuals.has(mc.id)) return;
      const cg = new THREE.Group();
      const bodyMat = new THREE.MeshToonMaterial({
        color: mc.color,
        gradientMap: toonGradientMap,
      });
      const bMesh = new THREE.Mesh(carBodyGeo, bodyMat);
      bMesh.position.y = 0.52;
      bMesh.castShadow = !isSoftwareGl;
      cg.add(bMesh);
      const cMesh = new THREE.Mesh(carCabinGeo, carCabinMat);
      cMesh.position.y = 1.15;
      cg.add(cMesh);

      // 4 wheels + customizable rims
      const rimMat = new THREE.MeshToonMaterial({ color: 0x94a3b8, gradientMap: toonGradientMap });
      const wheelOffsets: [number, number][] = [
        [1.25, 0.88],
        [1.25, -0.88],
        [-1.25, 0.88],
        [-1.25, -0.88],
      ];
      for (const [wx, wz] of wheelOffsets) {
        const tire = new THREE.Mesh(carWheelGeo, carTireMat);
        tire.position.set(wx, 0.32, wz);
        cg.add(tire);
        const rim = new THREE.Mesh(carRimGeo, rimMat);
        rim.position.set(wx, 0.32, wz);
        cg.add(rim);
      }

      // Neon underglow plane beneath chassis
      const underglowMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      });
      const underglowMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.3), underglowMat);
      underglowMesh.rotation.x = -Math.PI / 2;
      underglowMesh.position.y = 0.08;
      underglowMesh.visible = false;
      cg.add(underglowMesh);

      // Pimp My Car spoilers (rear = -X since car faces +X)
      const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.5 });
      const spoilerLip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 1.65), darkTrimMat);
      spoilerLip.position.set(-1.82, 0.96, 0);
      spoilerLip.visible = false;
      cg.add(spoilerLip);

      const spoilerGt = new THREE.Group();
      const gtBlade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.88), darkTrimMat);
      gtBlade.position.set(-1.88, 1.38, 0);
      spoilerGt.add(gtBlade);
      for (const sz of [-0.55, 0.55]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.08), darkTrimMat);
        strut.position.set(-1.82, 1.12, sz);
        spoilerGt.add(strut);
      }
      spoilerGt.visible = false;
      cg.add(spoilerGt);

      const spoilerRally = new THREE.Group();
      const rallyTop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 1.72), bodyMat);
      rallyTop.position.set(-1.84, 1.28, 0);
      spoilerRally.add(rallyTop);
      for (const sz of [-0.82, 0.82]) {
        const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.08), bodyMat);
        endPlate.position.set(-1.84, 1.12, sz);
        spoilerRally.add(endPlate);
      }
      spoilerRally.visible = false;
      cg.add(spoilerRally);

      // Roof & hood mods
      const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 0.68), darkTrimMat);
      hoodScoop.position.set(1.1, 0.96, 0);
      hoodScoop.visible = false;
      cg.add(hoodScoop);

      const roofRack = new THREE.Group();
      const kayak = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.18, 2.1, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 }),
      );
      kayak.rotation.z = Math.PI / 2;
      kayak.position.set(-0.05, 1.62, 0);
      roofRack.add(kayak);
      roofRack.visible = false;
      cg.add(roofRack);

      const taxiSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.24, 0.72),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      );
      taxiSign.position.set(0, 1.58, 0);
      taxiSign.visible = false;
      cg.add(taxiSign);

      // Twin Nitrous exhaust flames
      const nitroFlames = new THREE.Group();
      const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
      const flameGeo = new THREE.ConeGeometry(0.16, 0.95, 8);
      flameGeo.rotateZ(Math.PI / 2);
      for (const fz of [-0.42, 0.42]) {
        const fl = new THREE.Mesh(flameGeo, flameMat);
        fl.position.set(-2.35, 0.38, fz);
        nitroFlames.add(fl);
      }
      nitroFlames.visible = false;
      cg.add(nitroFlames);

      applyCartoonToonStyle(cg);
      scene.add(cg);
      const hitProxy = registerHitProxy(
        { type: 'car', id: mc.id },
        mc.x,
        0.9,
        mc.z,
        mc.length,
        1.8,
        mc.width,
        -mc.angle,
      );
      movingCarVisuals.set(mc.id, {
        group: cg,
        hitProxy,
        bodyMat,
        underglowMesh,
        underglowMat,
        spoilerLip,
        spoilerGt,
        spoilerRally,
        hoodScoop,
        roofRack,
        taxiSign,
        rimMat,
        nitroFlames,
      });
    };
    for (const mc of sim.cars) {
      ensureMovingCarVisual(mc);
    }

    // 2 GTA Campus Security Patrol Cruisers (with alternating flashing red/blue lightbars!)
    const securityPatrolVisuals: {
      group: THREE.Group;
      redLight: THREE.MeshBasicMaterial;
      blueLight: THREE.MeshBasicMaterial;
    }[] = [];
    for (let i = 0; i < 2; i++) {
      const pg = new THREE.Group();
      const pBody = new THREE.Mesh(
        carBodyGeo,
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.3 }),
      );
      pBody.position.y = 0.52;
      pg.add(pBody);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(4.06, 0.24, 1.84),
        new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 }),
      );
      stripe.position.y = 0.52;
      pg.add(stripe);
      const pCab = new THREE.Mesh(carCabinGeo, carCabinMat);
      pCab.position.y = 1.15;
      pg.add(pCab);
      const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const blueMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
      const redBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.52), redMat);
      redBar.position.set(0, 1.54, 0.32);
      pg.add(redBar);
      const blueBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.52), blueMat);
      blueBar.position.set(0, 1.54, -0.32);
      pg.add(blueBar);
      pg.visible = false;
      scene.add(pg);
      securityPatrolVisuals.push({ group: pg, redLight: redMat, blueLight: blueMat });
    }

    // Glowing 3D Waypoint Beacon (for Euro Truck Freight Deliveries & Scenic Date Venues)
    const waypointGroup = new THREE.Group();
    const wpBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const wpBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 22, 16, 1, true), wpBeamMat);
    wpBeam.position.y = 11;
    waypointGroup.add(wpBeam);
    const wpRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const wpRing = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.35, 24), wpRingMat);
    wpRing.rotation.x = -Math.PI / 2;
    wpRing.position.y = 0.14;
    waypointGroup.add(wpRing);
    waypointGroup.visible = false;
    scene.add(waypointGroup);

    // 2 Campus Bicycles + Riders
    const bikeVisuals = new Map<
      string,
      { group: THREE.Group; frontWheel: THREE.Mesh; rearWheel: THREE.Mesh; hitProxy: THREE.Mesh }
    >();
    for (const bk of sim.bikes) {
      const { group, frontWheel, rearWheel } = buildBicycleModel(bk.color);
      scene.add(group);
      const hitProxy = registerHitProxy({ type: 'bike', id: bk.id }, bk.x, 1.0, bk.z, 2.0, 2.0, 1.2, -bk.angle);
      bikeVisuals.set(bk.id, { group, frontWheel, rearWheel, hitProxy });
    }

    // 36 Articulated Campus Citizens
    const npcVisuals = new Map<string, { rig: NpcRig; hitProxy: THREE.Mesh }>();
    for (const npc of sim.npcs) {
      const rig = buildNpcRig(
        npc.appearance,
        textures.shadowDisc,
        presentationForGender(npc.gender),
      );
      scene.add(rig.root);
      const hitProxy = registerHitProxy({ type: 'npc', id: npc.id }, npc.x, 1.0, npc.z, 1.2, 2.1, 1.2);
      npcVisuals.set(npc.id, { rig, hitProxy });
    }

    // Play Mode Human Players + Drop-Off Arrival Sedan Meshes (auto-rebuilds rig on outfit edit!)
    const playerVisuals = new Map<
      string,
      {
        rig: NpcRig;
        hitProxy: THREE.Mesh;
        arrivalCar: THREE.Group;
        appearanceKey: string;
        lastHeldKey: string;
      }
    >();
    const syncPlayerVisuals = () => {
      const players = simRef.current.players;
      const activeIds = new Set(players.map((p) => p.playerId));

      for (const [pid, pv] of playerVisuals.entries()) {
        if (!activeIds.has(pid)) {
          scene.remove(pv.rig.root);
          scene.remove(pv.arrivalCar);
          scene.remove(pv.hitProxy);
          const idx = interactables.indexOf(pv.hitProxy);
          if (idx !== -1) interactables.splice(idx, 1);
          playerVisuals.delete(pid);
        }
      }

      for (const p of players) {
        const nextAppKey = JSON.stringify(p.appearance);
        const existingPv = playerVisuals.get(p.playerId);
        if (!existingPv) {
          const rig = buildNpcRig(
            p.appearance,
            textures.shadowDisc,
            presentationForGender(p.gender),
          );
          rig.moodGroup.visible = false;
          applyCartoonToonStyle(rig.root);
          scene.add(rig.root);
          const arrivalCar = buildSingleParkedCarMesh('#0284c7');
          arrivalCar.visible = false;
          applyCartoonToonStyle(arrivalCar);
          scene.add(arrivalCar);
          const hitProxy = registerHitProxy({ type: 'player', id: p.playerId }, p.x, 1.0, p.z, 1.3, 2.2, 1.3);
          playerVisuals.set(p.playerId, {
            rig,
            hitProxy,
            arrivalCar,
            appearanceKey: nextAppKey,
            lastHeldKey: '',
          });
        } else if (existingPv.appearanceKey !== nextAppKey) {
          scene.remove(existingPv.rig.root);
          const newRig = buildNpcRig(
            p.appearance,
            textures.shadowDisc,
            presentationForGender(p.gender),
          );
          newRig.moodGroup.visible = false;
          newRig.root.position.copy(existingPv.rig.root.position);
          newRig.root.rotation.copy(existingPv.rig.root.rotation);
          applyCartoonToonStyle(newRig.root);
          scene.add(newRig.root);
          existingPv.rig = newRig;
          existingPv.appearanceKey = nextAppKey;
          existingPv.lastHeldKey = '';
        }
      }
    };

    // Sync World Entity Deletions (Creator Mode Delete button + commandeered parked cars)
    const syncedDeletedSet = new Set<string>();
    const removeProxyFromInteractables = (proxy: THREE.Mesh | undefined) => {
      if (!proxy) return;
      proxy.position.set(0, -300, 0);
      const idx = interactables.indexOf(proxy);
      if (idx !== -1) interactables.splice(idx, 1);
    };

    const syncDeletedWorldObjects = () => {
      const delIds = simRef.current.deletedEntityIds;
      for (const id of delIds) {
        if (syncedDeletedSet.has(id)) continue;
        syncedDeletedSet.add(id);

        const staticEntry = movableStaticMeshes.get(id);
        if (staticEntry) {
          staticEntry.mesh.visible = false;
          movableStaticMeshes.delete(id);
          removeProxyFromInteractables(hitboxProxyMap.get(id));
        }

        const treeSlot = treeSlotLookup.get(id);
        if (treeSlot) {
          _scale.set(0, 0, 0);
          _quat.identity();
          _v3.set(0, -200, 0);
          _mat4.compose(_v3, _quat, _scale);
          trunkInst.setMatrixAt(treeSlot.trunkIdx, _mat4);
          trunkInst.instanceMatrix.needsUpdate = true;
          if (treeSlot.tree.isPine) {
            pineInst.setMatrixAt(treeSlot.subIdx, _mat4);
            pineTopInst.setMatrixAt(treeSlot.subIdx, _mat4);
            pineInst.instanceMatrix.needsUpdate = true;
            pineTopInst.instanceMatrix.needsUpdate = true;
          } else {
            leafInst.setMatrixAt(treeSlot.subIdx, _mat4);
            leafSubInst.setMatrixAt(treeSlot.subIdx, _mat4);
            leafInst.instanceMatrix.needsUpdate = true;
            leafSubInst.instanceMatrix.needsUpdate = true;
          }
          const solo = movedDynamicMeshes.get(id);
          if (solo) {
            scene.remove(solo);
            movedDynamicMeshes.delete(id);
          }
          removeProxyFromInteractables(hitboxProxyMap.get(id));
        }

        const carSlot = parkedCarSlotLookup.get(id);
        if (carSlot) {
          _scale.set(0, 0, 0);
          _quat.identity();
          _v3.set(0, -200, 0);
          _mat4.compose(_v3, _quat, _scale);
          parkedBodyInst.setMatrixAt(carSlot.idx, _mat4);
          parkedCabinInst.setMatrixAt(carSlot.idx, _mat4);
          parkedBodyInst.instanceMatrix.needsUpdate = true;
          parkedCabinInst.instanceMatrix.needsUpdate = true;
          const solo = movedDynamicMeshes.get(id);
          if (solo) {
            scene.remove(solo);
            movedDynamicMeshes.delete(id);
          }
          removeProxyFromInteractables(hitboxProxyMap.get(id));
        }

        const nv = npcVisuals.get(id);
        if (nv) {
          scene.remove(nv.rig.root);
          removeProxyFromInteractables(nv.hitProxy);
          npcVisuals.delete(id);
        }

        const bv = busVisuals.get(id);
        if (bv) {
          scene.remove(bv.group);
          removeProxyFromInteractables(bv.hitProxy);
          busVisuals.delete(id);
        }

        const cv = movingCarVisuals.get(id);
        if (cv) {
          scene.remove(cv.group);
          removeProxyFromInteractables(cv.hitProxy);
          movingCarVisuals.delete(id);
        }

        const bkv = bikeVisuals.get(id);
        if (bkv) {
          scene.remove(bkv.group);
          removeProxyFromInteractables(bkv.hitProxy);
          bikeVisuals.delete(id);
        }
      }
    };

    // =========================================================
    // 5B. USER-PLACED BUILD ITEMS & LIVE GHOST PREVIEW
    // =========================================================
    const builtGroup = new THREE.Group();
    scene.add(builtGroup);
    const builtMeshes = new Map<string, { mesh: THREE.Group; hitProxy: THREE.Mesh }>();

    const syncBuiltMeshes = () => {
      const items = simRef.current.builtItems;
      const activeIds = new Set(items.map((it) => it.id));

      for (const [id, entry] of builtMeshes.entries()) {
        if (!activeIds.has(id)) {
          builtGroup.remove(entry.mesh);
          scene.remove(entry.hitProxy);
          const idx = interactables.indexOf(entry.hitProxy);
          if (idx !== -1) interactables.splice(idx, 1);
          entry.hitProxy.geometry.dispose();
          (entry.hitProxy.material as THREE.Material).dispose();
          builtMeshes.delete(id);
        }
      }

      for (const item of items) {
        const y = getTerrainHeightAt(item.x, item.z);
        const existing = builtMeshes.get(item.id);
        if (existing) {
          existing.mesh.position.set(item.x, y, item.z);
          existing.mesh.rotation.y = item.rotation;
          const spec = BUILD_CATALOG_MAP[item.itemType] || BUILD_CATALOG_MAP.bench;
          existing.hitProxy.position.set(item.x, y + spec.height * 0.5, item.z);
          existing.hitProxy.rotation.y = item.rotation;
          continue;
        }
        const propMesh = buildPlacedPropMesh(item.itemType, textures);
        propMesh.position.set(item.x, y, item.z);
        propMesh.rotation.y = item.rotation;
        applyCartoonToonStyle(propMesh);
        builtGroup.add(propMesh);

        const spec = BUILD_CATALOG_MAP[item.itemType] || BUILD_CATALOG_MAP.bench;
        const hitProxy = registerHitProxy(
          { type: 'hitbox', id: item.id },
          item.x,
          y + spec.height * 0.5,
          item.z,
          Math.max(2.0, spec.halfW * 2),
          Math.max(1.8, spec.height),
          Math.max(2.0, spec.halfD * 2),
          item.rotation,
        );
        builtMeshes.set(item.id, { mesh: propMesh, hitProxy });
      }
    };

    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;
    scene.add(ghostGroup);

    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.58,
      roughness: 0.4,
      depthWrite: false,
    });
    const ghostRingMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    let currentGhostType: BuiltItemType | null = null;
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const groundHitVec = new THREE.Vector3();
    const groundRaycaster = new THREE.Raycaster();

    const rebuildGhostMesh = (tool: BuiltItemType | null) => {
      while (ghostGroup.children.length > 0) {
        ghostGroup.remove(ghostGroup.children[0]);
      }
      currentGhostType = tool;
      if (!tool) {
        ghostGroup.visible = false;
        return;
      }
      const preview = buildPlacedPropMesh(tool, textures);
      preview.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).material = ghostMat;
          (obj as THREE.Mesh).castShadow = false;
        }
      });
      ghostGroup.add(preview);

      const spec = BUILD_CATALOG_MAP[tool] || BUILD_CATALOG_MAP.bench;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(spec.radius, spec.radius + 0.4, 28),
        ghostRingMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      ghostGroup.add(ring);
    };

    const updateGhostAtPointer = (clientX: number, clientY: number): { x: number; z: number; valid: boolean } | null => {
      const tool = buildToolRef.current;
      if (!tool) {
        ghostGroup.visible = false;
        return null;
      }
      if (tool !== currentGhostType) {
        rebuildGhostMesh(tool);
      }

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      groundRaycaster.setFromCamera(pointerNdc, camera);
      const hit = groundRaycaster.ray.intersectPlane(groundPlane, groundHitVec);
      if (!hit) {
        ghostGroup.visible = false;
        return null;
      }

      const gx = Math.round(hit.x * 2) / 2;
      const gz = Math.round(hit.z * 2) / 2;
      const valid = isValidBuildSpot(gx, gz, tool, simRef.current.hitboxes);

      ghostGroup.visible = true;
      ghostGroup.position.set(gx, getTerrainHeightAt(gx, gz), gz);
      ghostGroup.rotation.y = buildRotationRef.current;
      const tint = valid ? 0x22c55e : 0xef4444;
      ghostMat.color.setHex(tint);
      ghostRingMat.color.setHex(tint);
      return { x: gx, z: gz, valid };
    };

    // =========================================================
    // 5C. MINIMAL SELECTION HIGHLIGHT (SINGLE GROUND RING)
    // =========================================================
    const selectionHighlightGroup = new THREE.Group();
    selectionHighlightGroup.visible = false;
    scene.add(selectionHighlightGroup);

    const selAuraMat = new THREE.MeshBasicMaterial({
      color: 0xffbd38,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    const selBoxAura = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), selAuraMat);
    const selWireMesh = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.42 }),
    );
    const selCylAura = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 28),
      selAuraMat,
    );
    const selRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.15, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    selRingMesh.rotation.x = -Math.PI / 2;

    // The translucent box/cylinder overlay looked muddy and added per-frame
    // transparent draws. Keep selection feedback to one lightweight ground ring.
    selectionHighlightGroup.add(selRingMesh);

    // Subtle expanding ground ring during Hold-to-Move press
    const holdChargeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.05, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
      }),
    );
    holdChargeRing.rotation.x = -Math.PI / 2;
    holdChargeRing.visible = false;
    scene.add(holdChargeRing);

    // =========================================================
    // 6. CLICK, BUILD, HOLD-TO-MOVE & PLAY MODE LEFT/RIGHT CLICK CONTROLS
    // =========================================================
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let draggingRef: SelectedEntityRef = null;
    let dragOffsetX = 0;
    let dragOffsetZ = 0;
    let dragHasMoved = false;
    let touchLongPressFired = false;

    let pendingHold: {
      ref: SelectedEntityRef;
      startX: number;
      startY: number;
      startedAt: number;
      durationMs: number;
      timerId: number;
    } | null = null;
    let playTouchLongPressTimer: number | null = null;

    let tpvTheta = -Math.PI * 0.25;
    let tpvPhi = 0.92;
    let tpvDist = 34;

    const syncTpvSphericalFromCamera = () => {
      const offX = camera.position.x - controls.target.x;
      const offY = camera.position.y - controls.target.y;
      const offZ = camera.position.z - controls.target.z;
      const r = Math.max(7, Math.min(120, Math.hypot(offX, offY, offZ)));
      tpvDist = r;
      tpvPhi = Math.max(0.22, Math.min(Math.PI * 0.455, Math.acos(Math.max(-1, Math.min(1, offY / r)))));
      tpvTheta = Math.atan2(offX, offZ);
    };

    const clearPendingHold = () => {
      if (pendingHold) {
        window.clearTimeout(pendingHold.timerId);
        pendingHold = null;
      }
      if (playTouchLongPressTimer !== null) {
        window.clearTimeout(playTouchLongPressTimer);
        playTouchLongPressTimer = null;
      }
      holdChargeRing.visible = false;
    };

    const projectPointerToGround = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      groundRaycaster.setFromCamera(pointerNdc, camera);
      return groundRaycaster.ray.intersectPlane(groundPlane, groundHitVec);
    };

    const findPlayEntityHitAt = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactables, false);
      for (const h of hits) {
        const ref = h.object.userData.selectRef as SelectedEntityRef;
        if (!ref || deletedEntityCheck(simRef.current, ref.id)) continue;
        if (ref.type === 'player' && ref.id === localPlayerIdRef.current) continue;
        if (activeInteriorId && ref.type === 'hitbox' && ref.id === activeInteriorId) continue;
        if (ref.type === 'hitbox') {
          const hb = simRef.current.hitboxes.find((item) => item.id === ref.id);
          if (hb && (hb.kind === 'tree' || hb.kind === 'terrace' || hb.kind === 'plaza')) {
            continue;
          }
        }
        return { ref, point: h.point };
      }
      return null;
    };

    const getEntityCurrentXZ = (ref: SelectedEntityRef): [number, number] | null => {
      if (!ref) return null;
      const s = simRef.current;
      if (ref.type === 'npc') {
        const n = s.npcs.find((x) => x.id === ref.id);
        return n ? [n.x, n.z] : null;
      }
      if (ref.type === 'bus') {
        const b = s.buses.find((x) => x.id === ref.id);
        return b ? [b.x, b.z] : null;
      }
      if (ref.type === 'car') {
        const c = s.cars.find((x) => x.id === ref.id);
        return c ? [c.x, c.z] : null;
      }
      if (ref.type === 'bike') {
        const bk = s.bikes.find((x) => x.id === ref.id);
        return bk ? [bk.x, bk.z] : null;
      }
      if (ref.type === 'player') {
        const p = s.players.find((x) => x.playerId === ref.id);
        return p ? [p.x, p.z] : null;
      }
      const hb = s.hitboxes.find((x) => x.id === ref.id);
      return hb ? [hb.x, hb.z] : null;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pendingHold) {
        if (Math.hypot(e.clientX - pendingHold.startX, e.clientY - pendingHold.startY) > 6) {
          clearPendingHold();
        }
      }
      if (playTouchLongPressTimer !== null) {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) {
          window.clearTimeout(playTouchLongPressTimer);
          playTouchLongPressTimer = null;
        }
      }

      if (draggingRef) {
        const hit = projectPointerToGround(e.clientX, e.clientY);
        if (hit) {
          dragHasMoved = true;
          const nx = hit.x + dragOffsetX;
          const nz = hit.z + dragOffsetZ;
          moveWorldEntity(simRef.current, draggingRef, nx, nz, isAdminRef.current);
          syncMovedWorldObjects();
          syncBuiltMeshes();
        }
        return;
      }

      if (buildToolRef.current) {
        updateGhostAtPointer(e.clientX, e.clientY);
      } else if (ghostGroup.visible) {
        ghostGroup.visible = false;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      draggingRef = null;
      dragHasMoved = false;
      touchLongPressFired = false;
      clearPendingHold();

      // Mobile touch long-press in Play Mode triggers Right-Click animated Action Menu!
      if (
        playModeActiveRef.current &&
        isPlayingRef.current &&
        !modalOpenRef.current &&
        e.pointerType === 'touch' &&
        onPlayWorldClickRef.current
      ) {
        const startX = e.clientX;
        const startY = e.clientY;
        const entityHit = findPlayEntityHitAt(startX, startY);
        if (entityHit) {
          playTouchLongPressTimer = window.setTimeout(() => {
            playTouchLongPressTimer = null;
            touchLongPressFired = true;
            onPlayWorldClickRef.current?.({
              kind: 'entity',
              button: 'right',
              ref: entityHit.ref,
              worldX: entityHit.point.x,
              worldZ: entityHit.point.z,
              screenX: startX,
              screenY: startY,
              doubleClick: false,
            });
          }, 420);
        }
        return;
      }

      if (
        e.button !== 0 ||
        buildToolRef.current ||
        demolishModeRef.current ||
        playModeActiveRef.current ||
        !isPlayingRef.current
      ) {
        return;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactables, false);
      if (hits.length === 0) return;

      const hitRef = hits[0].object.userData.selectRef as SelectedEntityRef;
      if (!hitRef || !isEntityMovable(hitRef, simRef.current.hitboxes, isAdminRef.current)) return;
      if (deletedEntityCheck(simRef.current, hitRef.id)) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const holdMs = moveModeRef.current ? 120 : 400;

      const curPos = getEntityCurrentXZ(hitRef);
      if (curPos) {
        holdChargeRing.position.set(curPos[0], getTerrainHeightAt(curPos[0], curPos[1]) + 0.14, curPos[1]);
        holdChargeRing.scale.setScalar(0.5);
        holdChargeRing.visible = true;
      }

      const timerId = window.setTimeout(() => {
        if (!pendingHold) return;
        const groundHit = projectPointerToGround(startX, startY);
        const pos = getEntityCurrentXZ(hitRef);
        clearPendingHold();
        if (!groundHit || !pos) return;
        draggingRef = hitRef;
        dragOffsetX = pos[0] - groundHit.x;
        dragOffsetZ = pos[1] - groundHit.z;
        controls.enabled = false;
        onSelectRef.current(hitRef);
      }, holdMs);

      pendingHold = {
        ref: hitRef,
        startX,
        startY,
        startedAt: performance.now(),
        durationMs: holdMs,
        timerId,
      };
    };

    const onPointerUp = (e: PointerEvent) => {
      clearPendingHold();
      if (touchLongPressFired) {
        touchLongPressFired = false;
        return;
      }

      // Right-click is handled by the contextmenu listener below; pointerup
      // only needs to finish left-click selection/dragging.
      const btn = e.button;
      if (btn !== 0) return;

      if (draggingRef) {
        const finishedRef = draggingRef;
        draggingRef = null;
        controls.enabled = true;
        if (dragHasMoved) {
          const hit = projectPointerToGround(e.clientX, e.clientY);
          const pos = hit
            ? [hit.x + dragOffsetX, hit.z + dragOffsetZ]
            : getEntityCurrentXZ(finishedRef);
          if (pos) {
            onMoveEntityRef.current(finishedRef, pos[0], pos[1]);
            syncMovedWorldObjects();
            syncBuiltMeshes();
          }
        }
        return;
      }

      const distMoved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (distMoved > 6) return; // ignore camera drags

      if (!isPlayingRef.current) return;

      // Play Mode: Left-Click = Inspect entity stats / Walk to ground.
      if (playModeActiveRef.current && onPlayWorldClickRef.current) {
        const entityHit = findPlayEntityHitAt(e.clientX, e.clientY);
        if (entityHit) {
          // A phone tap on a person/object is the interaction gesture. Desktop
          // keeps left-click inspect / right-click action wheel; touch opens the
          // compact action sheet with the entity info at the top.
          const touchLike =
            e.pointerType === 'touch' ||
            (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
          onPlayWorldClickRef.current({
            kind: 'entity',
            button: touchLike ? 'right' : 'left',
            ref: entityHit.ref,
            worldX: entityHit.point.x,
            worldZ: entityHit.point.z,
            screenX: e.clientX,
            screenY: e.clientY,
            doubleClick: e.detail >= 2,
          });
          return;
        }
        const groundPt = projectPointerToGround(e.clientX, e.clientY);
        if (groundPt) {
          onPlayWorldClickRef.current({
            kind: 'ground',
            button: 'left',
            worldX: groundPt.x,
            worldZ: groundPt.z,
            screenX: e.clientX,
            screenY: e.clientY,
            doubleClick: e.detail >= 2,
          });
        }
        return;
      }

      // Free Mode only responds to left clicks
      if (btn !== 0) return;

      // 1. Build Placement Mode
      if (buildToolRef.current && !playModeActiveRef.current) {
        const spot = updateGhostAtPointer(e.clientX, e.clientY);
        if (spot && spot.valid) {
          onPlaceBuildItemRef.current(
            buildToolRef.current,
            spot.x,
            spot.z,
            buildRotationRef.current,
          );
          syncBuiltMeshes();
        }
        return;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactables, false);

      // 2. Demolish Placed Item Mode
      if (demolishModeRef.current && !playModeActiveRef.current) {
        for (const h of hits) {
          const ref = h.object.userData.selectRef as SelectedEntityRef;
          if (ref?.type === 'hitbox' && ref.id.startsWith('build_')) {
            onRemoveBuildItemRef.current(ref.id);
            syncBuiltMeshes();
            return;
          }
        }
        return;
      }

      for (const h of hits) {
        const ref = h.object.userData.selectRef as SelectedEntityRef;
        if (!ref || deletedEntityCheck(simRef.current, ref.id)) continue;
        if (activeInteriorId && ref.type === 'hitbox' && ref.id === activeInteriorId) {
          continue;
        }
        onSelectRef.current(ref);
        return;
      }
      onSelectRef.current(null);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (!playModeActiveRef.current) return;
      e.preventDefault();
      if (!isPlayingRef.current || !onPlayWorldClickRef.current) return;

      const entityHit = findPlayEntityHitAt(e.clientX, e.clientY);
      if (entityHit) {
        onPlayWorldClickRef.current({
          kind: 'entity',
          button: 'right',
          ref: entityHit.ref,
          worldX: entityHit.point.x,
          worldZ: entityHit.point.z,
          screenX: e.clientX,
          screenY: e.clientY,
          doubleClick: false,
        });
        return;
      }
      const groundPt = projectPointerToGround(e.clientX, e.clientY);
      if (groundPt) {
        onPlayWorldClickRef.current({
          kind: 'ground',
          button: 'right',
          worldX: groundPt.x,
          worldZ: groundPt.z,
          screenX: e.clientX,
          screenY: e.clientY,
          doubleClick: false,
        });
      }
    };

    const onPointerCancel = () => {
      clearPendingHold();
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointercancel', onPointerCancel);

    // ResizeObserver for container-accurate responsiveness
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        controls.update();
        renderer.render(scene, camera);
      }
    });
    ro.observe(container);

    // WebGL Context Loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // Apply Club Penguin cel-shading + dark cartoon ink outlines to the entire campus diorama!
    applyCartoonToonStyle(scene);

    // Window materials are tagged by the architecture builders. Collect the
    // final (possibly toon-converted) materials once, then animate their
    // emissive intensity with the real sky.
    const windowGlowMaterials: (THREE.MeshStandardMaterial | THREE.MeshToonMaterial)[] = [];
    const seenWindowMats = new Set<THREE.Material>();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat || seenWindowMats.has(mat)) continue;
        if (mat.userData?.windowGlow) {
          seenWindowMats.add(mat);
          windowGlowMaterials.push(mat as THREE.MeshStandardMaterial | THREE.MeshToonMaterial);
        }
      }
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // =========================================================
    // 7. ANIMATION & SIMULATION LOOP (SOFTWARE-WEBGL SAFE!)
    // =========================================================
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let hudSyncAccum = 0;
    let playerNetAccum = 0;
    let worldSyncCheckAccum = 0.2;
    let flyoverAngle = 0;
    let appliedWeather: WeatherType | null = null;
    let skyState: SkyState | null = null;
    let appliedSkyKey = '';
    let lastSkyUpdateMs = 0;
    let lastStarUpdateMs = 0;
    let shadowFrameCounter = 0;
    let lastDeletedSig = -1;
    let lastBuiltCount = -1;
    let lastBuiltSig = '';
    let lastMovedSig = '';
    let lastPlayersCount = -1;
    let lastPlayerSyncSig = '';
    let lastCarsCount = -1;
    let lastBubbleCandidateAt = 0;
    const _panFwd = new THREE.Vector3();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    // Sticky slot assignments + cached DOM child references (zero per-frame querySelector overhead)
    interface CachedBubbleDom {
      anim: HTMLElement | null;
      box: HTMLElement | null;
      speechTail: HTMLElement | null;
      thoughtTail: HTMLElement | null;
      thoughtDots: HTMLElement[];
      noEl: HTMLElement | null;
      enEl: HTMLElement | null;
      lastNo: string;
      lastEn: string;
      lastKind: string;
      lastReady: boolean;
      lastBg: string;
    }
    const bubbleSlotCache = new WeakMap<HTMLButtonElement, CachedBubbleDom>();
    const getBubbleCache = (el: HTMLButtonElement): CachedBubbleDom => {
      let c = bubbleSlotCache.get(el);
      if (!c) {
        const thoughtTail = el.querySelector('[data-tail="thought"]') as HTMLElement | null;
        c = {
          anim: el.querySelector('[data-b-anim]') as HTMLElement | null,
          box: el.querySelector('[data-b-box]') as HTMLElement | null,
          speechTail: el.querySelector('[data-tail="speech"]') as HTMLElement | null,
          thoughtTail,
          thoughtDots: thoughtTail ? Array.from(thoughtTail.querySelectorAll('span')) : [],
          noEl: el.querySelector('[data-b-no]') as HTMLElement | null,
          enEl: el.querySelector('[data-b-en]') as HTMLElement | null,
          lastNo: '',
          lastEn: '',
          lastKind: '',
          lastReady: false,
          lastBg: '',
        };
        bubbleSlotCache.set(el, c);
      }
      return c;
    };

    interface CachedPlayerDom {
      badge: HTMLElement | null;
      chatBox: HTMLElement | null;
      lastBadgeText: string;
      lastControlled: boolean | null;
      lastChat: string | null;
    }
    const playerDomCache = new WeakMap<HTMLButtonElement, CachedPlayerDom>();
    const getPlayerCache = (el: HTMLButtonElement): CachedPlayerDom => {
      let c = playerDomCache.get(el);
      if (!c) {
        c = {
          badge: el.querySelector('[data-p-badge]') as HTMLElement | null,
          chatBox: el.querySelector('[data-p-chat]') as HTMLElement | null,
          lastBadgeText: '',
          lastControlled: null,
          lastChat: null,
        };
        playerDomCache.set(el, c);
      }
      return c;
    };

    const bubbleSlotNpcIds: (string | null)[] = Array(MAX_THOUGHT_SPEECH_BUBBLES).fill(null);
    const bubbleAppearAtMs: number[] = Array(MAX_THOUGHT_SPEECH_BUBBLES).fill(0);
    const bubbleMinHoldUntilMs: number[] = Array(MAX_THOUGHT_SPEECH_BUBBLES).fill(0);
    let wasZoomedIn = false;
    let zoomInStartMs = 0;

    const popSlotOut = (el: HTMLButtonElement | null) => {
      if (!el) return;
      el.style.pointerEvents = 'none';
      const c = getBubbleCache(el);
      if (c.anim && (c.lastReady || c.anim.style.opacity !== '0')) {
        c.lastReady = false;
        c.anim.style.opacity = '0';
        c.anim.style.transform = 'translateY(12px) scale(0.55)';
      }
    };

    const syncBubbleOverlays = (camDist: number, w: number, h: number) => {
      const s = simRef.current;
      const sel = selectedRefMut.current;
      const theme = themeTokensRef.current;
      const nowMs = performance.now();
      const zoomedIn = isPlayingRef.current && camDist < 108;

      if (!zoomedIn) {
        wasZoomedIn = false;
        for (let slot = 0; slot < MAX_THOUGHT_SPEECH_BUBBLES; slot++) {
          bubbleSlotNpcIds[slot] = null;
          bubbleAppearAtMs[slot] = 0;
          bubbleMinHoldUntilMs[slot] = 0;
          popSlotOut(bubbleDomRefs.current[slot]);
        }
        return;
      }

      if (!wasZoomedIn) {
        wasZoomedIn = true;
        zoomInStartMs = nowMs;
      }

      const runSelectionPass = nowMs - lastBubbleCandidateAt >= 95;
      if (runSelectionPass) {
        lastBubbleCandidateAt = nowMs;

        // Score nearby visible NPCs (respecting cutaway building & floor visibility)
        const candidates: { npc: (typeof s.npcs)[number]; priority: number }[] = [];
        for (let i = 0; i < s.npcs.length; i++) {
          const npc = s.npcs[i];
          const npcFloor = npc.insideFloor ?? 0;
          if (
            npc.state === 'riding_bus' ||
            (npc.state === 'inside_building' &&
              (npc.insideBuildingId !== activeInteriorId ||
                !isIndoorFloorVisible(activeViewedFloor, npcFloor))) ||
            npc.state === 'driving_car'
          ) {
            continue;
          }
          const isSel = sel?.type === 'npc' && sel.id === npc.id;
          const isSpeaking = Boolean(npc.speechNo && npc.speechTimer > 0);
          const dTarget = Math.hypot(npc.x - controls.target.x, npc.z - controls.target.z);
          if (!isSel && dTarget > 54) continue;

          const priority = (isSel ? 1000 : 0) + (isSpeaking ? 350 : 0) - dTarget;
          candidates.push({ npc, priority });
        }
        candidates.sort((a, b) => b.priority - a.priority);

        const placedBoxes: { cx: number; cy: number; hw: number; hh: number }[] = [];
        const overlapsAny = (cx: number, cy: number, hw: number, hh: number) =>
          placedBoxes.some(
            (b) => Math.abs(cx - b.cx) < hw + b.hw && Math.abs(cy - b.cy) < hh + b.hh,
          );

        const projectNpcBubble = (npc: (typeof s.npcs)[number]) => {
          const indoorEntry =
            npc.state === 'inside_building' && npc.insideBuildingId
              ? buildingInteriorMap.get(npc.insideBuildingId)
              : undefined;
          const baseGroundY = indoorEntry
            ? indoorEntry.baseY + 0.35 + getIndoorFloorOffsetY(activeViewedFloor, npc.insideFloor ?? 0)
            : getTerrainHeightAt(npc.x, npc.z);
          _v3.set(npc.x, baseGroundY + 2.85 * npc.appearance.heightScale, npc.z);
          _v3.project(camera);
          if (_v3.z < -1 || _v3.z > 1 || Math.abs(_v3.x) > 0.94 || Math.abs(_v3.y) > 0.94) {
            return null;
          }
          const sx = ((_v3.x + 1) * 0.5) * w;
          const sy = ((-_v3.y + 1) * 0.5) * h;
          if (sy < 95 || sy > h - 85 || sx < 90 || sx > w - 90) return null;
          return { sx, sy };
        };

        const assignedIds: (string | null)[] = Array(MAX_THOUGHT_SPEECH_BUBBLES).fill(null);
        const usedBubbleNpcs = new Set<string>();

        for (let slot = 0; slot < MAX_THOUGHT_SPEECH_BUBBLES; slot++) {
          const prevId = bubbleSlotNpcIds[slot];
          if (!prevId) continue;
          const npc = s.npcs.find((n) => n.id === prevId);
          if (
            !npc ||
            npc.state === 'riding_bus' ||
            (npc.state === 'inside_building' &&
              (npc.insideBuildingId !== activeInteriorId ||
                !isIndoorFloorVisible(activeViewedFloor, npc.insideFloor ?? 0))) ||
            npc.state === 'driving_car'
          ) {
            continue;
          }
          const projected = projectNpcBubble(npc);
          if (!projected) continue;
          const withinHold = nowMs < bubbleMinHoldUntilMs[slot];
          const stillCandidate = candidates.some((c) => c.npc.id === prevId);
          if (withinHold || stillCandidate) {
            placedBoxes.push({ cx: projected.sx, cy: projected.sy - 36, hw: 94, hh: 34 });
            assignedIds[slot] = prevId;
            usedBubbleNpcs.add(prevId);
          }
        }

        for (let i = 0; i < candidates.length; i++) {
          const { npc } = candidates[i];
          if (usedBubbleNpcs.has(npc.id)) continue;
          const freeIdx = assignedIds.findIndex((x) => x === null);
          if (freeIdx === -1) break;
          const projected = projectNpcBubble(npc);
          if (!projected) continue;
          const hw = 96;
          const hh = 34;
          const cy = projected.sy - hh;
          if (overlapsAny(projected.sx, cy, hw, hh)) continue;
          placedBoxes.push({ cx: projected.sx, cy, hw, hh });
          assignedIds[freeIdx] = npc.id;
          usedBubbleNpcs.add(npc.id);
        }

        for (let slot = 0; slot < MAX_THOUGHT_SPEECH_BUBBLES; slot++) {
          const nextId = assignedIds[slot];
          if (!nextId) {
            bubbleSlotNpcIds[slot] = null;
            bubbleAppearAtMs[slot] = 0;
            bubbleMinHoldUntilMs[slot] = 0;
          } else if (bubbleSlotNpcIds[slot] !== nextId) {
            bubbleSlotNpcIds[slot] = nextId;
            bubbleAppearAtMs[slot] = Math.max(nowMs, zoomInStartMs + slot * 140);
            bubbleMinHoldUntilMs[slot] = bubbleAppearAtMs[slot] + 4500;
          }
        }
      }

      for (let slot = 0; slot < MAX_THOUGHT_SPEECH_BUBBLES; slot++) {
        const el = bubbleDomRefs.current[slot];
        const npcId = bubbleSlotNpcIds[slot];
        const npc = npcId ? s.npcs.find((n) => n.id === npcId) : undefined;
        if (!npc || !el) {
          popSlotOut(el);
          continue;
        }
        const bubbleIndoor =
          npc.state === 'inside_building' && npc.insideBuildingId
            ? buildingInteriorMap.get(npc.insideBuildingId)
            : undefined;
        const bubbleGroundY = bubbleIndoor
          ? bubbleIndoor.baseY + 0.35 + getIndoorFloorOffsetY(activeViewedFloor, npc.insideFloor ?? 0)
          : getTerrainHeightAt(npc.x, npc.z);
        _v3.set(npc.x, bubbleGroundY + 2.85 * npc.appearance.heightScale, npc.z);
        _v3.project(camera);
        if (_v3.z < -1 || _v3.z > 1 || Math.abs(_v3.x) > 0.94 || Math.abs(_v3.y) > 0.94) {
          popSlotOut(el);
          continue;
        }
        const sx = ((_v3.x + 1) * 0.5) * w;
        const sy = ((-_v3.y + 1) * 0.5) * h;
        const isSpeech = Boolean(npc.speechNo && npc.speechTimer > 0);
        const readyToPop = nowMs >= bubbleAppearAtMs[slot];

        const mainNo = isSpeech ? npc.speechNo! : npc.thoughtNo;
        const subEn = isSpeech ? npc.speechEn! : npc.thoughtEn;

        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        el.dataset.npcId = npc.id;
        const kind = isSpeech ? 'speech' : 'thought';
        const c = getBubbleCache(el);

        if (c.lastReady !== readyToPop) {
          c.lastReady = readyToPop;
          el.style.pointerEvents = readyToPop ? 'auto' : 'none';
          if (c.anim) {
            c.anim.style.opacity = readyToPop ? '1' : '0';
            c.anim.style.transform = readyToPop ? 'translateY(0px) scale(1)' : 'translateY(12px) scale(0.55)';
          }
        }

        const bubbleBg = isSpeech ? theme.bubbleSpeechBg : theme.bubbleThoughtBg;
        if (c.lastKind !== kind || c.lastBg !== bubbleBg) {
          c.lastKind = kind;
          c.lastBg = bubbleBg;
          el.dataset.kind = kind;
          if (c.box) {
            c.box.style.backgroundColor = bubbleBg;
            c.box.style.borderColor = theme.bubbleBorder;
            c.box.style.boxShadow = theme.bubbleShadow;
            c.box.style.borderRadius = isSpeech ? '14px' : '22px';
          }
          if (c.speechTail) {
            c.speechTail.style.display = isSpeech ? 'block' : 'none';
            c.speechTail.style.backgroundColor = bubbleBg;
            c.speechTail.style.borderColor = theme.bubbleBorder;
          }
          if (c.thoughtTail) {
            c.thoughtTail.style.display = isSpeech ? 'none' : 'flex';
            for (const dot of c.thoughtDots) {
              dot.style.backgroundColor = bubbleBg;
              dot.style.borderColor = theme.bubbleBorder;
            }
          }
        }

        if (c.lastNo !== mainNo) {
          c.lastNo = mainNo;
          el.setAttribute('aria-label', isSpeech ? `Speech: ${mainNo}` : `Thought: ${mainNo}`);
          if (c.noEl) {
            c.noEl.textContent = mainNo;
            c.noEl.style.color = theme.bubbleInk;
          }
        }
        if (c.lastEn !== subEn) {
          c.lastEn = subEn;
          if (c.enEl) {
            c.enEl.textContent = subEn;
            c.enEl.style.color = theme.bubbleSubInk;
          }
        }
      }
    };

    let wasPlayMode = false;
    let prevPlayFollowTarget: { x: number; y: number; z: number } | null = null;
    let activeInteriorId: string | null = null;
    let lastActiveInteriorId: string | null = null;
    let activeViewedFloor = 0;
    let lastViewedFloor = 0;
    let interiorZoomDistTarget: number | null = null;

    const syncPlayerOverlays = (camDist: number, w: number, h: number) => {
      const s = simRef.current;
      const pidLocal = localPlayerIdRef.current;

      let slotIdx = 0;
      if (isPlayingRef.current) {
        for (let pi = 0; pi < s.players.length && slotIdx < MAX_PLAYER_OVERLAYS; pi++) {
          const p = s.players[pi];
          if (p.activity === 'inside_building') {
            if (p.activityTargetId === 'bldg_setup_cabin' && p.playerId !== pidLocal) {
              continue;
            }
            if (
              p.activityTargetId !== activeInteriorId ||
              !isIndoorFloorVisible(activeViewedFloor, p.insideFloor ?? 0)
            ) {
              continue;
            }
          }
          if (!p.isHumanControlled && camDist > 115) continue;

          const el = playerDomRefs.current[slotIdx++];
          if (!el) continue;

          const pIndoor =
            p.activity === 'inside_building' && p.activityTargetId
              ? buildingInteriorMap.get(p.activityTargetId)
              : undefined;
          const pFloorBaseY = pIndoor
            ? pIndoor.baseY + 0.35 + getIndoorFloorOffsetY(activeViewedFloor, p.insideFloor ?? 0)
            : getTerrainHeightAt(p.x, p.z);

          const heightY =
            p.activity === 'arriving_car' || p.activity === 'driving_car'
              ? pFloorBaseY + 2.4
              : p.activity === 'riding_bus'
                ? pFloorBaseY + 3.7
                : pFloorBaseY +
                  (p.isHumanControlled ? 3.25 : 2.6) * p.appearance.heightScale +
                  (p.jumpY || 0);

          _v3.set(p.x, heightY, p.z);
          _v3.project(camera);
          if (_v3.z < -1 || _v3.z > 1 || Math.abs(_v3.x) > 0.96 || Math.abs(_v3.y) > 0.96) {
            if (el.style.opacity !== '0') {
              el.style.opacity = '0';
              el.style.visibility = 'hidden';
              el.style.pointerEvents = 'none';
            }
            continue;
          }
          const sx = ((_v3.x + 1) * 0.5) * w;
          const sy = ((-_v3.y + 1) * 0.5) * h;

          if (el.style.opacity !== '1') el.style.opacity = '1';
          if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.dataset.playerId = p.playerId;

          const c = getPlayerCache(el);
          const badgeText = p.isHumanControlled ? `★ ${p.name}` : `${p.name} (AI)`;
          if (c.badge && (c.lastBadgeText !== badgeText || c.lastControlled !== p.isHumanControlled)) {
            c.lastBadgeText = badgeText;
            c.lastControlled = p.isHumanControlled;
            c.badge.textContent = badgeText;
            c.badge.style.backgroundColor = p.isHumanControlled
              ? 'rgba(8, 145, 178, 0.92)'
              : 'rgba(65, 58, 49, 0.82)';
            c.badge.style.borderColor = p.isHumanControlled
              ? '#fde047'
              : 'rgba(255,255,255,0.28)';
          }
          const nextChat = p.chatMessage || null;
          if (c.chatBox && c.lastChat !== nextChat) {
            c.lastChat = nextChat;
            if (nextChat) {
              c.chatBox.style.display = 'block';
              c.chatBox.textContent = nextChat;
            } else {
              c.chatBox.style.display = 'none';
            }
          }
        }
      }

      for (let i = slotIdx; i < MAX_PLAYER_OVERLAYS; i++) {
        const el = playerDomRefs.current[i];
        if (el && el.style.opacity !== '0') {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          el.style.pointerEvents = 'none';
        }
      }
    };

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), isSoftwareGl ? 0.12 : 0.05);

      const s = simRef.current;

      // Dirty-gate static/world mesh synchronizers without per-frame string allocations
      let builtChanged = false;
      worldSyncCheckAccum += dt;
      const runStaticDiff =
        worldSyncCheckAccum >= 0.12 ||
        lastDeletedSig !== s.deletedEntityIds.length ||
        lastBuiltCount !== s.builtItems.length ||
        lastPlayersCount !== s.players.length;
      if (runStaticDiff) {
        worldSyncCheckAccum = 0;
        if (lastDeletedSig !== s.deletedEntityIds.length) {
          lastDeletedSig = s.deletedEntityIds.length;
          syncDeletedWorldObjects();
        }
        lastBuiltCount = s.builtItems.length;
        const builtSig = `${s.builtItems.length}:${s.builtItems.map((b) => `${b.id}@${Math.round(b.x)},${Math.round(b.z)},${b.rotation.toFixed(1)}`).join('|')}`;
        if (lastBuiltSig !== builtSig) {
          lastBuiltSig = builtSig;
          builtChanged = true;
          syncBuiltMeshes();
        }
        const movedEntries = Object.entries(s.movedEntities);
        const movedSig = `${movedEntries.length}:${movedEntries.map(([k, v]) => `${k}=${Math.round(v.x)},${Math.round(v.z)}`).join('|')}`;
        if (lastMovedSig !== movedSig) {
          lastMovedSig = movedSig;
          syncMovedWorldObjects();
        }
        lastPlayersCount = s.players.length;
        const playerSyncSig = s.players.map((p) => `${p.playerId}:${p.appearance.jacketColor}:${p.appearance.pantsColor}:${p.appearance.accentColor}:${p.appearance.fashionStyle}:${p.appearance.hairStyle}:${p.appearance.hasBackpack}:${p.appearance.hasBeanie}:${p.appearance.hasScarf}:${p.appearance.hasSkirt}`).join('|');
        if (lastPlayerSyncSig !== playerSyncSig) {
          lastPlayerSyncSig = playerSyncSig;
          syncPlayerVisuals();
        }
      }
      if (lastCarsCount !== s.cars.length) {
        lastCarsCount = s.cars.length;
        for (const mc of s.cars) {
          if (!movingCarVisuals.has(mc.id) && !deletedEntityCheck(s, mc.id)) {
            ensureMovingCarVisual(mc);
          }
        }
      }

      if (!buildToolRef.current && ghostGroup.visible) {
        ghostGroup.visible = false;
      } else if (ghostGroup.visible) {
        ghostGroup.rotation.y = buildRotationRef.current;
      }

      // Animate expanding hold-to-move halo ring if waiting on long-press
      if (pendingHold) {
        const frac = Math.min(1, (now - pendingHold.startedAt) / pendingHold.durationMs);
        holdChargeRing.scale.setScalar(0.55 + frac * 0.95);
      }

      // Compute camera-relative world movement vector for active Play Mode user
      const rawIn = playerInputRef.current;
      camera.getWorldDirection(_camDir);
      _camDir.y = 0;
      if (_camDir.lengthSq() < 1e-4) _camDir.set(0, 0, -1);
      else _camDir.normalize();
      const fwdX = _camDir.x;
      const fwdZ = _camDir.z;
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const worldPlayerInput: PlayerControlInput = {
        moveX: rightX * rawIn.moveX + fwdX * rawIn.moveZ,
        moveZ: rightZ * rawIn.moveX + fwdZ * rawIn.moveZ,
        rawMoveX: rawIn.moveX,
        rawMoveZ: rawIn.moveZ,
        sprint: rawIn.sprint,
        jump: Boolean(rawIn.jump),
        descend: Boolean(rawIn.descend),
        handbrake: Boolean(rawIn.handbrake),
        boost: Boolean(rawIn.boost),
      };

      // Advance simulation EVERY render frame (sub-stepped at <= 0.025s for collision stability)
      // Eliminates 20Hz freeze-freeze-jump stutter on 60Hz/120Hz/144Hz displays
      const activeScale = isPlayingRef.current ? timeScaleRef.current : 0.75;
      const subSteps = Math.max(1, Math.min(4, Math.ceil(dt / 0.025)));
      const subDt = dt / subSteps;
      const humanTimeMult =
        playModeActiveRef.current && activeScale === 0
          ? 1.0
          : Math.min(1.6, Math.max(0.5, activeScale || 0.75));
      for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
        stepSimulation(s, subDt, activeScale);
        if (s.players.length > 0) {
          stepHumanPlayers(s, subDt * humanTimeMult, localPlayerIdRef.current, worldPlayerInput, {
            telemetry: drivingTelemetryRef?.current,
            tuning: carTuningRef?.current,
            datePartnerNpcId: datePartnerNpcIdRef?.current ?? null,
            onCarCollision: onCarCollisionRef.current,
          });
        }
      }

      const elapsedSec = now * 0.001;

      // Update the astronomical sky, sun/moon, stars, clouds and weather FX.
      // The game clock starts at real Ålesund time; the sky is computed from
      // Ålesund's latitude/longitude and the real date.
      const nowMs = Date.now();
      if (!skyState || nowMs < lastSkyUpdateMs || nowMs - lastSkyUpdateMs > 2000) {
        lastSkyUpdateMs = nowMs;
        // Real Ålesund sky: independent of the game clock/remote world time.
        skyState = getSkyState(new Date());
        if (nowMs - lastStarUpdateMs > 8000) {
          lastStarUpdateMs = nowMs;
          updateStarField(skyState.sun.localSiderealTime);
        }
      }
      const sky = skyState!;
      const computedSky = computeSkyAtmosphere(s.weather, sky);
      const atmo = computedSky.atmo;
      const atmoKey = [
        s.weather,
        atmo.skyTop, atmo.skyMid, atmo.skyHorizon,
        atmo.fogHex, atmo.fogDensity.toFixed(5),
        atmo.sunColor, atmo.sunIntensity.toFixed(2),
        atmo.hemiSky, atmo.hemiGround, atmo.hemiIntensity.toFixed(2),
        atmo.rimColor, atmo.rimIntensity.toFixed(2),
        atmo.cloudColor, atmo.cloudEmissive, atmo.exposure.toFixed(2),
        atmo.showSun, atmo.showMoon,
        computedSky.starOpacity.toFixed(3),
        computedSky.environmentIntensity.toFixed(3),
      ].join('|');
      if (appliedWeather !== s.weather || atmoKey !== appliedSkyKey) {
        appliedWeather = s.weather;
        appliedSkyKey = atmoKey;
        drawSkyGradient(atmo);
        (scene.background as THREE.Color).setHex(atmo.fogHex);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.setHex(atmo.fogHex);
          scene.fog.density = atmo.fogDensity;
        }
        sunLight.color.setHex(atmo.sunColor);
        sunLight.intensity = atmo.sunIntensity;
        sunLight.position.set(atmo.sunPos[0], atmo.sunPos[1], atmo.sunPos[2]);
        hemiLight.color.setHex(atmo.hemiSky);
        hemiLight.groundColor.setHex(atmo.hemiGround);
        hemiLight.intensity = atmo.hemiIntensity;
        rimLight.color.setHex(atmo.rimColor);
        rimLight.intensity = atmo.rimIntensity;
        cloudMat.color.setHex(atmo.cloudColor);
        cloudMat.emissive.setHex(atmo.cloudEmissive);
        scene.environmentIntensity = computedSky.environmentIntensity;
        const windowsOn = clamp01((computedSky.nightFactor - 0.12) / 0.32);
        const windowIntensity = windowsOn * (s.weather === 'aurora' ? 1.5 : 1.25);
        for (const wm of windowGlowMaterials) wm.emissiveIntensity = windowIntensity;
        const lampGlowMat = streetDetails.userData.lampGlowMaterial as THREE.MeshBasicMaterial | undefined;
        const lampHaloMat = streetDetails.userData.lampHaloMaterial as THREE.SpriteMaterial | undefined;
        const lampBulbMat = streetDetails.userData.lampBulbMaterial as THREE.MeshStandardMaterial | undefined;
        if (lampGlowMat) lampGlowMat.opacity = windowsOn * 0.58;
        if (lampHaloMat) lampHaloMat.opacity = windowsOn * 0.58;
        if (lampBulbMat) lampBulbMat.emissiveIntensity = 0.25 + windowsOn * 2.1;
        mistMat.color.setHex(computedSky.nightFactor > 0.45 ? 0x4b6176 : 0xe2ecf4);
        mistMat.opacity = 0.07 + (1 - computedSky.nightFactor) * 0.15;
        sunDiscMat.color.setHex(atmo.sunDiscHex);
        sunDisc.visible = atmo.showSun;
        sunHalo.visible = atmo.showSun;
        moonGroup.visible = atmo.showMoon;
        auroraGroup.visible = s.weather === 'aurora';
        rainLines.visible = s.weather === 'rain';
        snowPoints.visible = s.weather === 'snow';
        breezePoints.visible = s.weather === 'breeze';
        mistGroup.visible = s.weather === 'overcast';
        renderer.toneMappingExposure = atmo.exposure;

        // Material environmental responses across terrain, asphalt, water, and building porticos!
        if (s.weather === 'rain') {
          roadMat.roughness = 0.16;
          roadMat.metalness = 0.28;
        } else {
          roadMat.roughness = 0.85;
          roadMat.metalness = 0.0;
        }

        if (s.weather === 'snow') {
          grassMat.color.setHex(0xe8f3fb);
          terraceGreenMat.color.setHex(0xc4dfd6);
        } else if (s.weather === 'golden') {
          grassMat.color.setHex(0xffe6cc);
          terraceGreenMat.color.setHex(0x739c48);
        } else if (s.weather === 'aurora') {
          grassMat.color.setHex(0x9ab7cc);
          terraceGreenMat.color.setHex(0x4a7552);
        } else {
          grassMat.color.setHex(0xffffff);
          terraceGreenMat.color.setHex(0x5c8c3d);
        }

        waterMat.bumpScale = s.weather === 'breeze' ? 0.14 : s.weather === 'rain' ? 0.11 : 0.08;
        waterMat.color.setHex(
          s.weather === 'aurora' ? 0x0b4a62 : s.weather === 'golden' ? 0x20708e : 0x136f8a,
        );

        const isCozyGlow =
          s.weather === 'aurora' ||
          s.weather === 'snow' ||
          s.weather === 'rain' ||
          computedSky.nightFactor > 0.35;
        const lanternIntensity = s.weather === 'aurora' ? 1.65 : isCozyGlow ? 1.05 : 0.3;
        const doorGlowIntensity = s.weather === 'aurora' ? 0.85 : isCozyGlow ? 0.52 : 0.1;
        for (const gm of entranceGlowMats) {
          gm.lanternMat.emissiveIntensity = lanternIntensity;
          gm.doorGlassMat.emissiveIntensity = doorGlowIntensity;
        }
        for (const agm of ankeretGlowMats) {
          agm.emissiveIntensity = s.weather === 'aurora' ? 0.72 : isCozyGlow ? 0.32 : 0.05;
        }
      }

      sunDisc.position.set(...computedSky.sunScene);
      sunHalo.position.set(...computedSky.sunScene);
      moonGroup.position.set(...computedSky.moonScene);
      sunLight.position.set(
        atmo.sunPos[0],
        Math.max(25, atmo.sunPos[1]),
        atmo.sunPos[2],
      );
      sunDisc.visible = atmo.showSun;
      sunHalo.visible = atmo.showSun;
      moonGroup.visible = atmo.showMoon;
      setStarOpacity(computedSky.starOpacity);
      if (sunHalo.visible) {
        const pulse = 1 + Math.sin(elapsedSec * 1.4) * 0.05;
        sunHalo.scale.setScalar(pulse);
      }

      // Drift fluffy 3D clouds smoothly across the sky
      for (const ce of cloudEntries) {
        ce.group.position.x -= dt * ce.speed * (s.weather === 'breeze' ? 2.1 : 1.0);
        if (ce.group.position.x < -195) {
          ce.group.position.x = 215;
        }
        ce.group.position.y = ce.baseY + Math.sin(elapsedSec * 0.45 + ce.phase) * 0.7;
      }

      // Animate flags in breeze/rain
      const windAmp = s.weather === 'breeze' ? 0.34 : s.weather === 'rain' ? 0.22 : 0.07;
      const windFreq = s.weather === 'breeze' ? 5.6 : 2.5;
      for (const fm of flagMeshes) {
        fm.mesh.rotation.y = Math.sin(elapsedSec * windFreq + fm.phase) * windAmp;
      }

      // Animate Coastal Mist bands when Mist weather active
      if (mistGroup.visible) {
        for (const mp of mistPlanes) {
          mp.mesh.position.x = mp.baseX + Math.sin(elapsedSec * 0.22 * mp.speed + mp.phase) * 18;
          mp.mesh.position.y = mp.baseY + Math.cos(elapsedSec * 0.3 + mp.phase) * 0.8;
        }
      }

      // Animate Northern Lights ribbons during Aurora weather
      if (auroraGroup.visible) {
        for (const ab of auroraBands) {
          const pos = ab.geo.attributes.position;
          for (let vi = 0; vi < pos.count; vi++) {
            const bx = ab.basePos[vi * 3];
            const by = ab.basePos[vi * 3 + 1];
            const waveZ = Math.sin(bx * 0.045 + elapsedSec * 1.1 + ab.phase) * 14;
            const waveY = Math.cos(bx * 0.03 + elapsedSec * 0.8 + ab.phase) * 3.5;
            pos.setY(vi, by + waveY);
            pos.setZ(vi, waveZ);
          }
          pos.needsUpdate = true;
        }
      }

      // Meteor strays, showers, and lingering impact glow.
      updateMeteorFalls(elapsedSec, dt);

      // Animate Weather Particles & Rain Puddle Ripples centered around camera focus
      const focusX = controls.target.x;
      const focusZ = controls.target.z;
      if (rainLines.visible) {
        const arr = rainGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < rainCount; i++) {
          rainOffsets[i * 3 + 1] -= dt * 42;
          rainOffsets[i * 3] -= dt * 5;
          if (rainOffsets[i * 3 + 1] < 0) {
            rainOffsets[i * 3 + 1] += 60;
            rainOffsets[i * 3] = (((i * 73) % 1000) / 1000 - 0.5) * 180;
          }
          const rx = focusX + rainOffsets[i * 3];
          const ry = rainOffsets[i * 3 + 1];
          const rz = focusZ + rainOffsets[i * 3 + 2];
          arr[i * 6] = rx;
          arr[i * 6 + 1] = ry;
          arr[i * 6 + 2] = rz;
          arr[i * 6 + 3] = rx - 0.35;
          arr[i * 6 + 4] = ry + 2.4;
          arr[i * 6 + 5] = rz;
        }
        rainGeo.attributes.position.needsUpdate = true;

        for (let i = 0; i < rainRipplePool.length; i++) {
          const rp = rainRipplePool[i];
          rp.age += dt;
          if (rp.age >= rp.life) {
            rp.age = 0;
            rp.rx = focusX + ((((i * 97 + s.tickCount * 13) % 100) / 100) - 0.5) * 85;
            rp.rz = focusZ + ((((i * 61 + s.tickCount * 17) % 100) / 100) - 0.5) * 85;
          }
          const t = rp.age / rp.life;
          rp.mesh.visible = true;
          rp.mesh.position.set(rp.rx, getTerrainHeightAt(rp.rx, rp.rz) + 0.12, rp.rz);
          rp.mesh.scale.setScalar(0.6 + t * 3.8);
          rp.mat.opacity = (1 - t) * 0.45;
        }
      } else if (rainRipplePool[0].mesh.visible) {
        for (const rp of rainRipplePool) rp.mesh.visible = false;
      }

      if (snowPoints.visible) {
        const arr = snowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < snowCount; i++) {
          snowOffsets[i * 3 + 1] -= dt * 6.5;
          if (snowOffsets[i * 3 + 1] < 0) snowOffsets[i * 3 + 1] += 58;
          arr[i * 3] = focusX + snowOffsets[i * 3] + Math.sin(elapsedSec * 1.4 + i) * 1.8;
          arr[i * 3 + 1] = snowOffsets[i * 3 + 1];
          arr[i * 3 + 2] = focusZ + snowOffsets[i * 3 + 2] + Math.cos(elapsedSec * 1.1 + i) * 1.4;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      if (breezePoints.visible) {
        const arr = breezeGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < breezeCount; i++) {
          breezeOffsets[i * 3] += dt * 11;
          if (breezeOffsets[i * 3] > 95) breezeOffsets[i * 3] = -95;
          arr[i * 3] = focusX + breezeOffsets[i * 3];
          arr[i * 3 + 1] = breezeOffsets[i * 3 + 1] + Math.sin(elapsedSec * 2.2 + i) * 0.9;
          arr[i * 3 + 2] = focusZ + breezeOffsets[i * 3 + 2] + Math.cos(elapsedSec * 1.6 + i) * 1.5;
        }
        breezeGeo.attributes.position.needsUpdate = true;
      }

      // Gently animate fjord sailboats & water ripples
      const waterSpeedMult = s.weather === 'breeze' ? 2.4 : s.weather === 'rain' ? 1.5 : 1.0;
      textures.waterBump.offset.x = (elapsedSec * 0.015 * waterSpeedMult) % 1;
      textures.waterBump.offset.y = (elapsedSec * 0.01 * waterSpeedMult) % 1;
      for (const bm of boatMeshes) {
        if (deletedEntityCheck(s, bm.id)) continue;
        bm.mesh.position.y = bm.baseY + Math.sin(elapsedSec * 1.4 + bm.phase) * 0.14;
        bm.mesh.rotation.z = Math.sin(elapsedSec * 1.1 + bm.phase) * (s.weather === 'breeze' ? 0.055 : 0.035);
      }

      // Sync 30-seat Buses to Three.js meshes (terrain-clamped & slope-pitched, counting NPCs + players)
      for (const bus of s.buses) {
        const bv = busVisuals.get(bus.id);
        if (!bv) continue;
        const cos = Math.cos(bus.angle);
        const sin = Math.sin(bus.angle);
        const gyC = getTerrainHeightAt(bus.x, bus.z);
        const gyF = getTerrainHeightAt(bus.x + cos * 3.6, bus.z + sin * 3.6);
        const gyR = getTerrainHeightAt(bus.x - cos * 3.6, bus.z - sin * 3.6);
        const roadY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
        const pitch = Math.atan2(gyF - gyR, 7.2);
        bv.group.position.set(bus.x, roadY, bus.z);
        bv.group.rotation.order = 'YXZ';
        bv.group.rotation.y = -bus.angle;
        bv.group.rotation.z = pitch;
        bv.hitProxy.position.set(bus.x, roadY + 1.55, bus.z);
        bv.hitProxy.rotation.order = 'YXZ';
        bv.hitProxy.rotation.y = -bus.angle;
        bv.hitProxy.rotation.z = pitch;

        let ridingPlayersCount = 0;
        for (let pi = 0; pi < s.players.length; pi++) {
          const pl = s.players[pi];
          if (pl.activity === 'riding_bus' && pl.activityTargetId === bus.id) {
            ridingPlayersCount++;
          }
        }
        const riderCount = Math.min(30, bus.passengerIds.length + ridingPlayersCount);
        for (let p = 0; p < 30; p++) {
          bv.seatRiders[p].visible = p < riderCount;
        }
        bv.doorsMesh.position.x = THREE.MathUtils.damp(
          bv.doorsMesh.position.x,
          bus.doorsOpen ? 3.8 : 2.5,
          8,
          dt,
        );
      }

      // Sync Moving Cars, Pimp My Car 3D visual upgrades & clickable proxies
      const activeTuning = carTuningRef?.current;
      const activeTelemetry = drivingTelemetryRef?.current;
      for (const mc of s.cars) {
        const cv = movingCarVisuals.get(mc.id);
        if (!cv) continue;
        const cos = Math.cos(mc.angle);
        const sin = Math.sin(mc.angle);
        const gyC = getTerrainHeightAt(mc.x, mc.z);
        const gyF = getTerrainHeightAt(mc.x + cos * 1.5, mc.z + sin * 1.5);
        const gyR = getTerrainHeightAt(mc.x - cos * 1.5, mc.z - sin * 1.5);
        const roadY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
        const pitch = Math.atan2(gyF - gyR, 3.0);
        const isPlayerCar =
          mc.id === 'car_player_custom' ||
          (Boolean(localPlayerIdRef.current) && mc.drivenByPlayerId === localPlayerIdRef.current);
        const driftYaw = isPlayerCar && activeTelemetry ? activeTelemetry.driftAngle * 0.55 : 0;

        cv.group.position.set(mc.x, roadY, mc.z);
        cv.group.rotation.order = 'YXZ';
        cv.group.rotation.y = -mc.angle + driftYaw;
        cv.group.rotation.z = pitch;
        cv.hitProxy.position.set(mc.x, roadY + 0.85, mc.z);
        cv.hitProxy.rotation.order = 'YXZ';
        cv.hitProxy.rotation.y = -mc.angle;
        cv.hitProxy.rotation.z = pitch;

        if (isPlayerCar && activeTuning) {
          cv.bodyMat.color.set(activeTuning.paintColor);
          const ugHex = UNDERGLOW_HEX[activeTuning.underglow];
          cv.underglowMesh.visible = activeTuning.underglow !== 'none';
          if (cv.underglowMesh.visible) {
            cv.underglowMat.color.setHex(ugHex);
          }
          cv.spoilerLip.visible = activeTuning.spoiler === 'lip';
          cv.spoilerGt.visible = activeTuning.spoiler === 'gt_wing';
          cv.spoilerRally.visible = activeTuning.spoiler === 'rally';
          cv.hoodScoop.visible = activeTuning.roofMod === 'hood_scoop';
          cv.roofRack.visible = activeTuning.roofMod === 'roof_rack';
          cv.taxiSign.visible = activeTuning.roofMod === 'taxi_sign';
          const rimHex =
            activeTuning.rims === 'gold_mesh'
              ? 0xfacc15
              : activeTuning.rims === 'chrome_deep'
                ? 0xf8fafc
                : activeTuning.rims === 'alloy'
                  ? 0x38bdf8
                  : 0x94a3b8;
          cv.rimMat.color.setHex(rimHex);
          cv.nitroFlames.visible = Boolean(activeTelemetry?.boosting);
          if (cv.nitroFlames.visible) {
            const flicker = 0.85 + Math.sin(elapsedSec * 42) * 0.25;
            cv.nitroFlames.scale.set(flicker, 1, 1);
          }
        } else {
          cv.underglowMesh.visible = false;
          cv.spoilerLip.visible = false;
          cv.spoilerGt.visible = false;
          cv.spoilerRally.visible = false;
          cv.hoodScoop.visible = false;
          cv.roofRack.visible = false;
          cv.taxiSign.visible = false;
          cv.nitroFlames.visible = false;
        }
      }

      // Sync 2 GTA Campus Security Patrol Cruisers (flashing red/blue lightbars)
      const gtaLive = gtaStateRef?.current;
      for (let i = 0; i < securityPatrolVisuals.length; i++) {
        const pv = securityPatrolVisuals[i];
        const unit = gtaLive?.patrols[i];
        if (!unit || !unit.active) {
          pv.group.visible = false;
          continue;
        }
        pv.group.visible = true;
        const gy = getTerrainHeightAt(unit.x, unit.z) + 0.05;
        pv.group.position.set(unit.x, gy, unit.z);
        pv.group.rotation.y = -unit.angle;
        const flashRed = Math.sin(unit.sirenPhase) >= 0;
        pv.redLight.color.setHex(flashRed ? 0xff2222 : 0x3a0f0f);
        pv.blueLight.color.setHex(flashRed ? 0x0f1f4a : 0x38bdf8);
      }

      // Sync 3D Glowing Waypoint Beacon (Freight Deliveries / Scenic Dates)
      const wp = waypointTargetRef?.current;
      if (wp) {
        waypointGroup.visible = true;
        const wy = getTerrainHeightAt(wp.x, wp.z);
        waypointGroup.position.set(wp.x, wy, wp.z);
        wpBeamMat.color.setHex(wp.color);
        wpRingMat.color.setHex(wp.color);
        const pulse = 1 + Math.sin(elapsedSec * 4.5) * 0.16;
        wpRing.scale.set(pulse, pulse, 1);
      } else {
        waypointGroup.visible = false;
      }

      // Sync Campus Bicycles & spinning wheels (terrain-clamped & slope-pitched)
      for (const bk of s.bikes) {
        const bv = bikeVisuals.get(bk.id);
        if (!bv) continue;
        const cos = Math.cos(bk.angle);
        const sin = Math.sin(bk.angle);
        const gyC = getTerrainHeightAt(bk.x, bk.z);
        const gyF = getTerrainHeightAt(bk.x + cos * 0.58, bk.z + sin * 0.58);
        const gyR = getTerrainHeightAt(bk.x - cos * 0.58, bk.z - sin * 0.58);
        const roadY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
        const pitch = Math.atan2(gyF - gyR, 1.16);
        bv.group.position.set(bk.x, roadY, bk.z);
        bv.group.rotation.order = 'YXZ';
        bv.group.rotation.y = -bk.angle;
        bv.group.rotation.z = pitch;
        const activeSpd = bk.riddenByPlayerId
          ? (s.players.find((p) => p.playerId === bk.riddenByPlayerId)?.carSpeed ?? 0)
          : bk.speed;
        bv.frontWheel.rotation.z -= dt * activeSpd * 2.2;
        bv.rearWheel.rotation.z -= dt * activeSpd * 2.2;
        bv.hitProxy.position.set(bk.x, roadY + 0.95, bk.z);
        bv.hitProxy.rotation.order = 'YXZ';
        bv.hitProxy.rotation.y = -bk.angle;
        bv.hitProxy.rotation.z = pitch;
      }

      const sel = selectedRefMut.current;
      const inPlayMode = isPlayingRef.current && playModeActiveRef.current && Boolean(localPlayerIdRef.current);
      const localPlayer = localPlayerIdRef.current
        ? s.players.find((p) => p.playerId === localPlayerIdRef.current) || null
        : null;

      // Seamless Cutaway Interior & Multi-Level Switch (zero loading screens — supports B1 Basement to 3F!)
      activeInteriorId = inPlayMode
        ? localPlayer?.activity === 'inside_building'
          ? localPlayer.activityTargetId
          : null
        : peekBuildingIdRef.current || null;
      activeViewedFloor = inPlayMode
        ? localPlayer?.insideFloor ?? 0
        : peekFloorRef.current ?? 0;

      if (
        activeInteriorId !== lastActiveInteriorId ||
        (activeInteriorId && activeViewedFloor !== lastViewedFloor)
      ) {
        if (lastActiveInteriorId && lastActiveInteriorId !== activeInteriorId) {
          const prevEntry = buildingInteriorMap.get(lastActiveInteriorId);
          if (prevEntry) {
            prevEntry.shell.visible = true;
            if (prevEntry.interior) prevEntry.interior.visible = false;
          }
        }
        if (activeInteriorId) {
          const nextEntry = buildingInteriorMap.get(activeInteriorId);
          const interiorGroup = ensureInteriorVisual(activeInteriorId);
          if (nextEntry && interiorGroup) {
            nextEntry.shell.visible = false;
            interiorGroup.visible = true;
            nextEntry.visual?.setViewedFloor(activeViewedFloor);
            interiorGroup.position.y =
              nextEntry.baseY + (activeViewedFloor < 0 ? FLOOR_HEIGHT_M + 0.16 : 0);
            const hb = s.hitboxes.find((h) => h.id === activeInteriorId);
            const span = hb ? Math.max(hb.halfW, hb.halfD) : 14;
            if (activeInteriorId !== lastActiveInteriorId) {
              controls.minDistance = 7;
              controls.maxDistance = Math.max(64, span * 3.4);
              if (inPlayMode) {
                interiorZoomDistTarget = Math.min(24, Math.max(12.2, span * 1.25));
              }
            }
            if (!inPlayMode && hb) {
              const viewOffsetY =
                Math.max(0, activeViewedFloor) * FLOOR_HEIGHT_M +
                (activeViewedFloor < 0 ? 0.16 : 0);
              const targetShiftX = Math.min(5, span * 0.18);
              cameraGoalTargetRef.current = new THREE.Vector3(
                hb.x + targetShiftX,
                nextEntry.baseY + viewOffsetY + 1.2,
                hb.z,
              );
              cameraGoalPosRef.current = new THREE.Vector3(
                hb.x - (span * 0.95 + 13),
                nextEntry.baseY + viewOffsetY + (span * 1.15 + 15),
                hb.z + (span * 1.05 + 14),
              );
            }
          }
        } else {
          controls.minDistance = 12;
          controls.maxDistance = 560;
          if (inPlayMode) {
            interiorZoomDistTarget = 34.0;
          }
        }
        lastActiveInteriorId = activeInteriorId;
        lastViewedFloor = activeViewedFloor;
      }

      if (activeInteriorId === 'bldg_setup_cabin' && localPlayer) {
        const cabinEntry = buildingInteriorMap.get('bldg_setup_cabin');
        cabinEntry?.visual?.setCabinDoorReady?.(canExitSetupCabin(localPlayer));
      }

      // Sync 36 Articulated Citizens (outside OR inside active cutaway building & level!)
      for (let idx = 0; idx < s.npcs.length; idx++) {
        const npc = s.npcs[idx];
        const nv = npcVisuals.get(npc.id);
        if (!nv) continue;
        const npcFloor = npc.insideFloor ?? 0;
        const hiddenIndoors =
          npc.state === 'inside_building' &&
          (npc.insideBuildingId !== activeInteriorId ||
            !isIndoorFloorVisible(activeViewedFloor, npcFloor));
        if (
          npc.state === 'riding_bus' ||
          hiddenIndoors ||
          npc.state === 'driving_car' ||
          npc.state === 'riding_bike'
        ) {
          nv.rig.root.visible = false;
          nv.hitProxy.position.set(0, -100, 0);
          continue;
        }
        nv.rig.root.visible = true;
        const indoorEntry =
          npc.state === 'inside_building' && npc.insideBuildingId
            ? buildingInteriorMap.get(npc.insideBuildingId)
            : undefined;
        const groundY = indoorEntry
          ? indoorEntry.baseY + 0.35 + getIndoorFloorOffsetY(activeViewedFloor, npcFloor)
          : getTerrainHeightAt(npc.x, npc.z);

        nv.rig.root.position.set(npc.x, groundY, npc.z);
        nv.rig.root.rotation.y = npc.facing;
        nv.hitProxy.position.set(npc.x, groundY + 1.0, npc.z);

        // Faces and belts are tiny at campus zoom. Hide those extra meshes when
        // the camera is far away so phones do not pay for detail they cannot see.
        if (nv.rig.feminineDetails.length > 0) {
          const detailDx = npc.x - camera.position.x;
          const detailDz = npc.z - camera.position.z;
          const showFeminineDetails = detailDx * detailDx + detailDz * detailDz < 28 * 28;
          for (let detailIdx = 0; detailIdx < nv.rig.feminineDetails.length; detailIdx++) {
            nv.rig.feminineDetails[detailIdx].visible = showFeminineDetails;
          }
        }

        const moodInfo = MOOD_TRANSLATIONS[npc.mood];
        nv.rig.moodMat.color.set(moodInfo.color);
        nv.rig.moodMat.emissive.set(moodInfo.color);
        nv.rig.devilGroup.visible = moodInfo.shape === 'devil';
        nv.rig.moodCrystal.visible = moodInfo.shape !== 'devil';
        nv.rig.moodGroup.position.y = 2.02 + Math.sin(elapsedSec * 2.8 + idx * 0.7) * 0.06;
        nv.rig.moodGroup.rotation.y += dt * 1.45;

        const isMoving = npc.state === 'walking' && (Math.abs(npc.vx) > 0.05 || Math.abs(npc.vz) > 0.05);
        const swing = isMoving ? Math.sin(npc.walkDist * 3.1) * 0.55 : 0;
        nv.rig.leftLeg.rotation.x = npc.state === 'resting_bench' ? -1.2 : swing;
        nv.rig.rightLeg.rotation.x = npc.state === 'resting_bench' ? -1.2 : -swing;
        nv.rig.leftArm.rotation.x = -swing * 0.75;
        nv.rig.rightArm.rotation.x =
          npc.state === 'coffee' || npc.state === 'using_vending'
            ? -1.35 + Math.sin(elapsedSec * 6.5 + idx) * 0.25
            : swing * 0.75;
        nv.rig.bodyGroup.position.y =
          npc.state === 'resting_bench'
            ? -0.22
            : isMoving
              ? Math.abs(Math.sin(npc.walkDist * 6.2)) * 0.06
              : 0;
      }

      // Sync Play Mode Human Players (with special cyan/gold crown+halo, jump & outdoor/indoor animations!)
      for (let idx = 0; idx < s.players.length; idx++) {
        const p = s.players[idx];
        const pv = playerVisuals.get(p.playerId);
        if (!pv) continue;

        const showArrivalCar = p.arrivalProgress > 0 && p.arrivalProgress < 0.99;
        pv.arrivalCar.visible = showArrivalCar;
        if (showArrivalCar) {
          const cos = Math.cos(p.arrivalCarAngle);
          const sin = Math.sin(p.arrivalCarAngle);
          const gyC = getTerrainHeightAt(p.arrivalCarX, p.arrivalCarZ);
          const gyF = getTerrainHeightAt(p.arrivalCarX + cos * 1.5, p.arrivalCarZ + sin * 1.5);
          const gyR = getTerrainHeightAt(p.arrivalCarX - cos * 1.5, p.arrivalCarZ - sin * 1.5);
          const carY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
          pv.arrivalCar.position.set(p.arrivalCarX, carY, p.arrivalCarZ);
          pv.arrivalCar.rotation.order = 'YXZ';
          pv.arrivalCar.rotation.y = -p.arrivalCarAngle;
          pv.arrivalCar.rotation.z = Math.atan2(gyF - gyR, 3.0);
        }

        const pFloor = p.insideFloor ?? 0;
        const hiddenIndoors =
          p.activity === 'inside_building' &&
          ((p.activityTargetId === 'bldg_setup_cabin' && p.playerId !== localPlayerIdRef.current) ||
            p.activityTargetId !== activeInteriorId ||
            !isIndoorFloorVisible(activeViewedFloor, pFloor));

        if (
          p.activity === 'arriving_car' ||
          p.activity === 'riding_bus' ||
          hiddenIndoors ||
          p.activity === 'driving_car' ||
          p.activity === 'riding_bike'
        ) {
          pv.rig.root.visible = false;
          pv.hitProxy.position.set(0, -100, 0);
          continue;
        }

        pv.rig.root.visible = true;
        const indoorEntry =
          p.activity === 'inside_building' && p.activityTargetId
            ? buildingInteriorMap.get(p.activityTargetId)
            : undefined;
        const groundY = indoorEntry
          ? indoorEntry.baseY + 0.35 + getIndoorFloorOffsetY(activeViewedFloor, pFloor)
          : getTerrainHeightAt(p.x, p.z);
        const jumpOffset = p.jumpY || 0;
        pv.rig.root.position.set(p.x, groundY + jumpOffset, p.z);
        pv.rig.root.rotation.y = p.facing;
        pv.hitProxy.position.set(p.x, groundY + jumpOffset + 1.0, p.z);

        // Obvious special Play Mode halo + star/crown ONLY when actively controlled by human player
        pv.rig.playerCrownGroup.visible = p.isHumanControlled;
        if (p.isHumanControlled) {
          pv.rig.playerCrownGroup.children[2].rotation.y = elapsedSec * 2.5;
          pv.rig.playerCrownGroup.children[2].position.y = 2.48 + Math.sin(elapsedSec * 3.2) * 0.08;
          pv.rig.playerCrownGroup.children[3].position.y = 2.48 + Math.sin(elapsedSec * 3.2) * 0.08;
        }

        // Sync right-hand held prop socket (God Mode build props, coffee mug, or golden dumpling)
        const desiredHoldKey =
          p.godModeActive && p.heldBuildItem
            ? `build:${p.heldBuildItem}`
            : p.activity === 'drinking_coffee'
              ? 'coffee_cup'
              : p.activity === 'eating_dumpling'
                ? 'golden_dumpling'
                : '';
        if (pv.lastHeldKey !== desiredHoldKey) {
          pv.lastHeldKey = desiredHoldKey;
          while (pv.rig.heldItemSocket.children.length > 0) {
            const oldChild = pv.rig.heldItemSocket.children[0];
            pv.rig.heldItemSocket.remove(oldChild);
          }
          if (desiredHoldKey.startsWith('build:') && p.heldBuildItem) {
            const propGroup = buildPlacedPropMesh(p.heldBuildItem, textures);
            propGroup.scale.setScalar(0.22);
            propGroup.position.set(0, -0.05, 0.14);
            pv.rig.heldItemSocket.add(propGroup);
          } else if (desiredHoldKey === 'coffee_cup') {
            const mug = new THREE.Mesh(
              new THREE.CylinderGeometry(0.065, 0.055, 0.13, 10),
              new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }),
            );
            mug.position.set(0, -0.04, 0.06);
            pv.rig.heldItemSocket.add(mug);
          } else if (desiredHoldKey === 'golden_dumpling') {
            const dump = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 10, 8),
              new THREE.MeshStandardMaterial({
                color: 0xfde047,
                emissive: 0xf59e0b,
                emissiveIntensity: 0.4,
                roughness: 0.3,
              }),
            );
            dump.scale.set(1.1, 0.8, 1.1);
            dump.position.set(0, -0.03, 0.07);
            pv.rig.heldItemSocket.add(dump);
          }
        }

        const isMoving =
          (p.activity === 'walking' || p.activity === 'npc_takeover' || p.activity === 'inside_building') &&
          (Math.abs(p.vx) > 0.05 || Math.abs(p.vz) > 0.05);
        const swing = isMoving ? Math.sin(p.walkDist * 3.1) * 0.55 : 0;

        if (jumpOffset > 0.08 && p.isFlying) {
          pv.rig.leftLeg.rotation.x = 0.2;
          pv.rig.rightLeg.rotation.x = -0.15;
          pv.rig.leftArm.rotation.x = -0.45;
          pv.rig.rightArm.rotation.x = p.heldBuildItem ? -0.78 : -0.45;
          pv.rig.bodyGroup.position.y = Math.sin(elapsedSec * 3.0) * 0.05;
        } else if (jumpOffset > 0.08) {
          pv.rig.leftLeg.rotation.x = 0.45;
          pv.rig.rightLeg.rotation.x = -0.35;
          pv.rig.leftArm.rotation.x = -0.75;
          pv.rig.rightArm.rotation.x = -0.75;
          pv.rig.bodyGroup.position.y = 0.04;
        } else if (
          p.activity === 'sitting' ||
          (p.activity === 'inside_building' && (p.indoorAction === 'sitting' || p.indoorAction === 'lounge'))
        ) {
          pv.rig.leftLeg.rotation.x = -1.25;
          pv.rig.rightLeg.rotation.x = -1.25;
          pv.rig.leftArm.rotation.x = -0.3;
          pv.rig.rightArm.rotation.x = -0.3;
          pv.rig.bodyGroup.position.y = -0.25;
        } else if (
          p.activity === 'inside_building' &&
          !isMoving &&
          p.indoorAction === 'workout'
        ) {
          const runSwing = Math.sin(elapsedSec * 12) * 0.72;
          pv.rig.leftLeg.rotation.x = runSwing;
          pv.rig.rightLeg.rotation.x = -runSwing;
          pv.rig.leftArm.rotation.x = -runSwing * 0.8;
          pv.rig.rightArm.rotation.x = runSwing * 0.8;
          pv.rig.bodyGroup.position.y = Math.abs(Math.sin(elapsedSec * 12)) * 0.08;
        } else if (
          p.activity === 'inside_building' &&
          !isMoving &&
          (p.indoorAction === 'studying' || p.indoorAction === 'lab' || p.indoorAction === 'sim_bridge')
        ) {
          pv.rig.leftLeg.rotation.x = 0;
          pv.rig.rightLeg.rotation.x = 0;
          pv.rig.leftArm.rotation.x = -0.85 + Math.sin(elapsedSec * 5.2) * 0.16;
          pv.rig.rightArm.rotation.x = -0.85 + Math.cos(elapsedSec * 5.2) * 0.16;
          pv.rig.bodyGroup.position.y = 0;
        } else if (
          p.activity === 'drinking_coffee' ||
          p.activity === 'using_vending' ||
          p.activity === 'eating_dumpling' ||
          (p.activity === 'inside_building' && !isMoving && (p.indoorAction === 'coffee' || p.indoorAction === 'eating'))
        ) {
          pv.rig.leftLeg.rotation.x = 0;
          pv.rig.rightLeg.rotation.x = 0;
          pv.rig.leftArm.rotation.x = p.activity === 'eating_dumpling' ? -1.15 + Math.cos(elapsedSec * 8.0) * 0.28 : 0.1;
          pv.rig.rightArm.rotation.x = -1.45 + Math.sin(elapsedSec * 7.5) * 0.32;
          pv.rig.bodyGroup.position.y =
            p.activity === 'eating_dumpling' ? Math.abs(Math.sin(elapsedSec * 6.5)) * 0.12 : 0;
        } else if (p.activity === 'playing_ping_pong') {
          pv.rig.leftLeg.rotation.x = 0.18;
          pv.rig.rightLeg.rotation.x = -0.18;
          pv.rig.leftArm.rotation.x = -0.25;
          pv.rig.rightArm.rotation.x = -0.8 + Math.sin(elapsedSec * 9.0) * 0.85;
          pv.rig.bodyGroup.position.y = Math.abs(Math.sin(elapsedSec * 4.5)) * 0.04;
        } else {
          pv.rig.leftLeg.rotation.x = swing;
          pv.rig.rightLeg.rotation.x = -swing;
          pv.rig.leftArm.rotation.x = -swing * 0.75;
          pv.rig.rightArm.rotation.x =
            p.godModeActive && p.heldBuildItem ? -0.62 + swing * 0.25 : swing * 0.75;
          pv.rig.bodyGroup.position.y = isMoving ? Math.abs(Math.sin(p.walkDist * 6.2)) * 0.06 : 0;
        }

        if ((p.placeSwingTimer ?? 0) > 0) {
          pv.rig.rightArm.rotation.x = -1.45 + Math.sin((p.placeSwingTimer ?? 0) * 14) * 0.72;
        }
      }

      // Animate Mystic Golden Creator Dumpling Shrine on the ridge
      if (deletedEntityCheck(s, 'creator_dumpling')) {
        creatorDumpling.group.visible = false;
      } else {
        creatorDumpling.group.visible = true;
        creatorDumpling.dumplingBody.position.y = 1.56 + Math.sin(elapsedSec * 2.5) * 0.14;
        creatorDumpling.dumplingBody.rotation.y = elapsedSec * 1.1;
        creatorDumpling.auraRing.rotation.z = elapsedSec * 0.9;
        creatorDumpling.auraRing.scale.setScalar(1 + Math.sin(elapsedSec * 3.2) * 0.08);
        for (const sw of creatorDumpling.steamWisps) {
          const cycle = (elapsedSec * 0.65 + sw.phase) % 1;
          sw.mesh.position.set(
            sw.baseX + Math.sin(elapsedSec * 2 + sw.phase) * 0.08,
            1.92 + cycle * 1.15,
            sw.baseZ + Math.cos(elapsedSec * 1.7 + sw.phase) * 0.08,
          );
          sw.mesh.scale.setScalar(1.0 - cycle * 0.55);
        }
      }

      // Animate Click-to-Move Ground Ring + Diamond
      if (
        inPlayMode &&
        localPlayer &&
        localPlayer.waypoints.length > 0 &&
        localPlayer.activity !== 'driving_car' &&
        localPlayer.activity !== 'arriving_car'
      ) {
        const finalWp = localPlayer.waypoints[localPlayer.waypoints.length - 1];
        const markerY =
          localPlayer.activity === 'inside_building'
            ? (localPlayer.insideFloor ?? 0) * 3.8 + 0.08
            : 0.04;
        simsWalkMarker.visible = true;
        simsWalkMarker.position.set(finalWp.x, markerY, finalWp.z);
        simsRing.scale.setScalar(0.92 + Math.sin(elapsedSec * 6.5) * 0.14);
        simsDiamond.position.y = 0.78 + Math.sin(elapsedSec * 5.0) * 0.14;
        simsDiamond.rotation.y = elapsedSec * 2.4;
      } else {
        simsWalkMarker.visible = false;
      }

      // Switch mouse & touch gestures cleanly: Free Mode (Left Orbit, Right Pan) vs Sims Play Mode (Left/Right Orbit + Click-to-Move)
      if (inPlayMode && !wasPlayMode && localPlayer) {
        wasPlayMode = true;
        controls.enablePan = false;
        controls.mouseButtons = {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.ROTATE,
        };
        controls.touches = {
          ONE: THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN,
        };
        prevPlayFollowTarget = null;
      } else if (!inPlayMode && wasPlayMode) {
        wasPlayMode = false;
        prevPlayFollowTarget = null;
        controls.enablePan = true;
        controls.mouseButtons = {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.PAN,
        };
        controls.touches = {
          ONE: THREE.TOUCH.PAN,
          TWO: THREE.TOUCH.DOLLY_PAN,
        };
      }

      // Camera Choreography: Title flyover, Play Mode Smooth Isometric Follow, OR Free Mode Orbit/Follow
      if (!isPlayingRef.current) {
        flyoverAngle += dt * 0.065;
        const baseAngle = -Math.PI * 0.75 + Math.sin(flyoverAngle) * 0.16;
        const dist = 385;
        camera.position.set(Math.cos(baseAngle) * dist, 215, -Math.sin(baseAngle) * dist);
        controls.target.set(0, -6, 6);
      } else {
        controls.enabled = !draggingRef;
        controls.enablePan = !inPlayMode;

        // Play Mode: Camera follows human player smoothly in exact 1:1 lockstep with movement delta
        if (inPlayMode && localPlayer) {
          const indoorEntry =
            localPlayer.activity === 'inside_building' && localPlayer.activityTargetId
              ? buildingInteriorMap.get(localPlayer.activityTargetId)
              : undefined;
          const gy = indoorEntry
            ? indoorEntry.baseY +
              0.35 +
              getIndoorFloorOffsetY(activeViewedFloor, localPlayer.insideFloor ?? 0)
            : getTerrainHeightAt(localPlayer.x, localPlayer.z);
          const targetX = localPlayer.x;
          const targetY = gy + 1.25 + (localPlayer.jumpY || 0) * (localPlayer.isFlying ? 0.85 : 0.35);
          const targetZ = localPlayer.z;
          if (!prevPlayFollowTarget) {
            const snapDist = interiorZoomDistTarget ?? 34;
            tpvDist = snapDist;
            controls.target.set(targetX, targetY, targetZ);
            const sinPhi = Math.sin(tpvPhi);
            camera.position.set(
              targetX + snapDist * sinPhi * Math.sin(tpvTheta),
              targetY + snapDist * Math.cos(tpvPhi),
              targetZ + snapDist * sinPhi * Math.cos(tpvTheta),
            );
            camera.lookAt(controls.target);
            interiorZoomDistTarget = null;
            prevPlayFollowTarget = { x: targetX, y: targetY, z: targetZ };
          } else {
            const smoothedY = THREE.MathUtils.damp(prevPlayFollowTarget.y, targetY, 12.0, dt);
            const stepDx = targetX - prevPlayFollowTarget.x;
            const stepDy = smoothedY - prevPlayFollowTarget.y;
            const stepDz = targetZ - prevPlayFollowTarget.z;
            controls.target.x += stepDx;
            controls.target.y += stepDy;
            controls.target.z += stepDz;
            camera.position.x += stepDx;
            camera.position.y += stepDy;
            camera.position.z += stepDz;
            prevPlayFollowTarget.x = targetX;
            prevPlayFollowTarget.y = smoothedY;
            prevPlayFollowTarget.z = targetZ;
          }

          // Smooth seamless zoom-in when entering building (zero loading screens!) or back out on exit
          if (interiorZoomDistTarget !== null) {
            const curVec = _v3.subVectors(camera.position, controls.target);
            const curDist = Math.max(2, curVec.length());
            const nextDist = THREE.MathUtils.damp(curDist, interiorZoomDistTarget, 5.2, dt);
            curVec.normalize().multiplyScalar(nextDist);
            camera.position.copy(controls.target).add(curVec);
            if (Math.abs(nextDist - interiorZoomDistTarget) < 0.35) {
              interiorZoomDistTarget = null;
            }
          }

          syncTpvSphericalFromCamera();
        } else if (
          followRef.current &&
          sel &&
          Math.abs(playerInputRef.current.moveX) <= 0.01 &&
          Math.abs(playerInputRef.current.moveZ) <= 0.01
        ) {
          // Creator Mode: Follow Selected NPC, Bus, Car, Bike, or Player (paused while user pans with WASD)
          let fx: number | null = null;
          let fz: number | null = null;
          if (sel.type === 'npc') {
            const targetNpc = s.npcs.find((n) => n.id === sel.id);
            if (targetNpc) {
              fx = targetNpc.x;
              fz = targetNpc.z;
            }
          } else if (sel.type === 'bus') {
            const targetBus = s.buses.find((b) => b.id === sel.id);
            if (targetBus) {
              fx = targetBus.x;
              fz = targetBus.z;
            }
          } else if (sel.type === 'car') {
            const targetCar = s.cars.find((c) => c.id === sel.id);
            if (targetCar) {
              fx = targetCar.x;
              fz = targetCar.z;
            }
          } else if (sel.type === 'bike') {
            const targetBike = s.bikes.find((bk) => bk.id === sel.id);
            if (targetBike) {
              fx = targetBike.x;
              fz = targetBike.z;
            }
          } else if (sel.type === 'player') {
            const targetP = s.players.find((p) => p.playerId === sel.id);
            if (targetP) {
              fx = targetP.x;
              fz = targetP.z;
            }
          }
          if (fx !== null && fz !== null) {
            const dx = fx - controls.target.x;
            const dz = fz - controls.target.z;
            const alpha = 1 - Math.exp(-5.5 * dt);
            controls.target.x += dx * alpha;
            controls.target.z += dz * alpha;
            camera.position.x += dx * alpha;
            camera.position.z += dz * alpha;
          }
        }

        // Creator Mode: Desktop WASD / Arrow horizontal camera pan (camera-relative XZ plane)
        if (isPlayingRef.current && !inPlayMode && !modalOpenRef.current) {
          const inp = playerInputRef.current;
          if (Math.abs(inp.moveX) > 0.01 || Math.abs(inp.moveZ) > 0.01) {
            cameraGoalPosRef.current = null;
            cameraGoalTargetRef.current = null;
            _panFwd.set(
              controls.target.x - camera.position.x,
              0,
              controls.target.z - camera.position.z,
            );
            if (_panFwd.lengthSq() > 1e-4) _panFwd.normalize();
            else _panFwd.set(0, 0, -1);
            const rightX = -_panFwd.z;
            const rightZ = _panFwd.x;
            const distScale = Math.max(
              0.55,
              Math.min(2.4, camera.position.distanceTo(controls.target) / 85),
            );
            const panSpeed = (inp.sprint ? 78 : 42) * distScale * dt;
            const panX = (_panFwd.x * inp.moveZ + rightX * inp.moveX) * panSpeed;
            const panZ = (_panFwd.z * inp.moveZ + rightZ * inp.moveX) * panSpeed;
            const nextTx = Math.max(-135, Math.min(135, controls.target.x + panX));
            const nextTz = Math.max(-135, Math.min(135, controls.target.z + panZ));
            const appliedDx = nextTx - controls.target.x;
            const appliedDz = nextTz - controls.target.z;
            controls.target.x = nextTx;
            controls.target.z = nextTz;
            camera.position.x += appliedDx;
            camera.position.z += appliedDz;
          }
        }

        // Smooth preset glide (Creator Mode only)
        if (!inPlayMode && cameraGoalPosRef.current && cameraGoalTargetRef.current) {
          const dampRate = peekBuildingIdRef.current ? 7.5 : 4.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoalPosRef.current.x, dampRate, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraGoalPosRef.current.y, dampRate, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraGoalPosRef.current.z, dampRate, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraGoalTargetRef.current.x, dampRate, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraGoalTargetRef.current.y, dampRate, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraGoalTargetRef.current.z, dampRate, dt);
          if (
            camera.position.distanceTo(cameraGoalPosRef.current) < 0.6 &&
            controls.target.distanceTo(cameraGoalTargetRef.current) < 0.4
          ) {
            cameraGoalPosRef.current = null;
            cameraGoalTargetRef.current = null;
          }
        }

        controls.target.x = Math.max(-140, Math.min(140, controls.target.x));
        controls.target.z = Math.max(-140, Math.min(140, controls.target.z));
      }

      // Sync Minimal 3D Selection Highlight (Free Mode AND Play Mode!)
      const isSelectingOwnPlayAvatar =
        inPlayMode && sel?.type === 'player' && sel.id === localPlayerIdRef.current;
      if (!sel || isSelectingOwnPlayAvatar) {
        selectionHighlightGroup.visible = false;
      } else {
        const pulse = 1 + Math.sin(elapsedSec * 3.8) * 0.04;
        let showHighlight = false;

        if (sel.type === 'npc') {
          const targetNpc = s.npcs.find((n) => n.id === sel.id);
          if (
            targetNpc &&
            targetNpc.state !== 'riding_bus' &&
            (targetNpc.state !== 'inside_building' ||
              (targetNpc.insideBuildingId === activeInteriorId &&
                isIndoorFloorVisible(activeViewedFloor, targetNpc.insideFloor ?? 0))) &&
            targetNpc.state !== 'driving_car'
          ) {
            const npcIndoor =
              targetNpc.state === 'inside_building' && targetNpc.insideBuildingId
                ? buildingInteriorMap.get(targetNpc.insideBuildingId)
                : undefined;
            const gy = npcIndoor
              ? npcIndoor.baseY +
                0.35 +
                getIndoorFloorOffsetY(activeViewedFloor, targetNpc.insideFloor ?? 0)
              : getTerrainHeightAt(targetNpc.x, targetNpc.z);
            showHighlight = true;
            selectionHighlightGroup.position.set(targetNpc.x, gy, targetNpc.z);
            selectionHighlightGroup.rotation.set(0, 0, 0);
            selBoxAura.visible = false;
            selWireMesh.visible = false;
            selCylAura.visible = true;
            selCylAura.scale.set(0.65, 2.0, 0.65);
            selCylAura.position.y = 1.0;
            selRingMesh.visible = true;
            selRingMesh.scale.setScalar(0.85 * pulse);
            selRingMesh.position.y = 0.08;
          }
        } else if (sel.type === 'player') {
          const targetP = s.players.find((p) => p.playerId === sel.id);
          if (
            targetP &&
            (targetP.activity !== 'inside_building' ||
              (targetP.activityTargetId === activeInteriorId &&
                isIndoorFloorVisible(activeViewedFloor, targetP.insideFloor ?? 0)))
          ) {
            const pIndoor =
              targetP.activity === 'inside_building' && targetP.activityTargetId
                ? buildingInteriorMap.get(targetP.activityTargetId)
                : undefined;
            const gy = pIndoor
              ? pIndoor.baseY +
                0.35 +
                getIndoorFloorOffsetY(activeViewedFloor, targetP.insideFloor ?? 0)
              : getTerrainHeightAt(targetP.x, targetP.z);
            showHighlight = true;
            selectionHighlightGroup.position.set(targetP.x, gy, targetP.z);
            selectionHighlightGroup.rotation.set(0, 0, 0);
            selBoxAura.visible = false;
            selWireMesh.visible = false;
            selCylAura.visible = true;
            selCylAura.scale.set(0.7, 2.0, 0.7);
            selCylAura.position.y = 1.0;
            selRingMesh.visible = true;
            selRingMesh.scale.setScalar(0.95 * pulse);
            selRingMesh.position.y = 0.08;
          }
        } else if (sel.type === 'bus') {
          const targetBus = s.buses.find((b) => b.id === sel.id);
          if (targetBus) {
            const cos = Math.cos(targetBus.angle);
            const sin = Math.sin(targetBus.angle);
            const gyC = getTerrainHeightAt(targetBus.x, targetBus.z);
            const gyF = getTerrainHeightAt(targetBus.x + cos * 3.6, targetBus.z + sin * 3.6);
            const gyR = getTerrainHeightAt(targetBus.x - cos * 3.6, targetBus.z - sin * 3.6);
            const roadY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
            showHighlight = true;
            selectionHighlightGroup.position.set(targetBus.x, roadY, targetBus.z);
            selectionHighlightGroup.rotation.set(0, -targetBus.angle, Math.atan2(gyF - gyR, 7.2), 'YXZ');
            selCylAura.visible = false;
            selRingMesh.visible = true;
            selRingMesh.scale.setScalar(6.5 * pulse);
            selRingMesh.position.y = 0.06;
            selBoxAura.visible = true;
            selWireMesh.visible = true;
            selBoxAura.scale.set(targetBus.length + 0.5, 3.25, targetBus.width + 0.5);
            selBoxAura.position.y = 1.62;
            selWireMesh.scale.set(targetBus.length + 0.6, 3.3, targetBus.width + 0.6);
            selWireMesh.position.y = 1.65;
          }
        } else if (sel.type === 'car') {
          const targetCar = s.cars.find((c) => c.id === sel.id);
          if (targetCar) {
            const cos = Math.cos(targetCar.angle);
            const sin = Math.sin(targetCar.angle);
            const gyC = getTerrainHeightAt(targetCar.x, targetCar.z);
            const gyF = getTerrainHeightAt(targetCar.x + cos * 1.5, targetCar.z + sin * 1.5);
            const gyR = getTerrainHeightAt(targetCar.x - cos * 1.5, targetCar.z - sin * 1.5);
            const roadY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
            showHighlight = true;
            selectionHighlightGroup.position.set(targetCar.x, roadY, targetCar.z);
            selectionHighlightGroup.rotation.set(0, -targetCar.angle, Math.atan2(gyF - gyR, 3.0), 'YXZ');
            selCylAura.visible = false;
            selRingMesh.visible = true;
            selRingMesh.scale.setScalar(2.6 * pulse);
            selRingMesh.position.y = 0.06;
            selBoxAura.visible = true;
            selWireMesh.visible = true;
            selBoxAura.scale.set(targetCar.length + 0.4, 1.75, targetCar.width + 0.4);
            selBoxAura.position.y = 0.88;
            selWireMesh.scale.set(targetCar.length + 0.48, 1.8, targetCar.width + 0.48);
            selWireMesh.position.y = 0.9;
          }
        } else if (sel.type === 'bike') {
          const targetBike = s.bikes.find((bk) => bk.id === sel.id);
          if (targetBike) {
            const cos = Math.cos(targetBike.angle);
            const sin = Math.sin(targetBike.angle);
            const gyC = getTerrainHeightAt(targetBike.x, targetBike.z);
            const gyF = getTerrainHeightAt(targetBike.x + cos * 0.58, targetBike.z + sin * 0.58);
            const gyR = getTerrainHeightAt(targetBike.x - cos * 0.58, targetBike.z - sin * 0.58);
            const roadY = Math.max(gyC, (gyF + gyR) * 0.5) + 0.045;
            showHighlight = true;
            selectionHighlightGroup.position.set(targetBike.x, roadY, targetBike.z);
            selectionHighlightGroup.rotation.set(0, -targetBike.angle, Math.atan2(gyF - gyR, 1.16), 'YXZ');
            selBoxAura.visible = false;
            selWireMesh.visible = false;
            selCylAura.visible = true;
            selCylAura.scale.set(0.95, 1.9, 0.95);
            selCylAura.position.y = 0.95;
            selRingMesh.visible = true;
            selRingMesh.scale.setScalar(1.1 * pulse);
            selRingMesh.position.y = 0.08;
          }
        } else if (sel.type === 'hitbox') {
          const hb = s.hitboxes.find((h) => h.id === sel.id);
          if (hb) {
            const gy = hb.kind === 'boat' ? -1.1 : getTerrainHeightAt(hb.x, hb.z);
            const rotY = hb.id.startsWith('build_') ? hb.angle : -hb.angle;
            showHighlight = true;
            selectionHighlightGroup.position.set(hb.x, gy, hb.z);
            selectionHighlightGroup.rotation.set(0, rotY, 0);
            if (hb.shape === 'circle') {
              const r = Math.max(1.0, hb.radius + 0.25);
              selBoxAura.visible = false;
              selWireMesh.visible = false;
              selCylAura.visible = true;
              selCylAura.scale.set(r, Math.max(1.1, hb.height), r);
              selCylAura.position.y = Math.max(0.55, hb.height * 0.5);
              selRingMesh.visible = true;
              selRingMesh.scale.setScalar(r * pulse);
              selRingMesh.position.y = 0.1;
            } else {
              const bw = Math.max(1.6, hb.halfW * 2 + 0.5);
              const bd = Math.max(1.6, hb.halfD * 2 + 0.5);
              const bh = Math.max(1.2, hb.height + 0.25);
              const ringR = Math.min(28, Math.hypot(hb.halfW, hb.halfD) + 0.6);
              selCylAura.visible = false;
              selRingMesh.visible = true;
              selRingMesh.scale.setScalar(ringR * pulse);
              selRingMesh.position.y = 0.1;
              selBoxAura.visible = true;
              selWireMesh.visible = true;
              selBoxAura.scale.set(bw, bh, bd);
              selBoxAura.position.y = bh * 0.5;
              selWireMesh.scale.set(bw + 0.1, bh + 0.08, bd + 0.1);
              selWireMesh.position.y = bh * 0.5;
            }
          }
        }
        selectionHighlightGroup.visible = showHighlight;
      }

      controls.update();
      shadowFrameCounter++;
      if (!isSoftwareGl && (shadowFrameCounter % 4 === 0 || builtChanged)) {
        renderer.shadowMap.needsUpdate = true;
      }
      renderer.render(scene, camera);

      const cw = container?.clientWidth || width;
      const ch = container?.clientHeight || height;
      const camDist = camera.position.distanceTo(controls.target);
      syncBubbleOverlays(camDist, cw, ch);
      syncPlayerOverlays(camDist, cw, ch);

      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.35) {
        hudSyncAccum = 0;
        onHudTickRef.current();
      }

      // High-frequency 20Hz player movement sync tick for smooth WebSocket multiplayer
      playerNetAccum += dt;
      if (playerNetAccum >= 0.05) {
        playerNetAccum = 0;
        if (inPlayMode) {
          onPlayerSyncTickRef.current?.();
        }
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    // Draw first frame immediately on mount so title screen shows live 3D diorama right away
    controls.update();
    renderer.render(scene, camera);
    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      clearPendingHold();
      if (meteorNoticeHideTimer) window.clearTimeout(meteorNoticeHideTimer);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      toonGradientMap.dispose();
      cartoonEdgeMat.dispose();
      cartoonHullMat.dispose();
      toonMatCache.forEach((m) => m.dispose());
      controls.dispose();
      for (const layer of starLayers) {
        layer.points.geometry.dispose();
        layer.material.dispose();
      }
      starTexture.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      Object.values(textures).forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [simRef]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        data-testid="campus-webgl-mount"
        className={`w-full h-full touch-none select-none ${
          buildTool || demolishMode
            ? 'cursor-crosshair'
            : moveMode
              ? 'cursor-move'
              : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Brief sky event notice: meteors are intentionally visible from any camera angle. */}
      <div
        ref={meteorNoticeRef}
        role="status"
        aria-live="polite"
        className="pointer-events-none absolute left-1/2 top-28 z-10 -translate-x-1/2 rounded-full border-2 border-[#FFE45E] bg-[#072B52]/90 px-3.5 py-1.5 text-center text-xs font-extrabold text-white opacity-0 shadow-[0_3px_0_rgba(0,21,46,0.35)] transition-opacity duration-500 sm:text-sm"
      />

      {/* Projected 3D-to-Screen Play Mode Badges & Special Human Chat Bubbles */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-10">
        {Array.from({ length: MAX_PLAYER_OVERLAYS }).map((_, idx) => (
          <button
            key={`pl_${idx}`}
            ref={(el) => {
              playerDomRefs.current[idx] = el;
            }}
            type="button"
            style={{ left: 0, top: 0, opacity: 0, pointerEvents: 'none' }}
            onClick={(e) => {
              const pid = e.currentTarget.dataset.playerId;
              if (pid) onSelectEntity({ type: 'player', id: pid });
            }}
            aria-label="Inspect human player avatar"
            className="absolute flex flex-col items-center gap-1 cursor-pointer"
          >
            <div
              data-p-chat=""
              style={{ display: 'none' }}
              className="max-w-[215px] px-3 py-1.5 rounded-2xl bg-white text-[#072B52] border-[2.5px] border-[#003E7E] shadow-[0_3px_0_rgba(0,62,126,0.3)] text-xs font-extrabold leading-snug text-center break-words"
            />
            <div
              data-p-badge=""
              className="px-2.5 py-0.5 rounded-full border-2 border-[#003E7E] text-[11px] font-display font-bold text-white shadow-[0_2px_0_rgba(0,56,112,0.4)] whitespace-nowrap"
            />
          </button>
        ))}

        {/* Projected 3D-to-Screen NPC Thought & Speech Bubbles */}
        {Array.from({ length: MAX_THOUGHT_SPEECH_BUBBLES }).map((_, idx) => (
          <button
            key={`ts_${idx}`}
            ref={(el) => {
              bubbleDomRefs.current[idx] = el;
            }}
            type="button"
            style={{ left: 0, top: 0, pointerEvents: 'none' }}
            onClick={(e) => {
              const npcId = e.currentTarget.dataset.npcId;
              if (!npcId) return;
              const npc = simRef.current.npcs.find((n) => n.id === npcId);
              if (playModeActive && window.innerWidth < 640 && npc && onPlayWorldClickRef.current) {
                onPlayWorldClickRef.current({
                  kind: 'entity',
                  button: 'right',
                  ref: { type: 'npc', id: npc.id },
                  worldX: npc.x,
                  worldZ: npc.z,
                  screenX: e.clientX,
                  screenY: e.clientY,
                  doubleClick: false,
                });
                return;
              }
              onSelectEntity({ type: 'npc', id: npcId });
            }}
            aria-label="Inspect citizen bubble"
            className="absolute max-w-[240px] cursor-pointer group"
          >
            <div
              data-b-anim=""
              style={{
                opacity: 0,
                transform: 'translateY(12px) scale(0.55)',
                transition:
                  'opacity 320ms ease, transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
              className="flex flex-col items-center will-change-[opacity,transform]"
            >
              <div
                data-b-box=""
                className="px-3 py-1.5 border-[2.5px] text-center transition-colors"
              >
                <div data-b-no="" className="text-[11px] font-extrabold leading-tight" />
                <div data-b-en="" className="text-[10px] font-bold leading-tight italic mt-0.5" />
              </div>

              {/* Speech bubble comic pointer */}
              <div
                data-tail="speech"
                style={{ display: 'none' }}
                className="-mt-[5px] w-2.5 h-2.5 rotate-45 border-r-[2.5px] border-b-[2.5px]"
              />

              {/* Thought bubble soft cloud dots */}
              <div
                data-tail="thought"
                style={{ display: 'none' }}
                className="flex flex-col items-center gap-0.5 mt-0.5"
              >
                <span className="w-2.5 h-2.5 rounded-full border" />
                <span className="w-1.5 h-1.5 rounded-full border" />
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
