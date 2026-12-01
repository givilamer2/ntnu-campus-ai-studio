import React, { useEffect, useRef, useState } from 'react';
import {
  Armchair,
  Bike,
  BookOpen,
  Building2,
  Bus,
  Car,
  ChevronDown,
  CircleDot,
  Coffee,
  Crown,
  Eye,
  EyeOff,
  Gamepad2,
  LogIn,
  LogOut,
  MoreHorizontal,
  Pencil,
  Radio,
  Search,
  Shield,
  Shirt,
  ShoppingBag,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { DEFAULT_PLAYER_NEEDS } from '../sim/campusEngine';
import { floorCode, type BuildingInteriorSpec } from '../sim/interiorCatalog';
import type { HumanPlayerState, PlayerActivityState, WeatherType } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface TopBarHUDProps {
  liveTimeLabel: string;
  liveDateLabel: string;
  liveIsNight?: boolean;
  weather: WeatherType;
  onSelectWeather: (w: WeatherType) => void;
  alesundLiveWeather?: boolean;
  onToggleAlesundLive?: () => void;
  alesundTempC?: number | null;
  alesundCondition?: string | null;
  playModeActive: boolean;
  localPlayer: HumanPlayerState | null;
  insideBuildingSpec: BuildingInteriorSpec | null;
  socialBadgeCount: number;
  feedbackBanner: string | null;
  onResumePlayOrCreate: () => void;
  onLeaveBodyOrCreator: () => void;
  onEditCharacter: () => void;
  onOpenWardrobe: () => void;
  onOpenFriends: () => void;
  onChangeFloor: (floor: number) => void;
  onExitBuilding: () => void;
  storiesOpen: boolean;
  onToggleStories: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  zenMode: boolean;
  onToggleZen: () => void;
  isAdmin?: boolean;
  userDisplayName: string | null;
  onOpenAuthModal: () => void;
  onOpenAdminPanel?: () => void;
  themeTokens: CampusThemeTokens;
}

const WEATHERS: { id: WeatherType; label: string; emoji: string }[] = [
  { id: 'sun', label: 'Sunny', emoji: '☀️' },
  { id: 'breeze', label: 'Breeze', emoji: '🍃' },
  { id: 'overcast', label: 'Mist', emoji: '☁️' },
  { id: 'golden', label: 'Golden', emoji: '🌅' },
  { id: 'rain', label: 'Rain', emoji: '🌧️' },
  { id: 'snow', label: 'Snow', emoji: '❄️' },
  { id: 'aurora', label: 'Aurora', emoji: '🌌' },
];

function describePlayerActivity(activity: PlayerActivityState): {
  label: string;
  icon: LucideIcon;
} {
  switch (activity) {
    case 'arriving_car':
      return { label: 'Arriving at Ankeret...', icon: Car };
    case 'driving_car':
      return { label: 'Driving Car', icon: Car };
    case 'riding_bus':
      return { label: 'Riding Bus', icon: Bus };
    case 'riding_bike':
      return { label: 'Cycling Loop', icon: Bike };
    case 'inside_building':
      return { label: 'Indoors', icon: Building2 };
    case 'using_vending':
      return { label: 'Vending', icon: ShoppingBag };
    case 'drinking_coffee':
      return { label: 'Coffee', icon: Coffee };
    case 'eating_dumpling':
      return { label: 'Eating Dumpling', icon: Utensils };
    case 'sitting':
      return { label: 'Relaxing', icon: Armchair };
    case 'playing_ping_pong':
      return { label: 'Ping-Pong', icon: CircleDot };
    default:
      return { label: 'Exploring', icon: Sparkles };
  }
}

export const TopBarHUD: React.FC<TopBarHUDProps> = ({
  liveTimeLabel,
  liveDateLabel,
  liveIsNight = false,
  weather,
  onSelectWeather,
  alesundLiveWeather = false,
  onToggleAlesundLive,
  alesundTempC = null,
  alesundCondition = null,
  playModeActive,
  localPlayer,
  insideBuildingSpec,
  socialBadgeCount,
  feedbackBanner,
  onResumePlayOrCreate,
  onLeaveBodyOrCreator,
  onEditCharacter,
  onOpenWardrobe,
  onOpenFriends,
  onChangeFloor,
  onExitBuilding,
  storiesOpen,
  onToggleStories,
  searchOpen,
  onToggleSearch,
  zenMode,
  onToggleZen,
  isAdmin = false,
  userDisplayName,
  onOpenAuthModal,
  onOpenAdminPanel,
  themeTokens,
}) => {
  const [weatherMenuOpen, setWeatherMenuOpen] = useState(false);
  const [mobileStatsOpen, setMobileStatsOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const weatherRef = useRef<HTMLDivElement | null>(null);
  const mobileActionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (weatherMenuOpen && weatherRef.current && target && !weatherRef.current.contains(target)) {
        setWeatherMenuOpen(false);
      }
      if (mobileActionsOpen && mobileActionsRef.current && target && !mobileActionsRef.current.contains(target)) {
        setMobileActionsOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [weatherMenuOpen, mobileActionsOpen]);

  if (zenMode) {
    return (
      <div className="fixed top-3 right-3 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={onToggleZen}
          aria-label="Show game interface"
          className="cp-btn-blue flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-bold cursor-pointer whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Show HUD [H]</span>
        </button>
      </div>
    );
  }

  const currentWeather = WEATHERS.find((w) => w.id === weather) || WEATHERS[0];
  const displayWeather =
    weather === 'sun' && liveIsNight
      ? { ...currentWeather, label: 'Clear night', emoji: '🌙' }
      : currentWeather;
  const playerFirstName = localPlayer ? localPlayer.name.split(' ')[0] : '';
  const playerActivity = localPlayer
    ? localPlayer.activity === 'inside_building' && insideBuildingSpec
      ? {
          label: `${insideBuildingSpec.title} · ${floorCode(localPlayer.insideFloor ?? 0)}`,
          icon: Building2,
        }
      : describePlayerActivity(localPlayer.activity)
    : null;
  const PlayerActivityIcon = playerActivity?.icon;
  const needs = localPlayer?.needs || DEFAULT_PLAYER_NEEDS;
  const needMeters = [
    { key: 'hunger', label: 'Hunger', val: needs.hunger, color: '#ff8a1f', icon: Utensils },
    { key: 'energy', label: 'Energy', val: needs.energy, color: '#22c55e', icon: Zap },
    { key: 'caffeine', label: 'Coffee', val: needs.caffeine, color: '#facc15', icon: Coffee },
    { key: 'social', label: 'Social', val: needs.social, color: '#f472b6', icon: Users },
    { key: 'fun', label: 'Fun', val: needs.fun, color: '#38bdf8', icon: Sparkles },
  ];

  const inSetupCabin =
    playModeActive &&
    localPlayer?.activity === 'inside_building' &&
    localPlayer.activityTargetId === 'bldg_setup_cabin';

  return (
    <div className="fixed top-3 left-3 right-3 z-20 pointer-events-none flex items-start justify-between gap-2">
      {/* TOP-LEFT CLUB PENGUIN STATUS BADGE: Clock + Weather + Speed + Student Needs */}
      <div
        data-testid="top-left-bar"
        ref={weatherRef}
        className={`cp-card relative pointer-events-auto flex flex-col items-start gap-1 rounded-3xl px-2.5 py-1.5 text-[#072B52] max-w-[49vw] sm:gap-1.5 sm:px-3 sm:py-2 ${playModeActive && localPlayer ? 'w-auto sm:w-[28rem]' : ''}`}
      >
        <div className="flex w-full flex-nowrap items-center gap-1.5">
          <span
            data-testid="hud-day-time"
            className="flex h-8 shrink-0 items-center rounded-full border-2 border-[#003E7E] bg-[#0077DB] px-1.5 text-[9px] font-bold font-mono-tabular text-white whitespace-nowrap shadow-[inset_0_1.5px_0_rgba(255,255,255,0.4)] sm:h-auto sm:px-2 sm:text-[11px]"
            title="Real local date and time in Ålesund; the sky and stars follow this clock"
          >
            {liveDateLabel} · {liveTimeLabel}
          </span>

          <button
            type="button"
            onClick={() => setWeatherMenuOpen((o) => !o)}
            aria-label={`Weather: ${displayWeather.label}. Click to change weather`}
            aria-expanded={weatherMenuOpen}
            className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-extrabold transition-all cursor-pointer whitespace-nowrap sm:h-auto sm:px-2.5 ${
              weatherMenuOpen ? 'cp-btn-blue' : 'cp-btn-ice'
            }`}
          >
            <span aria-hidden="true">{displayWeather.emoji}</span>
            <span className="hidden sm:inline">{displayWeather.label}</span>
            {alesundLiveWeather && alesundTempC !== null && (
              <span className="font-mono-tabular text-[10px] opacity-90">
                {Math.round(alesundTempC)}°C
              </span>
            )}
            <ChevronDown className="hidden h-3 w-3 opacity-80 sm:block" />
          </button>
        </div>

        {/* Play Mode Compact Student Badge, Needs & Indoor Floor Switcher */}
        {playModeActive && localPlayer && (
          <div className="flex items-center gap-2 flex-wrap border-t-2 border-[#004A94]/15 pt-1.5 w-full">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span
                className="w-6 h-6 rounded-full border-2 border-[#003E7E] flex items-center justify-center shrink-0 relative overflow-hidden shadow-sm"
                style={{ backgroundColor: localPlayer.appearance.jacketColor }}
                aria-hidden="true"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-[#003E7E]/50"
                  style={{ backgroundColor: localPlayer.appearance.skinColor }}
                />
              </span>
              <span className="font-display text-xs font-bold whitespace-nowrap">
                {playerFirstName}
              </span>
              {localPlayer.godModeActive && (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full cp-btn-yellow text-[10px] font-black whitespace-nowrap">
                  <Crown className="w-2.5 h-2.5" />
                  God
                </span>
              )}
              {PlayerActivityIcon && (
                <PlayerActivityIcon
                  className="hidden h-3.5 w-3.5 shrink-0 text-[#005BB5] sm:block"
                  aria-hidden="true"
                />
              )}
              <span
                title={playerActivity?.label}
                className={`hidden min-w-0 truncate text-[11px] font-extrabold sm:inline ${themeTokens.inkMuted}`}
              >
                {playerActivity?.label}
              </span>
            </div>

            {!inSetupCabin && (
              <button
                type="button"
                onClick={() => setMobileStatsOpen((open) => !open)}
                aria-label="Toggle character needs"
                aria-expanded={mobileStatsOpen}
                className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[#004A94] bg-[#D6EEFF] p-0 text-[#072B52] sm:hidden"
              >
                <ChevronDown
                  className={`h-3 w-3 transition-transform ${mobileStatsOpen ? 'rotate-180' : ''}`}
                />
              </button>
            )}

            {inSetupCabin ? (
              <div className="flex items-center gap-1 text-[10px] font-extrabold whitespace-nowrap">
                <span
                  className={`px-2 py-0.5 rounded-full border-2 ${
                    localPlayer.hasConfiguredLooks
                      ? 'bg-emerald-400 text-[#072B52] border-emerald-800'
                      : 'bg-white border-[#004A94]'
                  }`}
                >
                  {localPlayer.hasConfiguredLooks ? '✓' : '1.'} Mirror
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border-2 ${
                    localPlayer.hasConfiguredDiary
                      ? 'bg-emerald-400 text-[#072B52] border-emerald-800'
                      : 'bg-white border-[#004A94]'
                  }`}
                >
                  {localPlayer.hasConfiguredDiary ? '✓' : '2.'} Diary
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border-2 ${
                    localPlayer.hasConfiguredLooks && localPlayer.hasConfiguredDiary
                      ? 'bg-emerald-500 text-white border-emerald-900'
                      : 'bg-white/70 border-[#004A94]/50 opacity-70'
                  }`}
                >
                  {localPlayer.hasConfiguredLooks && localPlayer.hasConfiguredDiary
                    ? '✓ Green Door!'
                    : '3. Green Door'}
                </span>
              </div>
            ) : (
              <div
                aria-label="Character needs"
                className={`${mobileStatsOpen ? 'grid' : 'hidden'} w-full grid-cols-5 gap-1.5 border-t border-[#004A94]/15 pt-1.5 sm:grid sm:gap-2`}
              >
                {needMeters.map((m) => {
                  const Icon = m.icon;
                  const pct = Math.round(m.val);
                  const low = m.val < 28;
                  return (
                    <div
                      key={m.key}
                      className="flex min-w-0 flex-col gap-1"
                      title={`${m.label}: ${pct}%`}
                      aria-label={`${m.label}: ${pct}%`}
                    >
                      <div className="flex min-w-0 items-center justify-center gap-1 lg:justify-between">
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${low ? 'text-rose-600' : 'text-[#005BB5]'}`}
                          strokeWidth={2.5}
                          aria-hidden="true"
                        />
                        <span className="hidden truncate text-[9px] font-extrabold uppercase tracking-wide text-[#0b5a86]/80 lg:inline">
                          {m.label}
                        </span>
                        <span
                          className={`hidden font-mono-tabular text-[9px] font-extrabold lg:inline ${
                            low ? 'text-rose-600' : 'text-[#0b5a86]/70'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#004A94]/50 bg-[#B5DCFA] sm:h-2.5">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(8, Math.min(100, pct))}%`,
                            backgroundColor: low ? '#ef4444' : m.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {localPlayer.activity === 'inside_building' && insideBuildingSpec && (
              <div className="flex items-center gap-1 flex-wrap">
                {insideBuildingSpec.availableFloors.length > 1 &&
                  insideBuildingSpec.availableFloors.map((f) => {
                    const code = floorCode(f);
                    const active = (localPlayer.insideFloor ?? 0) === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        data-testid={`play-floor-${code}`}
                        onClick={() => onChangeFloor(f)}
                        aria-label={`Go to floor ${code}`}
                        aria-pressed={active}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold cursor-pointer transition-all ${
                          active ? 'cp-btn-yellow' : 'cp-btn-ice'
                        }`}
                      >
                        {code}
                      </button>
                    );
                  })}
                {!inSetupCabin && (
                  <button
                    type="button"
                    onClick={onExitBuilding}
                    aria-label="Exit building outdoors"
                    className="cp-btn-red flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-2.5 h-2.5" />
                    <span>Exit</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {feedbackBanner && (
          <div
            role="status"
            className="text-[11px] font-extrabold text-[#005BB5] bg-[#D9F1FF] border border-[#005BB5]/30 rounded-xl px-2 py-0.5 w-full truncate"
          >
            {feedbackBanner}
          </div>
        )}

        {weatherMenuOpen && (
          <div
            role="menu"
            aria-label="Choose campus weather"
            className="cp-card absolute left-0 top-full mt-2 w-52 rounded-3xl p-2 space-y-1 z-30"
          >
            {onToggleAlesundLive && (
              <button
                type="button"
                onClick={onToggleAlesundLive}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-2xl text-[11px] font-extrabold transition-all cursor-pointer mb-1 ${
                  alesundLiveWeather ? 'cp-btn-yellow' : 'cp-btn-ice'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Radio className="w-3 h-3" />
                  <span>Live Ålesund</span>
                </span>
                {alesundTempC !== null ? (
                  <span className="font-mono-tabular">{Math.round(alesundTempC)}°C</span>
                ) : (
                  <span className="text-[10px]">{alesundLiveWeather ? 'ON' : 'OFF'}</span>
                )}
              </button>
            )}
            {alesundLiveWeather && alesundCondition && (
              <div className={`px-2 pb-1 text-[10px] font-extrabold ${themeTokens.inkMuted}`}>
                Ålesund now: {alesundCondition}
              </div>
            )}

            {WEATHERS.map((w) => (
              <button
                key={w.id}
                type="button"
                role="menuitemradio"
                aria-checked={weather === w.id}
                onClick={() => {
                  onSelectWeather(w.id);
                  setWeatherMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-2xl text-xs font-extrabold transition-all cursor-pointer ${
                  weather === w.id ? 'cp-btn-blue' : 'hover:bg-[#D6EEFF] text-[#072B52]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{w.emoji}</span>
                  <span>{w.label}</span>
                </span>
                {weather === w.id && <span className="text-[10px]">●</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TOP-RIGHT CLUB PENGUIN ACTION BAR (Zero 1st-Person POV buttons!) */}
      <div
        data-testid="top-right-bar"
        role="group"
        aria-label="Campus actions and utilities"
        className="cp-dock-bar pointer-events-auto flex max-w-[60vw] flex-wrap items-center justify-center gap-0 rounded-[1.75rem] px-1 py-1.5 sm:gap-1 sm:justify-end sm:rounded-full sm:px-2"
      >
        {playModeActive && localPlayer ? (
          <>
            <button
              type="button"
              onClick={onEditCharacter}
              aria-label="Edit character"
              title="Edit character"
              className="cp-btn-ice hidden items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap sm:flex"
            >
              <Pencil className="w-3 h-3" />
              <span className="hidden xl:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={onOpenWardrobe}
              aria-label="Open campus outfits"
              title="Campus outfits"
              className="cp-btn-ice hidden items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap sm:flex"
            >
              <Shirt className="w-3 h-3" />
              <span className="hidden xl:inline">Outfits</span>
            </button>

            <button
              type="button"
              onClick={onOpenFriends}
              aria-label="Open campus friends and inbox"
              title="Friends & inbox"
              className="cp-btn-ice relative hidden items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap sm:flex"
            >
              <Users className="w-3 h-3" />
              <span className="hidden xl:inline">Friends</span>
              {socialBadgeCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-[#E02438] text-white text-[9px] font-black flex items-center justify-center border border-white">
                  {socialBadgeCount > 9 ? '9+' : socialBadgeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onLeaveBodyOrCreator}
              aria-label={localPlayer.godModeActive ? 'Leave mortal body into Free Mode' : 'Switch to Free Mode'}
              className="cp-btn-red flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-display font-bold cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden sm:inline">{localPlayer.godModeActive ? 'Leave Body' : 'Free Mode'}</span>
            </button>

            <div ref={mobileActionsRef} className="relative sm:hidden">
              <button
                type="button"
                onClick={() => setMobileActionsOpen((open) => !open)}
                aria-label="More campus actions"
                aria-expanded={mobileActionsOpen}
                className={`flex items-center justify-center rounded-full p-2 transition-all ${
                  mobileActionsOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
                }`}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
              {mobileActionsOpen && (
                <div className="cp-card absolute right-0 top-full z-30 mt-2 w-44 rounded-2xl p-1.5 text-[#072B52]">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onEditCharacter();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit character
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onOpenWardrobe();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <Shirt className="h-3.5 w-3.5" />
                    Campus outfits
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onOpenFriends();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Friends & inbox
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onToggleStories();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Journal & guestbook
                  </button>
                  {isAdmin && onOpenAdminPanel && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileActionsOpen(false);
                        onOpenAdminPanel();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      Admin control
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onOpenAuthModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    {userDisplayName ? <UserCheck className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />}
                    {userDisplayName ? 'Account' : 'Sign in'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onToggleZen();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide HUD
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleSearch}
              aria-label="Search people"
              aria-pressed={searchOpen}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                searchOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={onResumePlayOrCreate}
              aria-label={localPlayer ? `Play as ${localPlayer.name}` : 'Enter Play Mode'}
              className="cp-btn-yellow flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-display font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{localPlayer ? `Play ${playerFirstName}` : 'Play Mode'}</span>
              <span className="sm:hidden">Play</span>
            </button>

            <div ref={mobileActionsRef} className="relative sm:hidden">
              <button
                type="button"
                onClick={() => setMobileActionsOpen((open) => !open)}
                aria-label="More campus actions"
                aria-expanded={mobileActionsOpen}
                className={`flex items-center justify-center rounded-full p-2 transition-all ${
                  mobileActionsOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
                }`}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
              {mobileActionsOpen && (
                <div className="cp-card absolute right-0 top-full z-30 mt-2 w-44 rounded-2xl p-1.5 text-[#072B52]">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onToggleStories();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Journal & guestbook
                  </button>
                  {isAdmin && onOpenAdminPanel && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileActionsOpen(false);
                        onOpenAdminPanel();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      Admin control
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onOpenAuthModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    {userDisplayName ? <UserCheck className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />}
                    {userDisplayName ? 'Account' : 'Sign in'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      onToggleZen();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] font-extrabold hover:bg-[#D6EEFF]"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide HUD
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onToggleStories}
          aria-label="Toggle campus journal and guestbook"
          aria-pressed={storiesOpen}
          title="Campus Journal & Guestbook"
          className={`hidden items-center gap-1 px-2 py-1 rounded-full text-[11px] font-extrabold transition-all cursor-pointer whitespace-nowrap shrink-0 sm:flex ${
            storiesOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Journal</span>
        </button>

        {isAdmin && onOpenAdminPanel && (
          <button
            type="button"
            onClick={onOpenAdminPanel}
            aria-label="Open Admin Control Center"
            title="Admin Control Center"
            className="cp-btn-yellow hidden items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 sm:flex"
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Admin</span>
          </button>
        )}

        {userDisplayName ? (
          <button
            type="button"
            onClick={onOpenAuthModal}
            aria-label={`Account: ${userDisplayName}`}
            className="cp-btn-ice hidden items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 sm:flex"
          >
            <UserCheck className="w-3 h-3 text-[#0074D9]" />
            <span className="max-w-[72px] truncate hidden sm:inline">{userDisplayName}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            aria-label="Sign in or create account"
            title="Sign in or create account"
            className="cp-btn-ice hidden items-center gap-1 px-2 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 sm:flex"
          >
            <LogIn className="w-3.5 h-3.5 text-[#0074D9]" />
            <span className="hidden 2xl:inline">Sign In</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleZen}
          aria-label="Hide HUD"
          title="Hide HUD [H]"
          className="cp-btn-ice hidden items-center justify-center p-1.5 rounded-full cursor-pointer shrink-0 sm:flex"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
