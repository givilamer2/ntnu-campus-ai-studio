import React, { useEffect, useState } from 'react';
import {
  Bike,
  Building2,
  Bus,
  Cake,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  DoorOpen,
  Eye,
  Heart,
  Mail,
  MapPin,
  Minimize2,
  Move,
  Send,
  Shirt,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { GOD_SPARK_PRESETS } from '../sim/bilingualBrain';
import {
  DEFAULT_PLAYER_NEEDS,
  getBuildingInteriorSpec,
  isEntityDeletable,
  isEntityMovable,
  MBTI_ARCHETYPES,
  personalityToMbti,
} from '../sim/campusEngine';
import { floorCode, floorTitle, getInteriorLevel } from '../sim/interiorCatalog';
import type { GemmaModelId } from '../services/gemmaNpcService';
import {
  MOOD_TRANSLATIONS,
  type CampusRoleEntry,
  type FashionStyle,
  type FriendEntry,
  type HumanPlayerState,
  type MoodType,
  type NpcActivityState,
  type SelectedEntityRef,
  type SimulationState,
} from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface EntityInspectorProps {
  sim: SimulationState;
  selectedRef: SelectedEntityRef;
  followSelected: boolean;
  onToggleFollow: () => void;
  firstPersonMode: boolean;
  onToggleFirstPerson: () => void;
  minimized: boolean;
  onToggleMinimize: () => void;
  onSelectEntity: (ref: SelectedEntityRef) => void;
  onDeleteEntity: (ref: SelectedEntityRef) => void;
  onSparkThought: (npcId: string, textNo: string, textEn: string, mood?: MoodType) => void;
  onClose: () => void;
  playModeActive?: boolean;
  localPlayerId?: string | null;
  myUid?: string | null;
  isAnonymousUser?: boolean;
  friendships?: FriendEntry[];
  peekBuildingId?: string | null;
  peekFloor?: number;
  onTogglePeekInterior?: (buildingId: string) => void;
  onChangePeekFloor?: (floor: number) => void;
  gemmaStatus?: {
    configured: boolean;
    model: GemmaModelId;
    busyNpcId: string | null;
    lastError: string | null;
  };
  onChangeGemmaModel?: (model: GemmaModelId) => void;
  onTalkToNpc?: (npcId: string, message: string) => void;
  onSendFriendRequest?: (targetPlayer: HumanPlayerState) => Promise<boolean | void> | void;
  onRespondFriendRequest?: (friendshipId: string, accept: boolean) => Promise<boolean | void> | void;
  onOpenFriendsModal?: () => void;
  onOpenAuthModal?: () => void;
  isAdmin?: boolean;
  rolesList?: CampusRoleEntry[];
  onAdminMovePlayer?: (playerId: string, x: number, z: number) => void;
  onAdminDeletePlayer?: (playerId: string) => void;
  onAdminKickPlayer?: (playerId: string) => void;
  onAdminBanAccount?: (uid: string, email?: string) => void;
  onAdminSetRole?: (uid: string, email: string, grantAdmin: boolean) => void;
  themeTokens: CampusThemeTokens;
}

const FASHION_LABELS: Record<FashionStyle, string> = {
  nordic_chic: 'Nordic Chic',
  sporty: 'Outdoor Sporty',
  cozy_knit: 'Cozy Knit',
  streetwear: 'Streetwear',
  arts_alt: 'Arts & Indie',
  classic_blazer: 'Classic Blazer',
};

const MOOD_LIST: MoodType[] = [
  'Lykkelig',
  'Kaffetørst',
  'Inspirert',
  'Koselig',
  'Forelsket',
  'Yr',
  'Stressa',
  'Grumpy',
];

function describeActivity(state: NpcActivityState, insideLabel?: string | null): string {
  switch (state) {
    case 'inside_building':
      return insideLabel ? `Inside ${insideLabel}` : 'Inside Building';
    case 'driving_car':
      return 'Driving Campus Car';
    case 'riding_bike':
      return 'Cycling Campus Loop';
    case 'riding_bus':
      return 'Aboard 30-Seat Bus';
    case 'using_vending':
      return 'At Vending Machine';
    case 'coffee':
      return 'Grabbing Coffee';
    case 'studying':
      return 'Studying';
    case 'socializing':
      return 'Chatting Outdoors';
    case 'admiring_fjord':
      return 'Watching Borgundfjorden';
    case 'resting_bench':
      return 'Relaxing on Bench';
    case 'waiting_bus':
      return 'Waiting at Bus Stop';
    case 'exploring_entity':
      return 'Exploring Campus';
    default:
      return 'Strolling Campus';
  }
}

const MeterRow: React.FC<{
  label: string;
  value: number;
  color: string;
  themeTokens: CampusThemeTokens;
}> = ({ label, value, color, themeTokens }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px] font-bold">
      <span className={themeTokens.inkMuted}>{label}</span>
      <span className="font-mono-tabular">{Math.round(value)}%</span>
    </div>
    <div className={`h-2 w-full rounded-lg ${themeTokens.surfaceAlt} ${themeTokens.border} overflow-hidden`}>
      <div
        className="h-full rounded-md transition-all duration-300"
        style={{ width: `${Math.max(5, Math.min(100, value))}%`, backgroundColor: color }}
      />
    </div>
  </div>
);

