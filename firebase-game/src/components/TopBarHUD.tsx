import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Coffee,
  Crown,
  Eye,
  EyeOff,
  Gamepad2,
  LogIn,
  LogOut,
  Pause,
  Pencil,
  Play,
  Radio,
  Search,
  Shield,
  Shirt,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  Zap,
} from 'lucide-react';
import { DEFAULT_PLAYER_NEEDS } from '../sim/campusEngine';
import { floorCode, type BuildingInteriorSpec } from '../sim/interiorCatalog';
import type { HumanPlayerState, PlayerActivityState, WeatherType } from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarHUDProps {
  simTimeLabel: string;
  liveTimeLabel?: string;
  liveIsNight?: boolean;
  dayCount: number;
  weather: WeatherType;
  onSelectWeather: (w: WeatherType) => void;
  alesundLiveWeather?: boolean;
  onToggleAlesundLive?: () => void;
  alesundTempC?: number | null;
  alesundCondition?: string | null;
  timeScale: number;
  onChangeTimeScale: (scale: number) => void;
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

function describePlayerActivity(activity: PlayerActivityState): string {
  switch (activity) {
    case 'arriving_car':
      return '🚗 Arriving at Ankeret...';
    case 'driving_car':
      return '🚘 Driving Car';
    case 'riding_bus':
      return '🚌 Riding Bus';
    case 'riding_bike':
      return '🚲 Cycling Loop';
    case 'inside_building':
      return '🏛️ Indoors';
    case 'using_vending':
      return '🍫 Vending';
    case 'drinking_coffee':
      return '☕ Coffee';
    case 'eating_dumpling':
      return '🥟 Eating Dumpling';
    case 'sitting':
      return '🪑 Relaxing';
    case 'playing_ping_pong':
      return '🏓 Ping-Pong';
    default:
      return '✨ Exploring';
  }
}

export const TopBarHUD: React.FC<TopBarHUDProps> = ({
  simTimeLabel,
  liveTimeLabel,
  liveIsNight = false,
  dayCount,
  weather,
  onSelectWeather,
  alesundLiveWeather = false,
  onToggleAlesundLive,
  alesundTempC = null,
  alesundCondition = null,
  timeScale,
  onChangeTimeScale,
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
  const weatherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (weatherMenuOpen && weatherRef.current && target && !weatherRef.current.contains(target)) {
        setWeatherMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [weatherMenuOpen]);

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
        className="cp-card relative pointer-events-auto flex flex-col items-start gap-1.5 rounded-3xl px-3 py-2 text-[#072B52] max-w-[49vw]"
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            data-testid="hud-day-time"
            className="font-display font-mono-tabular px-2 py-0.5 rounded-full bg-[#0077DB] text-white border-2 border-[#003E7E] text-[11px] font-bold whitespace-nowrap shadow-[inset_0_1.5px_0_rgba(255,255,255,0.4)]"
          >
            Day {dayCount} · {simTimeLabel}
          </span>

          {liveTimeLabel && (
            <span
              data-testid="hud-live-sky-time"
              className="font-display font-mono-tabular px-2 py-0.5 rounded-full bg-[#071a2f]/80 text-[#bfe8ff] border border-[#2b5275] text-[10px] font-bold whitespace-nowrap"
              title="Real local time in Ålesund; the sky and stars follow this clock"
            >
              Live {liveTimeLabel}
            </span>
          )}

          <button
            type="button"
            onClick={() => setWeatherMenuOpen((o) => !o)}
            aria-label={`Weather: ${displayWeather.label}. Click to change weather`}
            aria-expanded={weatherMenuOpen}
            className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold transition-all cursor-pointer whitespace-nowrap ${
              weatherMenuOpen ? 'cp-btn-blue' : 'cp-btn-ice'
            }`}
          >
            <span>{displayWeather.emoji}</span>
            <span className="hidden sm:inline">{displayWeather.label}</span>
            {alesundLiveWeather && alesundTempC !== null && (
              <span className="font-mono-tabular text-[10px] opacity-90">
                {Math.round(alesundTempC)}°C
              </span>
            )}
            <ChevronDown className="w-3 h-3 opacity-80" />
          </button>

          <div
            role="group"
            aria-label="Time controls"
            className="flex items-center gap-0.5 rounded-full bg-[#CBEBFF] border-2 border-[#004A94] p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeTimeScale(timeScale === 0 ? 1 : 0)}
              aria-label={timeScale === 0 ? 'Resume simulation' : 'Pause simulation'}
              className={`p-1 rounded-full transition-colors cursor-pointer ${
                timeScale === 0 ? 'cp-btn-red' : 'hover:bg-white/75 text-[#072B52]'
              }`}
            >
              {timeScale === 0 ? (
                <Play className="w-3 h-3 fill-current" />
              ) : (
                <Pause className="w-3 h-3" />
              )}
            </button>
            {[1, 2, 4].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onChangeTimeScale(spd)}
                aria-label={`Set simulation speed ${spd}x`}
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  timeScale === spd
                    ? 'cp-btn-yellow'
                    : 'text-[#072B52] hover:bg-white/70'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Play Mode Compact Student Badge, Needs & Indoor Floor Switcher */}
        {playModeActive && localPlayer && (
          <div className="flex items-center gap-2 flex-wrap border-t-2 border-[#004A94]/15 pt-1.5 w-full">
            <div className="flex items-center gap-1.5">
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
              <span className={`text-[10px] font-extrabold ${themeTokens.inkMuted} whitespace-nowrap`}>
                {localPlayer.activity === 'inside_building' && insideBuildingSpec
                  ? `${insideBuildingSpec.title} · ${floorCode(localPlayer.insideFloor ?? 0)}`
                  : describePlayerActivity(localPlayer.activity)}
              </span>
            </div>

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
              <div aria-label="Character needs" className="flex items-center gap-1.5 flex-wrap">
                {needMeters.map((m) => {
                  const Icon = m.icon;
                  const low = m.val < 28;
                  return (
                    <div
                      key={m.key}
                      className="flex items-center gap-0.5"
                      title={`${m.label}: ${Math.round(m.val)}%`}
                    >
                      <Icon className={`w-3 h-3 ${low ? 'text-rose-600' : 'text-[#005BB5]'}`} />
                      <div className="w-8 h-2 rounded-full bg-[#B5DCFA] border border-[#004A94]/60 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(8, Math.min(100, Math.round(m.val)))}%`,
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
        className="cp-dock-bar pointer-events-auto flex items-center gap-1 flex-wrap justify-end rounded-full px-2 py-1.5 max-w-[56vw]"
      >
        {playModeActive && localPlayer ? (
          <>
            <button
              type="button"
              onClick={onEditCharacter}
              aria-label="Edit character"
              title="Edit character"
              className="cp-btn-ice flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3 h-3" />
              <span className="hidden xl:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={onOpenWardrobe}
              aria-label="Open campus outfits"
              title="Campus outfits"
              className="cp-btn-ice flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Shirt className="w-3 h-3" />
              <span className="hidden xl:inline">Outfits</span>
            </button>

            <button
              type="button"
              onClick={onOpenFriends}
              aria-label="Open campus friends and inbox"
              title="Friends & inbox"
              className="cp-btn-ice relative flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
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
              <span>{localPlayer.godModeActive ? 'Leave Body' : 'Free Mode'}</span>
            </button>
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
              <span>{localPlayer ? `Play ${playerFirstName}` : 'Play Mode'}</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onToggleStories}
          aria-label="Toggle campus journal and guestbook"
          aria-pressed={storiesOpen}
          title="Campus Journal & Guestbook"
          className={`flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-extrabold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            storiesOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Journal</span>
        </button>

        <PWAInstallButton themeTokens={themeTokens} />

        {isAdmin && onOpenAdminPanel && (
          <button
            type="button"
            onClick={onOpenAdminPanel}
            aria-label="Open Admin Control Center"
            title="Admin Control Center"
            className="cp-btn-yellow flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0"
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
            className="cp-btn-ice flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0"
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
            className="cp-btn-ice flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0"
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
          className="cp-btn-ice flex items-center justify-center p-1.5 rounded-full cursor-pointer shrink-0"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
