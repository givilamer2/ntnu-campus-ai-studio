import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Coffee,
  Compass,
  Crown,
  Eye,
  EyeOff,
  Gamepad2,
  LogIn,
  LogOut,
  MousePointer,
  MousePointerClick,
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
  Video,
  Zap,
} from 'lucide-react';
import { DEFAULT_PLAYER_NEEDS } from '../sim/campusEngine';
import { floorCode, type BuildingInteriorSpec } from '../sim/interiorCatalog';
import type { HumanPlayerState, PlayerActivityState, WeatherType } from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarHUDProps {
  simTimeLabel: string;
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
  firstPersonMode: boolean;
  pointerCaptureWanted: boolean;
  pointerLocked: boolean;
  insideBuildingSpec: BuildingInteriorSpec | null;
  socialBadgeCount: number;
  feedbackBanner: string | null;
  onResumePlayOrCreate: () => void;
  onLeaveBodyOrCreator: () => void;
  onToggleFirstPerson: () => void;
  onTogglePointerCapture: () => void;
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
  firstPersonMode,
  pointerCaptureWanted,
  pointerLocked,
  insideBuildingSpec,
  socialBadgeCount,
  feedbackBanner,
  onResumePlayOrCreate,
  onLeaveBodyOrCreator,
  onToggleFirstPerson,
  onTogglePointerCapture,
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
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.ink} ${themeTokens.shadow} ${themeTokens.surfaceHover} text-xs font-extrabold active:translate-y-[1px] transition-all cursor-pointer whitespace-nowrap`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>UI [H]</span>
        </button>
      </div>
    );
  }

  const currentWeather = WEATHERS.find((w) => w.id === weather) || WEATHERS[0];
  const playerFirstName = localPlayer ? localPlayer.name.split(' ')[0] : '';
  const needs = localPlayer?.needs || DEFAULT_PLAYER_NEEDS;
  const needMeters = [
    { key: 'hunger', label: 'Hunger', val: needs.hunger, color: '#f97316', icon: Utensils },
    { key: 'energy', label: 'Energy', val: needs.energy, color: '#22c55e', icon: Zap },
    { key: 'caffeine', label: 'Coffee', val: needs.caffeine, color: '#eab308', icon: Coffee },
    { key: 'social', label: 'Social', val: needs.social, color: '#ec4899', icon: Users },
    { key: 'fun', label: 'Fun', val: needs.fun, color: '#3b82f6', icon: Sparkles },
  ];

  const inSetupCabin =
    playModeActive &&
    localPlayer?.activity === 'inside_building' &&
    localPlayer.activityTargetId === 'bldg_setup_cabin';

  return (
    <div className="fixed top-3 left-3 right-3 z-20 pointer-events-none flex items-start justify-between gap-2">
      {/* BAR 1 — TOP-LEFT: Day & Time + Weather + Speed + Player Status & Needs + Floor Switcher */}
      <div
        data-testid="top-left-bar"
        ref={weatherRef}
        className={`relative pointer-events-auto flex flex-col items-start gap-1.5 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-2.5 py-1.5 max-w-[48vw]`}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            data-testid="hud-day-time"
            className={`font-mono-tabular px-1 text-[11px] font-extrabold ${themeTokens.accentPrimaryText} whitespace-nowrap`}
          >
            Day {dayCount} · {simTimeLabel}
          </span>

          <div className={`h-4 w-px ${themeTokens.divider}`} aria-hidden="true" />

          <button
            type="button"
            onClick={() => setWeatherMenuOpen((o) => !o)}
            aria-label={`Weather: ${currentWeather.label}. Click to change weather`}
            aria-expanded={weatherMenuOpen}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
              weatherMenuOpen
                ? themeTokens.accentSecondary
                : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
            }`}
          >
            <span>{currentWeather.emoji}</span>
            <span className="hidden sm:inline">{currentWeather.label}</span>
            {alesundLiveWeather && alesundTempC !== null && (
              <span className="font-mono-tabular text-[10px] opacity-85">
                {Math.round(alesundTempC)}°C
              </span>
            )}
            <ChevronDown className="w-3 h-3 opacity-75" />
          </button>

          <div className={`h-4 w-px ${themeTokens.divider}`} aria-hidden="true" />

          <div role="group" aria-label="Time controls" className="flex items-center gap-1.5">
            <div className={`flex items-center gap-0.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-0.5`}>
              <button
                type="button"
                onClick={() => onChangeTimeScale(timeScale === 0 ? 1 : 0)}
                aria-label={timeScale === 0 ? 'Resume simulation' : 'Pause simulation'}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                  timeScale === 0 ? themeTokens.accentDanger : themeTokens.surfaceHover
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
                  className={`px-1.5 py-0.5 rounded-lg text-[10px] font-mono-tabular font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    timeScale === spd
                      ? themeTokens.accentPrimary
                      : `border border-transparent ${themeTokens.surfaceHover}`
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Play Mode Compact Status, Needs, Setup Checklist & Indoor Floors */}
        {playModeActive && localPlayer && (
          <div className="flex items-center gap-2 flex-wrap border-t border-current/10 pt-1 w-full">
            <div className="flex items-center gap-1.5">
              <span
                className="w-5 h-5 rounded-lg border border-black/20 flex items-center justify-center shrink-0 relative overflow-hidden"
                style={{ backgroundColor: localPlayer.appearance.jacketColor }}
                aria-hidden="true"
              >
                <span
                  className="w-3 h-3 rounded-full border border-black/15"
                  style={{ backgroundColor: localPlayer.appearance.skinColor }}
                />
              </span>
              <span className="text-[11px] font-extrabold whitespace-nowrap">
                {playerFirstName}
              </span>
              {localPlayer.godModeActive && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-amber-500 text-white text-[10px] font-black whitespace-nowrap">
                  <Crown className="w-2.5 h-2.5" />
                  God
                </span>
              )}
              <span className={`text-[10px] font-bold ${themeTokens.inkMuted} whitespace-nowrap`}>
                {localPlayer.activity === 'inside_building' && insideBuildingSpec
                  ? `${insideBuildingSpec.title} · ${floorCode(localPlayer.insideFloor ?? 0)}`
                  : describePlayerActivity(localPlayer.activity)}
              </span>
            </div>

            {inSetupCabin ? (
              <div className="flex items-center gap-1 text-[10px] font-extrabold whitespace-nowrap">
                <span
                  className={`px-1.5 py-0.5 rounded-lg border ${
                    localPlayer.hasConfiguredLooks
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700'
                      : `${themeTokens.surfaceAlt} ${themeTokens.border}`
                  }`}
                >
                  {localPlayer.hasConfiguredLooks ? '✓' : '1.'} Mirror
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-lg border ${
                    localPlayer.hasConfiguredDiary
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700'
                      : `${themeTokens.surfaceAlt} ${themeTokens.border}`
                  }`}
                >
                  {localPlayer.hasConfiguredDiary ? '✓' : '2.'} Diary
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-lg border ${
                    localPlayer.hasConfiguredLooks && localPlayer.hasConfiguredDiary
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : `${themeTokens.surfaceAlt} ${themeTokens.border} opacity-65`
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
                      <Icon className={`w-2.5 h-2.5 ${low ? 'text-rose-600' : themeTokens.inkMuted}`} />
                      <div className="w-7 h-1.5 rounded-full bg-black/15 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, Math.min(100, Math.round(m.val)))}%`,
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
                        className={`px-1.5 py-0.5 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors ${
                          active
                            ? themeTokens.accentPrimary
                            : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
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
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-extrabold bg-emerald-600 text-white cursor-pointer whitespace-nowrap hover:bg-emerald-700"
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
            className={`text-[10px] font-extrabold ${themeTokens.accentSecondaryText} border-t border-current/10 pt-1 w-full truncate`}
          >
            {feedbackBanner}
          </div>
        )}

        {weatherMenuOpen && (
          <div
            role="menu"
            aria-label="Choose campus weather"
            className={`absolute left-0 top-full mt-1.5 w-48 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} p-1.5 space-y-0.5 z-30`}
          >
            {onToggleAlesundLive && (
              <button
                type="button"
                onClick={onToggleAlesundLive}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer mb-1 ${
                  alesundLiveWeather
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border}`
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
              <div className={`px-2 pb-1 text-[10px] font-bold ${themeTokens.inkMuted}`}>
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
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  weather === w.id
                    ? themeTokens.accentSecondary
                    : `border border-transparent ${themeTokens.surfaceHover}`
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

      {/* BAR 2 — TOP-RIGHT: Mode & Camera Tools + Global Utilities (Zero Duplicate Buttons) */}
      <div
        data-testid="top-right-bar"
        role="group"
        aria-label="Campus actions and utilities"
        className={`pointer-events-auto flex items-center gap-0.5 flex-wrap justify-end rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-1 max-w-[58vw]`}
      >
        {playModeActive && localPlayer ? (
          <>
            <button
              type="button"
              onClick={onEditCharacter}
              aria-label="Edit character"
              title="Edit character"
              className={`flex items-center gap-1 px-1.5 py-1 rounded-xl text-[11px] font-extrabold border border-transparent ${themeTokens.surfaceHover} cursor-pointer whitespace-nowrap`}
            >
              <Pencil className="w-3 h-3" />
              <span className="hidden xl:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={onOpenWardrobe}
              aria-label="Open campus outfits"
              title="Campus outfits"
              className={`flex items-center gap-1 px-1.5 py-1 rounded-xl text-[11px] font-extrabold border border-transparent ${themeTokens.surfaceHover} cursor-pointer whitespace-nowrap`}
            >
              <Shirt className="w-3 h-3" />
              <span className="hidden xl:inline">Outfits</span>
            </button>

            <button
              type="button"
              onClick={onOpenFriends}
              aria-label="Open campus friends and inbox"
              title="Friends & inbox"
              className={`relative flex items-center gap-1 px-1.5 py-1 rounded-xl text-[11px] font-extrabold border border-transparent ${themeTokens.surfaceHover} cursor-pointer whitespace-nowrap`}
            >
              <Users className="w-3 h-3" />
              <span className="hidden xl:inline">Friends</span>
              {socialBadgeCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                  {socialBadgeCount > 9 ? '9+' : socialBadgeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleFirstPerson}
              aria-pressed={firstPersonMode}
              title="Toggle 1st / 3rd Person View [F5]"
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap transition-colors ${
                firstPersonMode
                  ? themeTokens.accentSecondary
                  : `border border-transparent ${themeTokens.surfaceHover}`
              }`}
            >
              {firstPersonMode ? <Compass className="w-3 h-3" /> : <Video className="w-3 h-3" />}
              <span>{firstPersonMode ? '3rd [F5]' : '1st [F5]'}</span>
            </button>

            {firstPersonMode && (
              <button
                type="button"
                onClick={onTogglePointerCapture}
                aria-pressed={pointerCaptureWanted}
                title="Toggle mouse capture [F1]"
                className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap transition-colors ${
                  pointerCaptureWanted
                    ? themeTokens.accentPrimary
                    : `border border-transparent ${themeTokens.surfaceHover}`
                }`}
              >
                {pointerLocked || pointerCaptureWanted ? (
                  <MousePointerClick className="w-3 h-3" />
                ) : (
                  <MousePointer className="w-3 h-3" />
                )}
                <span>{pointerCaptureWanted ? 'Lock [F1]' : 'Free [F1]'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onLeaveBodyOrCreator}
              aria-label={localPlayer.godModeActive ? 'Leave mortal body into Free Mode' : 'Switch to Free Mode'}
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap hover:brightness-105 ${themeTokens.accentDanger}`}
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
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                searchOpen
                  ? themeTokens.accentPrimary
                  : `border border-transparent ${themeTokens.surfaceHover}`
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={onResumePlayOrCreate}
              aria-label={localPlayer ? `Play as ${localPlayer.name}` : 'Enter Play Mode'}
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondary} hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{localPlayer ? `Play ${playerFirstName}` : 'Play Mode'}</span>
            </button>
          </>
        )}

        <div className={`h-4 w-px ${themeTokens.divider}`} aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleStories}
          aria-label="Toggle campus journal and guestbook"
          aria-pressed={storiesOpen}
          title="Campus Journal & Guestbook"
          className={`flex items-center gap-1 px-1.5 py-1 rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            storiesOpen
              ? themeTokens.accentPrimary
              : `border border-transparent ${themeTokens.surfaceHover}`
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
            className="flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-500 text-white text-[11px] font-extrabold hover:brightness-105 transition-all cursor-pointer whitespace-nowrap shrink-0"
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
            className={`flex items-center gap-1 px-2 py-1 rounded-xl ${themeTokens.accentSecondary} text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0`}
          >
            <UserCheck className="w-3 h-3" />
            <span className="max-w-[70px] truncate hidden sm:inline">{userDisplayName}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            aria-label="Sign in or create account"
            title="Sign in or create account"
            className={`flex items-center gap-1 px-1.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondaryText} border border-transparent ${themeTokens.surfaceHover} transition-colors cursor-pointer whitespace-nowrap shrink-0`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">Sign In</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleZen}
          aria-label="Hide HUD"
          title="Hide HUD [H]"
          className={`flex items-center gap-1 px-1.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.inkMuted} border border-transparent ${themeTokens.surfaceHover} transition-colors cursor-pointer whitespace-nowrap shrink-0`}
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