export const EntityInspector: React.FC<EntityInspectorProps> = ({
  sim,
  selectedRef,
  followSelected,
  onToggleFollow,
  firstPersonMode,
  onToggleFirstPerson,
  minimized,
  onToggleMinimize,
  onSelectEntity,
  onDeleteEntity,
  onSparkThought,
  onClose,
  playModeActive = false,
  localPlayerId = null,
  myUid = null,
  isAnonymousUser = true,
  friendships = [],
  peekBuildingId = null,
  peekFloor = 0,
  onTogglePeekInterior,
  onChangePeekFloor,
  gemmaStatus,
  onChangeGemmaModel,
  onTalkToNpc,
  onSendFriendRequest,
  onRespondFriendRequest,
  onOpenFriendsModal,
  onOpenAuthModal,
  isAdmin = false,
  rolesList = [],
  onAdminMovePlayer,
  onAdminDeletePlayer,
  onAdminKickPlayer,
  onAdminBanAccount,
  onAdminSetRole,
  themeTokens,
}) => {
  const [npcTab, setNpcTab] = useState<'overview' | 'stats' | 'social'>('overview');
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [sparkOpen, setSparkOpen] = useState(false);
  const [sparkText, setSparkText] = useState('');
  const [sparkMood, setSparkMood] = useState<MoodType | ''>('');
  const [friendBusy, setFriendBusy] = useState(false);
  const [npcDraft, setNpcDraft] = useState('');
  const selectedNpcId = selectedRef?.type === 'npc' ? selectedRef.id : null;

  useEffect(() => {
    setNpcDraft('');
  }, [selectedNpcId]);

  if (!selectedRef) return null;
  const movable = !playModeActive && isEntityMovable(selectedRef, sim.hitboxes, isAdmin);
  const deletable = !playModeActive && isEntityDeletable(selectedRef, sim.hitboxes, isAdmin);
  const posClass = playModeActive
    ? 'top-[224px] sm:top-[156px] right-2.5 sm:right-3'
    : 'top-16 right-3';
  const maxHeightClass = playModeActive
    ? 'max-h-[calc(100vh-370px)] sm:max-h-[calc(100vh-265px)]'
    : 'max-h-[calc(100vh-170px)]';

  // Compact Follow / FPV Chip when card is minimized
  if (minimized) {
    let targetLabel = 'Selection';
    let canFpv = false;
    if (selectedRef.type === 'npc') {
      const npc = sim.npcs.find((n) => n.id === selectedRef.id);
      if (!npc) return null;
      targetLabel = npc.name;
      canFpv = true;
    } else if (selectedRef.type === 'player') {
      const pl = sim.players.find((p) => p.playerId === selectedRef.id);
      if (!pl) return null;
      targetLabel = `★ ${pl.name}`;
      canFpv = true;
    } else if (selectedRef.type === 'bus') {
      const bus = sim.buses.find((b) => b.id === selectedRef.id);
      if (!bus) return null;
      targetLabel = bus.lineName;
      canFpv = true;
    } else if (selectedRef.type === 'car') {
      const car = sim.cars.find((c) => c.id === selectedRef.id);
      if (!car) return null;
      targetLabel = car.loopType === 'coastal' ? 'Coastal Car' : 'Campus Car';
      canFpv = true;
    } else if (selectedRef.type === 'bike') {
      const bike = sim.bikes.find((b) => b.id === selectedRef.id);
      if (!bike) return null;
      const rider = bike.riderId ? sim.npcs.find((n) => n.id === bike.riderId) : null;
      targetLabel = rider ? `${rider.name.split(' ')[0]}'s Bike` : 'Campus Bicycle';
      canFpv = true;
    } else {
      const hb = sim.hitboxes.find((h) => h.id === selectedRef.id);
      if (!hb) return null;
      targetLabel = hb.label;
    }

    return (
      <div
        role="status"
        aria-label={`Following ${targetLabel}`}
        className={`fixed ${posClass} z-20 pointer-events-auto flex items-center gap-1.5 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-2.5 py-1.5 max-w-[92vw]`}
      >
        <Crosshair className={`w-3.5 h-3.5 shrink-0 ${themeTokens.accentPrimaryText}`} />
        <span className="text-xs font-extrabold truncate max-w-[140px]">{targetLabel}</span>

        {!playModeActive && canFpv && (
          <button
            type="button"
            onClick={onToggleFirstPerson}
            aria-pressed={firstPersonMode}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
              firstPersonMode
                ? themeTokens.accentSecondary
                : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
            }`}
          >
            <Video className="w-3 h-3" />
            <span>{firstPersonMode ? 'Iso' : '1st POV'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label="Expand details card"
          className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer whitespace-nowrap`}
        >
          <Eye className="w-3 h-3" />
          <span>Card</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Stop following and clear selection"
          className={`p-1 rounded-lg ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Human / AI-Takeover Player Card (with full NPC-parity + In-Game Admin Moderation)
  if (selectedRef.type === 'player') {
    const pl = sim.players.find((p) => p.playerId === selectedRef.id);
    if (!pl) return null;
    const plMbti = pl.personality.mbti || personalityToMbti(pl.personality);
    const plArch = MBTI_ARCHETYPES[plMbti];
    const plNeeds = pl.needs || DEFAULT_PLAYER_NEEDS;
    const plMoodInfo = MOOD_TRANSLATIONS[pl.mood || 'Lykkelig'];
    const isSignedUid = Boolean(pl.ownerUid && pl.ownerUid !== 'guest');
    const isPromotedAdmin = isSignedUid && rolesList.some((r) => r.uid === pl.ownerUid && r.role === 'admin');

    const isSelf = Boolean(localPlayerId && pl.playerId === localPlayerId);
    const friendship = friendships.find(
      (f) => f.otherUid === pl.ownerUid || (f.otherPlayerId && f.otherPlayerId === pl.playerId),
    );
    const canReceiveFriendReq = Boolean(pl.ownerUid && pl.ownerUid !== 'guest');

    return (
      <aside
        aria-label={`Player inspector for ${pl.name}`}
        className={`fixed ${posClass} z-20 w-[332px] max-w-[92vw] ${maxHeightClass} overflow-y-auto rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-3.5 space-y-2.5 pointer-events-auto`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <User className="w-4 h-4 text-cyan-700 mt-1 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold leading-snug truncate">★ {pl.name}</h2>
              <p className={`text-xs font-extrabold ${pl.isHumanControlled ? 'text-cyan-700' : themeTokens.accentPrimaryText}`}>
                {pl.isHumanControlled ? 'Human Controlled (AI Frozen)' : 'NPC Takeover Roaming'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && onAdminDeletePlayer && (
              <button
                type="button"
                onClick={() => onAdminDeletePlayer(pl.playerId)}
                aria-label={`Delete player ${pl.name}`}
                title="Admin: Delete player from campus"
                className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-label="Hide card while following"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player inspector"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mood + Camera Controls */}
        <div className="flex items-center justify-between gap-1.5 border-y border-current/10 py-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <span
              className={`w-2.5 h-2.5 ${plMoodInfo.shape === 'devil' ? 'rounded-full' : 'rotate-45'} border border-black/25 shrink-0`}
              style={{ backgroundColor: plMoodInfo.color }}
              aria-hidden="true"
            />
            <span>
              {plMoodInfo.emoji} {pl.mood || 'Lykkelig'} ({plMoodInfo.en})
            </span>
          </div>
          {!playModeActive && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleFollow}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer ${
                  followSelected
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Crosshair className="w-3 h-3" />
                <span>{followSelected ? 'Following' : 'Follow'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleFirstPerson}
                aria-pressed={firstPersonMode}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer ${
                  firstPersonMode
                    ? themeTokens.accentSecondary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Video className="w-3 h-3" />
                <span>{firstPersonMode ? 'Exit 1st' : '1st POV'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Campus Friendship Action Card (when inspecting another player) */}
        {!isSelf && (
          <div
            data-testid="inspector-friend-card"
            className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 flex items-center justify-between gap-2 flex-wrap`}
          >
            {!localPlayerId ? (
              <span className={`text-[11px] font-bold ${themeTokens.inkMuted}`}>
                Enter Play Mode as a character to befriend players.
              </span>
            ) : isAnonymousUser || !myUid ? (
              <>
                <span className={`text-[11px] font-bold ${themeTokens.inkMuted}`}>
                  Sign in to send friend requests
                </span>
                {onOpenAuthModal && (
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer`}
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>Sign In</span>
                  </button>
                )}
              </>
            ) : !canReceiveFriendReq || pl.ownerUid === myUid ? (
              <span className={`text-[11px] font-bold ${themeTokens.inkMuted}`}>
                {pl.ownerUid === myUid
                  ? 'Linked to your account'
                  : 'Guest player — sign-in required for friends'}
              </span>
            ) : friendship?.status === 'accepted' ? (
              <>
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Campus Friends ✓</span>
                </span>
                {onOpenFriendsModal && (
                  <button
                    type="button"
                    onClick={onOpenFriendsModal}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondary} cursor-pointer`}
                  >
                    <Mail className="w-3 h-3" />
                    <span>Open Inbox</span>
                  </button>
                )}
              </>
            ) : friendship?.status === 'pending' && friendship.requesterUid === myUid ? (
              <span className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${themeTokens.accentPrimaryText}`}>
                <Check className="w-3.5 h-3.5" />
                <span>Friend Request Sent</span>
              </span>
            ) : friendship?.status === 'pending' ? (
              <div className="w-full flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold">Sent you a friend request!</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={async () => {
                      if (!onRespondFriendRequest) return;
                      setFriendBusy(true);
                      try {
                        await onRespondFriendRequest(friendship.friendshipId, true);
                      } finally {
                        setFriendBusy(false);
                      }
                    }}
                    className={`px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer disabled:opacity-50`}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={async () => {
                      if (!onRespondFriendRequest) return;
                      setFriendBusy(true);
                      try {
                        await onRespondFriendRequest(friendship.friendshipId, false);
                      } finally {
                        setFriendBusy(false);
                      }
                    }}
                    className={`px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.surface} ${themeTokens.border} cursor-pointer disabled:opacity-50`}
                  >
                    Decline
                  </button>
                </div>
              </div>
            ) : (
              <>
                <span className={`text-[11px] font-bold ${themeTokens.inkMuted}`}>
                  Connect on campus
                </span>
                {onSendFriendRequest && (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={async () => {
                      setFriendBusy(true);
                      try {
                        await onSendFriendRequest(pl);
                      } finally {
                        setFriendBusy(false);
                      }
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer disabled:opacity-50`}
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>{friendBusy ? 'Sending...' : 'Add Friend'}</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {pl.chatMessage && (
          <div className="rounded-xl bg-cyan-50/90 border border-cyan-500/40 p-2 text-xs">
            <div className="text-[10px] font-extrabold text-cyan-800">Latest Chat</div>
            <p className="font-bold text-slate-900 mt-0.5">“{pl.chatMessage}”</p>
          </div>
        )}

        {/* Thought & Relationship Parity */}
        <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-1.5 text-xs`}>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-extrabold">
              <Heart className={`w-3.5 h-3.5 ${(pl.relationshipStatus || 'Single') === 'Single' ? themeTokens.inkMuted : 'fill-current text-rose-600'}`} />
              <span>{pl.relationshipStatus || 'Single'}</span>
            </span>
            {pl.partnerName && (
              <span className={`text-[11px] font-extrabold ${themeTokens.accentPrimaryText} truncate max-w-[165px]`}>
                💛 {pl.partnerName}
              </span>
            )}
          </div>
          <div className="pt-1 border-t border-current/10">
            <div className={`text-[10px] font-extrabold ${themeTokens.accentPrimaryText}`}>
              {pl.isHumanControlled ? 'Player Status' : 'AI Takeover Thought'}
            </div>
            <p className="text-[11px] font-bold mt-0.5">“{pl.thoughtNo || 'Utforsker campus!'}”</p>
            <p className={`text-[10px] font-semibold ${themeTokens.inkMuted} italic`}>
              “{pl.thoughtEn || 'Exploring campus!'}”
            </p>
          </div>
        </div>

        {/* Full NPC-Parity Needs Meters */}
        <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-1.5`}>
          <div className="text-[11px] font-extrabold">Needs</div>
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5">
            <MeterRow label="Hunger" value={plNeeds.hunger} color="#f97316" themeTokens={themeTokens} />
            <MeterRow label="Energy" value={plNeeds.energy} color="#22c55e" themeTokens={themeTokens} />
            <MeterRow label="Caffeine" value={plNeeds.caffeine} color="#eab308" themeTokens={themeTokens} />
            <MeterRow label="Social" value={plNeeds.social} color="#ec4899" themeTokens={themeTokens} />
            <MeterRow label="Fun" value={plNeeds.fun} color="#3b82f6" themeTokens={themeTokens} />
            <MeterRow label="Study" value={plNeeds.knowledge ?? 72} color="#6366f1" themeTokens={themeTokens} />
            <MeterRow label="Nature" value={plNeeds.nature ?? 76} color="#2C8E99" themeTokens={themeTokens} />
          </div>
        </div>

        {/* Bio & MBTI */}
        <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-1.5 text-xs`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold truncate">
              {pl.role} · {pl.age} yrs
            </span>
            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${themeTokens.accentSecondary} shrink-0`}>
              {plMbti}
            </span>
          </div>
          <div className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
            {pl.gender} · {pl.orientation} · Born {pl.birthday}
          </div>
          <div className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>
            {plArch.title} — {plArch.summary}
          </div>
          <div className="pt-1 border-t border-current/10">
            <div className={`text-[10px] font-extrabold ${themeTokens.accentSecondaryText}`}>Life Goal</div>
            <div className="font-bold text-[11px]">{pl.lifeGoalEn}</div>
          </div>
          <div className={`text-[10px] font-mono-tabular ${themeTokens.inkMuted} pt-1 border-t border-current/10 flex items-center justify-between`}>
            <span>Spot ({pl.x.toFixed(1)}, {pl.z.toFixed(1)})</span>
            {movable && <span className="inline-flex items-center gap-0.5"><Move className="w-2.5 h-2.5" /> Drag to move</span>}
          </div>
        </div>

        {/* In-Game Admin Moderation Controls */}
        {isAdmin && (
          <div className={`rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-2`}>
            <div className="text-[11px] font-extrabold text-amber-900">Admin In-Game Controls</div>
            <div className="flex flex-wrap gap-1.5">
              {onAdminMovePlayer && (
                <button
                  type="button"
                  onClick={() => onAdminMovePlayer(pl.playerId, 0, 14)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
                >
                  <Move className="w-3 h-3" />
                  <span>Move to Plaza</span>
                </button>
              )}
              {onAdminKickPlayer && (
                <button
                  type="button"
                  onClick={() => onAdminKickPlayer(pl.playerId)}
                  className={`px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer`}
                >
                  Kick Player
                </button>
              )}
              {isSignedUid && onAdminBanAccount && (
                <button
                  type="button"
                  onClick={() => onAdminBanAccount(pl.ownerUid, '')}
                  className={`px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentDanger} cursor-pointer`}
                >
                  Ban Account
                </button>
              )}
              {isSignedUid && onAdminSetRole && (
                <button
                  type="button"
                  onClick={() => onAdminSetRole(pl.ownerUid, '', !isPromotedAdmin)}
                  className={`px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondary} cursor-pointer`}
                >
                  {isPromotedAdmin ? 'Revoke Admin' : 'Make Admin'}
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    );
  }

  if (selectedRef.type === 'npc') {
    const npc = sim.npcs.find((n) => n.id === selectedRef.id);
    if (!npc) return null;
    const moodInfo = MOOD_TRANSLATIONS[npc.mood];
    const relList = Object.values(npc.relationships).sort((a, b) => b.affinity - a.affinity);
    const insideHb = npc.insideBuildingId
      ? sim.hitboxes.find((h) => h.id === npc.insideBuildingId)
      : null;

    const handleSubmitSpark = (e: React.FormEvent) => {
      e.preventDefault();
      const text = sparkText.trim();
      if (!text && !sparkMood) return;
      const chosenMood = sparkMood || undefined;
      const fallbackText = chosenMood
        ? `Plutselig ${MOOD_TRANSLATIONS[chosenMood].en.toLowerCase()}!`
        : text;
      const fallbackEn = chosenMood
        ? `Suddenly feeling ${MOOD_TRANSLATIONS[chosenMood].en.toLowerCase()}!`
        : text;
      onSparkThought(
        npc.id,
        text || fallbackText,
        text || fallbackEn,
        chosenMood,
      );
      setSparkText('');
    };

    return (
      <aside
        aria-label={`Citizen inspector for ${npc.name}`}
        className={`fixed ${posClass} z-20 w-[336px] max-w-[92vw] ${maxHeightClass} overflow-y-auto rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-3.5 space-y-2.5 pointer-events-auto`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold leading-tight truncate">{npc.name}</h2>
            <p className={`text-xs font-bold ${themeTokens.inkMuted} mt-0.5`}>
              {npc.role} · {npc.age} yrs ·{' '}
              {describeActivity(
                npc.state,
                insideHb ? `${insideHb.label} (${floorCode(npc.insideFloor ?? 0)})` : null,
              )}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {deletable && (
              <button
                type="button"
                onClick={() => onDeleteEntity(selectedRef)}
                aria-label={`Delete ${npc.name}`}
                title="Delete from campus"
                className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer hover:brightness-105`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-label="Hide card while following"
              title="Hide card (keep following)"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close citizen inspector"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mood + Camera Controls (Follow & First Person POV) */}
        <div className="flex items-center justify-between gap-1.5 border-y border-current/10 py-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <span
              className={`w-2.5 h-2.5 ${moodInfo.shape === 'devil' ? 'rounded-full' : 'rotate-45'} border border-black/25 shrink-0`}
              style={{ backgroundColor: moodInfo.color }}
              aria-hidden="true"
            />
            <span>
              {moodInfo.emoji} {npc.mood} ({moodInfo.en})
            </span>
          </div>
          {!playModeActive && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleFollow}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition-all whitespace-nowrap ${
                  followSelected
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Crosshair className="w-3 h-3" />
                <span>{followSelected ? 'Following' : 'Follow'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleFirstPerson}
                aria-pressed={firstPersonMode}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition-all whitespace-nowrap ${
                  firstPersonMode
                    ? themeTokens.accentSecondary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Video className="w-3 h-3" />
                <span>{firstPersonMode ? 'Exit 1st' : '1st POV'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Organized Tabs: Overview | Stats | Social */}
        <div
          role="tablist"
          aria-label="Citizen info sections"
          className={`grid grid-cols-3 gap-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-0.5`}
        >
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'stats', label: 'Needs & Traits' },
              { id: 'social', label: `Social (${relList.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={npcTab === t.id}
              onClick={() => setNpcTab(t.id)}
              className={`py-1 px-2 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                npcTab === t.id
                  ? themeTokens.accentPrimary
                  : `border border-transparent ${themeTokens.inkMuted} ${themeTokens.surfaceHover}`
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {npcTab === 'overview' && (
          <div className="space-y-2.5">
            {/* Romance Status */}
            <div className={`flex items-center justify-between gap-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-2.5 py-1.5 text-xs`}>
              <span className="inline-flex items-center gap-1.5 font-extrabold">
                <Heart
                  className={`w-3.5 h-3.5 ${
                    npc.relationshipStatus === 'Single'
                      ? themeTokens.inkMuted
                      : 'fill-current text-rose-600'
                  }`}
                />
                <span>{npc.relationshipStatus}</span>
              </span>
              {npc.partnerId && npc.partnerName ? (
                <button
                  type="button"
                  onClick={() => onSelectEntity({ type: 'npc', id: npc.partnerId! })}
                  className={`text-[11px] font-extrabold ${themeTokens.accentPrimaryText} hover:underline cursor-pointer truncate max-w-[175px]`}
                >
                  💛 {npc.partnerName}
                </button>
              ) : (
                <span className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>Single</span>
              )}
            </div>

            {/* Bilingual Thought & Current Plan */}
            <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5`}>
              <div className={`text-[11px] font-extrabold ${themeTokens.accentPrimaryText}`}>
                {npc.speechNo ? 'Saying Now' : 'Thinking'}
              </div>
              <p className="text-xs font-extrabold mt-0.5">“{npc.speechNo || npc.thoughtNo}”</p>
              <p className={`text-[11px] font-semibold ${themeTokens.inkMuted} italic mt-0.5`}>
                “{npc.speechEn || npc.thoughtEn}”
              </p>
            </div>

            <div>
              <div className={`text-[11px] font-extrabold ${themeTokens.accentSecondaryText}`}>
                Current Plan
              </div>
              <p className="text-xs font-bold mt-0.5">{npc.currentWillNo}</p>
              <p className={`text-[11px] font-semibold ${themeTokens.inkMuted} italic`}>
                {npc.currentWillEn}
              </p>
            </div>

            {/* Gemma 4 Live Dialogue & Conversation Memories */}
            <div
              data-testid="gemma-mind-card"
              className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className={`w-3.5 h-3.5 shrink-0 ${themeTokens.accentSecondaryText}`} />
                  <span className="text-[11px] font-extrabold truncate">Campus NPC Dialogue</span>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold shrink-0 ${
                    gemmaStatus?.configured
                      ? themeTokens.accentSecondary
                      : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.inkMuted}`
                  }`}
                >
                  {gemmaStatus?.configured
                    ? 'Gemma 4 Dialogue'
                    : 'AI Key Missing'}
                </span>
              </div>

              {onTalkToNpc && gemmaStatus && (
                <div className="space-y-1.5">
                  {onChangeGemmaModel && gemmaStatus.configured && (
                  <div className="flex items-center gap-1" role="group" aria-label="Gemma 4 model variant">
                    {(
                      [
                        { id: 'gemma-4-26b-a4b-it', label: '26B Fast' },
                        { id: 'gemma-4-31b-it', label: '31B Deep' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeGemmaModel(m.id)}
                        aria-pressed={gemmaStatus.model === m.id}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                          gemmaStatus.model === m.id
                            ? themeTokens.accentSecondary
                            : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = npcDraft.trim();
                      if (!text) return;
                      setNpcDraft('');
                      onTalkToNpc(npc.id, text);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      value={npcDraft}
                      onChange={(e) => setNpcDraft(e.target.value.slice(0, 140))}
                      placeholder={`Message ${npc.name.split(' ')[0]}...`}
                      aria-label={`Message ${npc.name}`}
                      disabled={gemmaStatus.busyNpcId === npc.id}
                      className={`min-w-0 flex-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.ink} focus:outline-none focus:ring-1`}
                    />
                    <button
                      type="submit"
                      data-testid="talk-to-npc-btn"
                      disabled={gemmaStatus.busyNpcId === npc.id || !npcDraft.trim()}
                      aria-label={`Send message to ${npc.name}`}
                      className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer disabled:opacity-50 ${themeTokens.accentPrimary}`}
                    >
                      {gemmaStatus.busyNpcId === npc.id ? 'Replying...' : <Send className="w-3 h-3" />}
                    </button>
                  </form>
                </div>
              )}

              {npc.lifeMemories && npc.lifeMemories.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-current/10">
                  <div className="text-[10px] font-extrabold opacity-80">Recent Conversation Notes</div>
                  <ul className="space-y-0.5 text-[10px] font-semibold opacity-90 list-disc pl-3.5">
                    {npc.lifeMemories.slice(0, 4).map((mem, idx) => (
                      <li key={idx}>{mem}</li>
                    ))}
                  </ul>
                </div>
              )}

              {gemmaStatus && !gemmaStatus.configured && (
                <p className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>
                  NPCs reply only through the AI. Set GEMINI_API_KEY on the server to enable dialogue.
                </p>
              )}
              {gemmaStatus?.lastError && (
                <p className="text-[10px] font-bold text-rose-600">{gemmaStatus.lastError}</p>
              )}
            </div>

            {/* God Mode: Spark Thought into NPC's Head (Creator / Admin only) */}
            {(!playModeActive || isAdmin) && (
            <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2 space-y-2`}>
              <button
                type="button"
                onClick={() => setSparkOpen((o) => !o)}
                aria-expanded={sparkOpen}
                className="w-full flex items-center justify-between text-[11px] font-extrabold cursor-pointer"
              >
                <span className={`inline-flex items-center gap-1 ${themeTokens.accentPrimaryText}`}>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Spark Thought (God Mode)</span>
                </span>
                {sparkOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {sparkOpen && (
                <form onSubmit={handleSubmitSpark} className="space-y-2 pt-1 border-t border-current/10">
                  <div className="flex flex-wrap gap-1">
                    {GOD_SPARK_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSparkThought(npc.id, preset.no, preset.en, preset.mood)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 flex-wrap">
                    <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Mood:</span>
                    {MOOD_LIST.map((m) => {
                      const info = MOOD_TRANSLATIONS[m];
                      const active = sparkMood === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSparkMood((curr) => (curr === m ? '' : m))}
                          title={info.en}
                          className={`px-1.5 py-0.5 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                            active
                              ? themeTokens.accentPrimary
                              : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                          }`}
                        >
                          {info.emoji}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      maxLength={80}
                      value={sparkText}
                      onChange={(e) => setSparkText(e.target.value)}
                      placeholder="Plant a custom thought..."
                      aria-label="Custom thought to spark"
                      className={`flex-1 min-w-0 px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-xs font-bold focus:outline-none`}
                    />
                    <button
                      type="submit"
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer shrink-0`}
                    >
                      Spark
                    </button>
                  </div>
                </form>
              )}
            </div>
            )}

            {/* Collapsible "More details" toggle for secondary bio/appearance/hitbox info */}
            <button
              type="button"
              onClick={() => setShowMoreDetails((v) => !v)}
              aria-expanded={showMoreDetails}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} text-[11px] font-extrabold cursor-pointer transition-colors`}
            >
              <span>{showMoreDetails ? 'Hide details' : 'More details'}</span>
              {showMoreDetails ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showMoreDetails && (
              <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2 text-[11px]`}>
                <div className="flex items-center justify-between gap-2 flex-wrap font-bold">
                  <span className="inline-flex items-center gap-1">
                    <Cake className="w-3 h-3 shrink-0" />
                    Born {npc.birthday} ({npc.age})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Shirt className="w-3 h-3 shrink-0" />
                    {FASHION_LABELS[npc.appearance.fashionStyle]}
                  </span>
                </div>
                <div className={`flex items-center justify-between gap-2 flex-wrap font-bold ${themeTokens.inkMuted}`}>
                  <span>
                    {npc.gender} · {npc.orientation}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    {npc.roleNo}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-current/10">
                  <div className="text-[11px] font-extrabold text-emerald-700">Life Goal</div>
                  <p className="text-xs font-bold mt-0.5">{npc.lifeGoalNo}</p>
                  <p className={`text-[11px] font-semibold ${themeTokens.inkMuted} italic`}>
                    {npc.lifeGoalEn}
                  </p>
                </div>
                <div className={`text-[10px] ${themeTokens.inkMuted} font-mono-tabular pt-1 border-t border-current/10 flex items-center justify-between`}>
                  <span>
                    Campus spot ({npc.x.toFixed(1)}, {npc.z.toFixed(1)})
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Move className="w-2.5 h-2.5" /> Hold 0.4s to move
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {npcTab === 'stats' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="text-xs font-extrabold">Needs</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                <MeterRow label="Caffeine" value={npc.needs.caffeine} color="#E6A23C" themeTokens={themeTokens} />
                <MeterRow label="Social" value={npc.needs.social} color="#D65A6D" themeTokens={themeTokens} />
                <MeterRow label="Study" value={npc.needs.knowledge} color="#3B82F6" themeTokens={themeTokens} />
                <MeterRow label="Nature" value={npc.needs.nature} color="#2C8E99" themeTokens={themeTokens} />
                <MeterRow label="Energy" value={npc.needs.energy} color="#8B5CF6" themeTokens={themeTokens} />
              </div>
            </div>

            {(() => {
              const npcMbti = npc.personality.mbti || personalityToMbti(npc.personality);
              const arch = MBTI_ARCHETYPES[npcMbti];
              return (
                <div className="space-y-1.5 pt-2 border-t border-current/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold">MBTI Personality</div>
                    <span className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${themeTokens.accentSecondary}`}>
                      {npcMbti} · {arch.title}
                    </span>
                  </div>
                  <div className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2 space-y-1`}>
                    <div className="flex items-center gap-1">
                      {npcMbti.split('').map((ch, idx) => (
                        <span
                          key={idx}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${themeTokens.surface} ${themeTokens.border}`}
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                    <p className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                      {arch.summary}
                    </p>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {npcTab === 'social' && (
          <div className="space-y-2.5">
            {npc.recentChatLog.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold">Recent Chats</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {npc.recentChatLog.slice(0, 4).map((entry, idx) => (
                    <div
                      key={idx}
                      className={`text-[11px] ${themeTokens.surfaceAlt} ${themeTokens.border} rounded-xl p-2 space-y-0.5`}
                    >
                      <div className={`flex justify-between ${themeTokens.accentPrimaryText} font-extrabold`}>
                        <span>{entry.speaker}</span>
                        <span className={`font-mono-tabular ${themeTokens.inkMuted}`}>{entry.timeLabel}</span>
                      </div>
                      <div className="font-bold">{entry.no}</div>
                      <div className={`${themeTokens.inkMuted} italic`}>{entry.en}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-1 border-t border-current/10">
              <div className="text-xs font-extrabold">Relationships</div>
              {relList.length === 0 ? (
                <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
                  No campus acquaintances recorded yet.
                </p>
              ) : (
                <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                  {relList.slice(0, 10).map((rel) => (
                    <button
                      key={rel.targetId}
                      type="button"
                      onClick={() => onSelectEntity({ type: 'npc', id: rel.targetId })}
                      className={`w-full flex items-center justify-between text-left px-2.5 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-xs cursor-pointer transition-colors`}
                    >
                      <span className="font-bold truncate">{rel.targetName}</span>
                      <span className={`text-[11px] font-bold ${themeTokens.inkMuted} shrink-0 ml-2`}>
                        {rel.label} · {rel.affinity > 0 ? `+${rel.affinity}` : rel.affinity}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    );
  }

  if (selectedRef.type === 'bus') {
    const bus = sim.buses.find((b) => b.id === selectedRef.id);
    if (!bus) return null;
    const riders = bus.passengerIds
      .map((pid) => sim.npcs.find((n) => n.id === pid))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));

    return (
      <aside
        aria-label={`Bus inspector for ${bus.lineName}`}
        className={`fixed ${posClass} z-20 w-[320px] max-w-[92vw] ${maxHeightClass} overflow-y-auto rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-4 space-y-3 pointer-events-auto`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bus className={`w-5 h-5 ${themeTokens.accentSecondaryText} shrink-0`} />
            <div>
              <h2 className="font-display text-base font-bold">{bus.lineName}</h2>
              <p className={`text-xs font-bold ${themeTokens.inkMuted}`}>
                {bus.doorsOpen ? 'Boarding at Stop' : 'Cruising Loop'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {deletable && (
              <button
                type="button"
                onClick={() => onDeleteEntity(selectedRef)}
                aria-label={`Delete ${bus.lineName}`}
                title="Delete from campus"
                className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-label="Hide card while following"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bus inspector"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 border-y border-current/10 py-2 flex-wrap">
          <span className="text-xs font-mono-tabular font-extrabold">
            Seats: {riders.length} / {bus.capacity}
          </span>
          {!playModeActive && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleFollow}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
                  followSelected
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Compass className="w-3 h-3" />
                <span>{followSelected ? 'Following' : 'Follow'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleFirstPerson}
                aria-pressed={firstPersonMode}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
                  firstPersonMode
                    ? themeTokens.accentSecondary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Video className="w-3 h-3" />
                <span>{firstPersonMode ? 'Exit 1st' : '1st POV'}</span>
              </button>
            </div>
          )}
        </div>

        <MeterRow
          label="30-Seat Cabin"
          value={(riders.length / bus.capacity) * 100}
          color="#2C8E99"
          themeTokens={themeTokens}
        />

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <Users className={`w-3.5 h-3.5 ${themeTokens.accentPrimaryText}`} />
            <span>Passengers ({riders.length})</span>
          </div>
          {riders.length === 0 ? (
            <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
              No passengers aboard right now.
            </p>
          ) : (
            <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
              {riders.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectEntity({ type: 'npc', id: r.id })}
                  className={`w-full flex items-center justify-between text-left px-2.5 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-xs cursor-pointer`}
                >
                  <span className="font-bold truncate">{r.name}</span>
                  <span className={`text-[11px] font-bold ${themeTokens.inkMuted} shrink-0 ml-2`}>
                    Seat {r.busSeatIndex + 1}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={`text-[10px] ${themeTokens.inkMuted} font-mono-tabular pt-1 border-t border-current/10`}>
          12.0m Campus Shuttle · Right-Lane Yield
        </div>
      </aside>
    );
  }

  if (selectedRef.type === 'car') {
    const car = sim.cars.find((c) => c.id === selectedRef.id);
    if (!car) return null;
    const driver = car.driverId ? sim.npcs.find((n) => n.id === car.driverId) : null;

    return (
      <aside
        aria-label="Campus car inspector"
        className={`fixed ${posClass} z-20 w-[310px] max-w-[92vw] rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-4 space-y-3 pointer-events-auto`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Car className={`w-5 h-5 ${themeTokens.accentPrimaryText} shrink-0`} />
            <div>
              <h2 className="font-display text-base font-bold">
                {car.loopType === 'coastal' ? 'Borgundvegen Car' : 'Campus Loop Car'}
              </h2>
              <p className={`text-xs font-bold ${themeTokens.inkMuted}`}>
                Speed {(car.speed * 3.6).toFixed(0)} km/h
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {deletable && (
              <button
                type="button"
                onClick={() => onDeleteEntity(selectedRef)}
                aria-label="Delete car"
                title="Delete from campus"
                className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-label="Hide card while following"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close car inspector"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {!playModeActive && (
          <div className="flex items-center gap-1.5 border-y border-current/10 py-2">
            <button
              type="button"
              onClick={onToggleFollow}
              className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                followSelected
                  ? themeTokens.accentPrimary
                  : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{followSelected ? 'Following' : 'Follow Car'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleFirstPerson}
              aria-pressed={firstPersonMode}
              className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                firstPersonMode
                  ? themeTokens.accentSecondary
                  : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>{firstPersonMode ? 'Exit 1st' : '1st POV'}</span>
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-xs font-extrabold">Driver</div>
          {driver ? (
            <button
              type="button"
              onClick={() => onSelectEntity({ type: 'npc', id: driver.id })}
              className={`w-full text-left px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-xs cursor-pointer`}
            >
              <div className="font-extrabold">{driver.name}</div>
              <div className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                {driver.role} · Click to inspect driver
              </div>
            </button>
          ) : (
            <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
              Passing Ålesund commuter vehicle.
            </p>
          )}
        </div>
      </aside>
    );
  }

  if (selectedRef.type === 'bike') {
    const bike = sim.bikes.find((b) => b.id === selectedRef.id);
    if (!bike) return null;
    const rider = bike.riderId ? sim.npcs.find((n) => n.id === bike.riderId) : null;

    return (
      <aside
        aria-label="Campus bicycle inspector"
        className={`fixed ${posClass} z-20 w-[310px] max-w-[92vw] rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-4 space-y-3 pointer-events-auto`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bike className={`w-5 h-5 ${themeTokens.accentSecondaryText} shrink-0`} />
            <div>
              <h2 className="font-display text-base font-bold">Campus Bicycle</h2>
              <p className={`text-xs font-bold ${themeTokens.inkMuted}`}>
                Speed {(bike.speed * 3.6).toFixed(0)} km/h · Walkway Loop
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {deletable && (
              <button
                type="button"
                onClick={() => onDeleteEntity(selectedRef)}
                aria-label="Delete bicycle"
                title="Delete from campus"
                className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-label="Hide card while following"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bicycle inspector"
              className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {!playModeActive && (
          <div className="flex items-center gap-1.5 border-y border-current/10 py-2">
            <button
              type="button"
              onClick={onToggleFollow}
              className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                followSelected
                  ? themeTokens.accentPrimary
                  : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{followSelected ? 'Following' : 'Follow Bike'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleFirstPerson}
              aria-pressed={firstPersonMode}
              className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                firstPersonMode
                  ? themeTokens.accentSecondary
                  : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>{firstPersonMode ? 'Exit 1st' : '1st POV'}</span>
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-xs font-extrabold">Cyclist</div>
          {rider ? (
            <button
              type="button"
              onClick={() => onSelectEntity({ type: 'npc', id: rider.id })}
              className={`w-full text-left px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-xs cursor-pointer`}
            >
              <div className="font-extrabold">{rider.name}</div>
              <div className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                {rider.role} · Click to inspect rider
              </div>
            </button>
          ) : (
            <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>Parked campus bike.</p>
          )}
        </div>
      </aside>
    );
  }

  // Static / World Hitbox Entity
  const hb = sim.hitboxes.find((h) => h.id === selectedRef.id);
  if (!hb) return null;

  const insideNpcs = sim.npcs.filter(
    (n) => n.state === 'inside_building' && n.insideBuildingId === hb.id,
  );
  const nearbyNpcs = sim.npcs.filter(
    (n) =>
      n.state !== 'inside_building' &&
      n.state !== 'driving_car' &&
      n.state !== 'riding_bus' &&
      (n.targetEntityId === hb.id || Math.hypot(n.x - hb.x, n.z - hb.z) < hb.radius + 5.5),
  );

  const interiorSpec = getBuildingInteriorSpec(hb.id);
  const isPeeking = peekBuildingId === hb.id;

  return (
    <aside
      aria-label={`Landmark inspector for ${hb.label}`}
      className={`fixed ${posClass} z-20 w-[316px] max-w-[92vw] ${maxHeightClass} overflow-y-auto rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-4 space-y-3 pointer-events-auto`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <MapPin className={`w-4 h-4 ${themeTokens.accentPrimaryText} mt-1 shrink-0`} />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold leading-snug truncate">{hb.label}</h2>
            <p className={`text-xs font-extrabold ${themeTokens.accentPrimaryText}`}>{hb.labelNo}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {deletable && (
            <button
              type="button"
              onClick={() => onDeleteEntity(selectedRef)}
              aria-label={`Delete ${hb.label}`}
              title="Delete from campus"
              className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer hover:brightness-105`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label="Hide card"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close landmark inspector"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <p className={`text-xs font-semibold ${themeTokens.inkMuted} leading-relaxed`}>
        {hb.description}
      </p>

      <div className={`text-[11px] font-mono-tabular font-bold ${themeTokens.inkMuted} ${themeTokens.surfaceAlt} ${themeTokens.border} rounded-xl p-2.5 space-y-0.5`}>
        <div className="flex items-center justify-between">
          <span className="capitalize">
            {hb.kind.replace('_', ' ')} · {hb.solidForWalkers ? 'Campus Landmark' : 'Open Grounds'}
          </span>
          <span className="text-[10px] font-sans font-extrabold">
            {movable ? '✋ Hold 0.4s to move' : '🏛️ Fixed'}
          </span>
        </div>
        <div>
          {hb.shape === 'obb'
            ? `Footprint ${(hb.halfW * 2).toFixed(1)}m × ${(hb.halfD * 2).toFixed(1)}m`
            : `Campus area · ${(hb.radius * 2).toFixed(1)}m span`}
        </div>
        {hb.entrances && hb.entrances.length > 0 && (
          <div className="text-[10px] font-sans font-bold text-emerald-700">
            🚪 {hb.entrances.length} active entrance{hb.entrances.length > 1 ? 's' : ''}
          </div>
        )}
      </div>

      {!playModeActive && interiorSpec && onTogglePeekInterior && (
        <div className="space-y-1.5">
          <button
            type="button"
            data-testid="peek-interior-btn"
            onClick={() => onTogglePeekInterior(hb.id)}
            aria-pressed={isPeeking}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
              isPeeking
                ? themeTokens.accentSecondary
                : `${themeTokens.accentPrimary} hover:brightness-105`
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <DoorOpen className="w-4 h-4 shrink-0" />
              <span>{isPeeking ? 'Close Interior View' : 'Peek Inside Interior'}</span>
            </span>
            <span className="text-[10px] opacity-90">
              {interiorSpec.availableFloors.length} levels ·{' '}
              {getInteriorLevel(interiorSpec, isPeeking ? peekFloor : 0).furniture.length} items
            </span>
          </button>

          {isPeeking && interiorSpec.availableFloors.length > 1 && onChangePeekFloor && (
            <div
              data-testid="peek-floor-switcher"
              className={`rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2 space-y-1.5`}
            >
              <div className="flex items-center justify-between text-[10px] font-extrabold">
                <span>Viewing Level</span>
                <span className={themeTokens.accentPrimaryText}>{floorTitle(peekFloor)}</span>
              </div>
              <div className="grid grid-cols-4 gap-1" role="group" aria-label="Interior level selector">
                {interiorSpec.availableFloors.map((f) => {
                  const code = floorCode(f);
                  const active = peekFloor === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      data-testid={`peek-floor-${code}`}
                      onClick={() => onChangePeekFloor(f)}
                      aria-label={`View floor ${floorTitle(f)}`}
                      aria-pressed={active}
                      className={`py-1 px-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                        active
                          ? themeTokens.accentPrimary
                          : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {(hb.kind === 'building' || hb.kind === 'house' || hb.kind === 'boathouse') && (
        <div className="space-y-1.5 pt-1 border-t border-current/10">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <Building2 className={`w-3.5 h-3.5 ${themeTokens.accentSecondaryText}`} />
            <span>Inside Building ({insideNpcs.length})</span>
          </div>
          {insideNpcs.length === 0 ? (
            <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
              Everyone from this hall is out on campus right now.
            </p>
          ) : (
            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
              {insideNpcs.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectEntity({ type: 'npc', id: n.id })}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-xs cursor-pointer`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold truncate">{n.name}</span>
                    <span className={`text-[10px] font-extrabold ${themeTokens.accentSecondaryText} shrink-0`}>
                      {floorCode(n.insideFloor ?? 0)}
                    </span>
                  </div>
                  <div className={`text-[11px] font-semibold ${themeTokens.inkMuted} truncate`}>
                    {n.currentWillEn}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-1.5 pt-1 border-t border-current/10">
        <div className="text-xs font-extrabold">Nearby Outside ({nearbyNpcs.length})</div>
        {nearbyNpcs.length === 0 ? (
          <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
            No citizens right beside this spot yet.
          </p>
        ) : (
          <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
            {nearbyNpcs.slice(0, 8).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectEntity({ type: 'npc', id: n.id })}
                className={`w-full text-left px-2.5 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-xs cursor-pointer`}
              >
                <div className="font-bold">{n.name}</div>
                <div className={`text-[11px] font-semibold ${themeTokens.inkMuted} truncate`}>
                  {n.currentWillEn}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
