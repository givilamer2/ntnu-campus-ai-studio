import React, { useState } from 'react';
import {
  Activity,
  Ban,
  Car,
  Compass,
  Database,
  Eraser,
  Hammer,
  MapPin,
  MessageSquare,
  Move,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type {
  CampusBanEntry,
  CampusNoteItem,
  CampusRoleEntry,
  CampusStoryItem,
  HumanChatEntry,
  HumanPlayerState,
} from '../sim/types';
import type { CampusThemeTokens } from '../theme';

type AdminTab = 'players' | 'world' | 'moderation';

interface AdminPanelModalProps {
  open: boolean;
  isAdmin: boolean;
  localPlayerId: string | null;
  playModeActive: boolean;
  players: HumanPlayerState[];
  remoteBuildsCount: number;
  chats: HumanChatEntry[];
  notes: CampusNoteItem[];
  stories: CampusStoryItem[];
  rolesList: CampusRoleEntry[];
  bansList: CampusBanEntry[];
  themeTokens: CampusThemeTokens;
  onClose: () => void;
  onMovePlayer: (playerId: string, x: number, z: number) => Promise<boolean>;
  onDeletePlayer: (playerId: string) => Promise<boolean>;
  onKickPlayer: (playerId: string, reason?: string) => Promise<boolean>;
  onBanAccount: (uid: string, email?: string, reason?: string) => Promise<boolean>;
  onUnbanAccount: (uid: string) => Promise<boolean>;
  onSetRole: (uid: string, email: string, grantAdmin: boolean) => Promise<boolean>;
  onPurgeStalePlayers: (opts?: { includeGuests?: boolean; maxAgeMinutes?: number }) => Promise<number>;
  onUnstickTraffic: () => void;
  onClearAllBuilds: () => Promise<number>;
  onDeleteChat: (chatId: string) => Promise<boolean>;
  onDeleteNote: (noteId: string) => Promise<boolean>;
  onDeleteStory: (storyId: string) => Promise<boolean>;
  onRunBackup: () => Promise<{ ok: boolean; file: string | null }>;
  onSwitchCreatorMode: () => void;
  onSwitchPlayMode: () => void;
  onTeleportTo: (x: number, z: number, label: string) => void;
}

const TELEPORT_PRESETS = [
  { label: 'Ankeret Plaza Center', x: 0, z: 14, emoji: '⚓' },
  { label: 'Wardrobe Tent (Klesteltet)', x: 26, z: 24, emoji: '👕' },
  { label: 'NMK South Pier', x: 48, z: 62, emoji: '🌊' },
  { label: 'North Road Roundabout', x: -34, z: -48, emoji: '🛣️' },
  { label: 'Borgundfjorden Boathouses', x: -102, z: 22, emoji: '⛵' },
];

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  isAdmin,
  localPlayerId,
  playModeActive,
  players,
  remoteBuildsCount,
  chats,
  notes,
  stories,
  rolesList,
  bansList,
  themeTokens,
  onClose,
  onMovePlayer,
  onDeletePlayer,
  onKickPlayer,
  onBanAccount,
  onUnbanAccount,
  onSetRole,
  onPurgeStalePlayers,
  onUnstickTraffic,
  onClearAllBuilds,
  onDeleteChat,
  onDeleteNote,
  onDeleteStory,
  onRunBackup,
  onSwitchCreatorMode,
  onSwitchPlayMode,
  onTeleportTo,
}) => {
  const [tab, setTab] = useState<AdminTab>('players');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualUid, setManualUid] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [banReason, setBanReason] = useState('Campus rules violation');

  if (!open || !isAdmin) return null;

  const now = Date.now();

  const handlePurge = async () => {
    setBusy(true);
    setStatusMsg(null);
    const removed = await onPurgeStalePlayers({ includeGuests: true });
    setStatusMsg(`Purged ${removed} guest player record${removed === 1 ? '' : 's'}.`);
    setBusy(false);
  };

  const handleClearBuilds = async () => {
    setBusy(true);
    setStatusMsg(null);
    const cleared = await onClearAllBuilds();
    setStatusMsg(`Removed ${cleared} built item${cleared === 1 ? '' : 's'} from campus.`);
    setBusy(false);
  };

  const handleRunBackup = async () => {
    setBusy(true);
    setStatusMsg(null);
    const result = await onRunBackup();
    setStatusMsg(
      result.ok
        ? `Database backup created: ${result.file ?? 'on the data volume'}`
        : 'Backup could not be created. Check the server logs.',
    );
    setBusy(false);
  };

  const handleGrantManualAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUid.trim()) return;
    setBusy(true);
    const ok = await onSetRole(manualUid.trim(), manualEmail.trim(), true);
    if (ok) {
      setStatusMsg(`Granted admin privileges to UID ${manualUid.trim()}.`);
      setManualUid('');
      setManualEmail('');
    }
    setBusy(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 pointer-events-auto"
    >
      <div
        className={`w-full max-w-[680px] max-h-[88vh] flex flex-col rounded-3xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 p-4 pb-3 border-b border-current/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="admin-panel-title" className="font-display text-lg font-bold leading-tight truncate">
                Admin Control Center
              </h2>
              <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
                Move/delete players, kick/ban accounts, promote admins, and moderate live campus data.
              </p>
            </div>
          </div>

          <a
            href={`https://${window.location.hostname}:9443/`}
            target="_blank"
            rel="noreferrer"
            title="Open the VM resource monitor"
            aria-label="Open VM resource monitor"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-amber-500 text-white hover:brightness-105 transition-all shrink-0"
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">VM Monitor</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2.5 flex items-center gap-1.5 border-b border-current/10 pb-2.5 flex-wrap">
          {(
            [
              { id: 'players', label: `Players (${players.length})`, icon: Users },
              { id: 'world', label: 'World & Traffic', icon: Compass },
              { id: 'moderation', label: `Moderation & Roles (${bansList.length} bans)`, icon: MessageSquare },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                  active
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {statusMsg && (
          <div className="mx-4 mt-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-1.5 text-xs font-bold text-emerald-900">
            {statusMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'players' && (
            <>
              <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 flex items-center justify-between gap-2 flex-wrap`}>
                <div className="text-xs">
                  <div className="font-extrabold">Clean Up Guest Players</div>
                  <div className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                    Removes temporary guest spawns only. Signed-in student accounts are never deleted.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePurge()}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${themeTokens.accentDanger} cursor-pointer shrink-0`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Purge Guests</span>
                </button>
              </div>

              {players.length === 0 ? (
                <p className={`text-xs font-semibold ${themeTokens.inkMuted} text-center py-6`}>
                  No active or stored campus players right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {players.map((p) => {
                    const isSelf = p.playerId === localPlayerId;
                    const ageMin = Math.max(0, Math.round((now - p.updatedMs) / 60000));
                    const isGuest = !p.ownerUid || p.ownerUid === 'guest';
                    const isPromotedAdmin = !isGuest && rolesList.some((r) => r.uid === p.ownerUid && r.role === 'admin');
                    const isBannedUid = !isGuest && bansList.some((b) => b.uid === p.ownerUid);

                    return (
                      <div
                        key={p.playerId}
                        className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-3 py-2.5 text-xs space-y-2`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  p.isHumanControlled ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span className="font-extrabold truncate">{p.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-black/10 text-[10px] font-extrabold">
                                {p.personality.mbti || 'ENFP'}
                              </span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500 text-white text-[10px] font-extrabold">
                                  You
                                </span>
                              )}
                              {isGuest && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-900 text-[10px] font-extrabold">
                                  Guest
                                </span>
                              )}
                              {isPromotedAdmin && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-extrabold">
                                  Admin
                                </span>
                              )}
                              {isBannedUid && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold">
                                  Banned
                                </span>
                              )}
                            </div>
                            <div className={`text-[10px] font-mono-tabular ${themeTokens.inkMuted} truncate mt-0.5`}>
                              {p.playerId} · uid:{p.ownerUid} · ({Math.round(p.x)}, {Math.round(p.z)}) · {ageMin}m ago
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onTeleportTo(p.x, p.z, p.name);
                              onClose();
                            }}
                            title="Jump camera / teleport to player"
                            className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Jump</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-current/10">
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onMovePlayer(p.playerId, 0, 14);
                              if (ok) setStatusMsg(`Moved "${p.name}" to Ankeret Plaza.`);
                            }}
                            className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
                          >
                            <Move className="w-3 h-3" />
                            <span>Move Plaza</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onKickPlayer(p.playerId, 'Kicked from Play Mode by admin.');
                              if (ok) setStatusMsg(`Kicked "${p.name}" out of Play Mode.`);
                            }}
                            className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer`}
                          >
                            <UserMinus className="w-3 h-3" />
                            <span>Kick</span>
                          </button>

                          {!isGuest && !isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isBannedUid) {
                                    const ok = await onUnbanAccount(p.ownerUid);
                                    if (ok) setStatusMsg(`Unbanned account ${p.ownerUid}.`);
                                  } else {
                                    const ok = await onBanAccount(p.ownerUid, '', banReason);
                                    if (ok) setStatusMsg(`Banned account ${p.ownerUid} (${p.name}).`);
                                  }
                                }}
                                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${
                                  isBannedUid ? themeTokens.surface : themeTokens.accentDanger
                                } ${themeTokens.border} cursor-pointer`}
                              >
                                <Ban className="w-3 h-3" />
                                <span>{isBannedUid ? 'Unban' : 'Ban Account'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await onSetRole(p.ownerUid, '', !isPromotedAdmin);
                                  if (ok) {
                                    setStatusMsg(
                                      !isPromotedAdmin
                                        ? `Promoted ${p.name} (${p.ownerUid}) to Admin.`
                                        : `Revoked Admin from ${p.name}.`,
                                    );
                                  }
                                }}
                                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondary} cursor-pointer`}
                              >
                                <ShieldCheck className="w-3 h-3" />
                                <span>{isPromotedAdmin ? 'Revoke Admin' : 'Make Admin'}</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onDeletePlayer(p.playerId);
                              if (ok) setStatusMsg(`Deleted player "${p.name}".`);
                            }}
                            aria-label={`Delete player ${p.name}`}
                            className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentDanger} cursor-pointer ml-auto`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'world' && (
            <div className="space-y-3">
              {/* Instant Mode Switch */}
              <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 flex items-center justify-between gap-2 flex-wrap`}>
                <div className="text-xs">
                  <div className="font-extrabold">Instant Mode Switch</div>
                  <div className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                    Switch freely between Creator Mode & Play Mode anytime.
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSwitchCreatorMode();
                      onClose();
                    }}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      !playModeActive
                        ? themeTokens.accentPrimary
                        : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                    }`}
                  >
                    <Hammer className="w-3.5 h-3.5" />
                    <span>Creator Mode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSwitchPlayMode();
                      onClose();
                    }}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      playModeActive
                        ? themeTokens.accentSecondary
                        : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Play Mode</span>
                  </button>
                </div>
              </div>

              {/* Traffic & Build Maintenance */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onUnstickTraffic();
                    setStatusMsg('Cleared traffic deadlocks & pushed stalled cars/buses forward.');
                  }}
                  className={`flex items-center gap-2 p-3 rounded-2xl text-left ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
                >
                  <Car className="w-5 h-5 text-cyan-600 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold">Unstick All Vehicles</div>
                    <div className={`text-[10px] font-semibold ${themeTokens.inkMuted}`}>
                      Nudge any waiting cars & buses smoothly.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClearBuilds()}
                  className={`flex items-center gap-2 p-3 rounded-2xl text-left ${themeTokens.accentDanger} cursor-pointer`}
                >
                  <Trash2 className="w-5 h-5 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold">
                      Clear All Built Props ({remoteBuildsCount})
                    </div>
                    <div className="text-[10px] font-semibold opacity-80">
                      Deletes all synced community builds.
                    </div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunBackup()}
                className={`w-full flex items-center gap-2 p-3 rounded-2xl text-left ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer disabled:opacity-60`}
              >
                <Database className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <div className="text-xs font-extrabold">Back Up Database Now</div>
                  <div className={`text-[10px] font-semibold ${themeTokens.inkMuted}`}>
                    Creates a consistent SQLite snapshot on the data volume.
                  </div>
                </div>
              </button>

              {/* Teleport Presets */}
              <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 space-y-2`}>
                <div className="text-xs font-extrabold">Quick Teleport / Camera Jump</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {TELEPORT_PRESETS.map((spot) => (
                    <button
                      key={spot.label}
                      type="button"
                      onClick={() => {
                        onTeleportTo(spot.x, spot.z, spot.label);
                        onClose();
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-bold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer text-left`}
                    >
                      <span className="truncate">
                        {spot.emoji} {spot.label}
                      </span>
                      <span className={`text-[10px] font-mono-tabular ${themeTokens.inkMuted}`}>
                        ({spot.x}, {spot.z})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'moderation' && (
            <div className="space-y-3 text-xs">
              {/* Promote Admin by UID */}
              <form
                onSubmit={handleGrantManualAdmin}
                className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 space-y-2`}
              >
                <div className="font-extrabold">Admin Roles ({rolesList.length} promoted)</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    value={manualUid}
                    onChange={(e) => setManualUid(e.target.value)}
                    placeholder="Account UID"
                    aria-label="Account UID to grant admin"
                    className={`flex-1 min-w-[140px] px-2.5 py-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
                  />
                  <input
                    type="text"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="Optional email label"
                    aria-label="Optional email label"
                    className={`flex-1 min-w-[140px] px-2.5 py-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
                  />
                  <button
                    type="submit"
                    disabled={busy || !manualUid.trim()}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${themeTokens.accentSecondary} cursor-pointer disabled:opacity-50`}
                  >
                    Grant Admin
                  </button>
                </div>
                {rolesList.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {rolesList.map((r) => (
                      <div
                        key={r.uid}
                        className={`flex items-center justify-between gap-2 rounded-xl ${themeTokens.surface} ${themeTokens.border} px-2.5 py-1`}
                      >
                        <div className="truncate">
                          <span className="font-extrabold">{r.email || r.uid}</span>
                          <span className={`ml-1.5 font-mono-tabular text-[10px] ${themeTokens.inkMuted}`}>
                            ({r.uid})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await onSetRole(r.uid, r.email || '', false);
                            if (ok) setStatusMsg(`Revoked admin role from ${r.email || r.uid}.`);
                          }}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${themeTokens.accentDanger} cursor-pointer shrink-0`}
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Active Bans */}
              <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 space-y-2`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-extrabold">Banned Accounts ({bansList.length})</div>
                  <input
                    type="text"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="Default ban reason"
                    aria-label="Default ban reason"
                    className={`px-2 py-1 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-[11px] font-bold w-48`}
                  />
                </div>
                {bansList.length === 0 ? (
                  <div className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                    No banned accounts.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {bansList.map((b) => (
                      <div
                        key={b.uid}
                        className={`flex items-center justify-between gap-2 rounded-xl ${themeTokens.surface} ${themeTokens.border} px-2.5 py-1.5`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-extrabold">{b.email || b.uid}</span>
                          <span className={`ml-1.5 text-[10px] ${themeTokens.inkMuted}`}>— {b.reason}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await onUnbanAccount(b.uid);
                            if (ok) setStatusMsg(`Unbanned ${b.email || b.uid}.`);
                          }}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${themeTokens.accentSecondary} cursor-pointer shrink-0`}
                        >
                          Unban
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="font-extrabold mb-1.5">Recent Campus Chats ({chats.length})</div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {chats.slice(0, 15).map((c) => (
                    <div
                      key={c.chatId}
                      className={`flex items-center justify-between gap-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-2.5 py-1.5`}
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-extrabold">{c.senderName}: </span>
                        <span>{c.message}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteChat(c.chatId)}
                        aria-label={`Delete chat from ${c.senderName}`}
                        className={`p-1 rounded-lg ${themeTokens.accentDanger} cursor-pointer shrink-0`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-extrabold mb-1.5">Guestbook Notes ({notes.length})</div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {notes.slice(0, 12).map((n) => (
                    <div
                      key={n.noteId}
                      className={`flex items-center justify-between gap-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-2.5 py-1.5`}
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-extrabold">{n.authorName}</span> ({n.targetLandmark}):{' '}
                        {n.message}
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteNote(n.noteId)}
                        aria-label={`Delete note by ${n.authorName}`}
                        className={`p-1 rounded-lg ${themeTokens.accentDanger} cursor-pointer shrink-0`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-extrabold mb-1.5">Campus Journal Stories ({stories.length})</div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {stories.slice(0, 12).map((s) => (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between gap-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-2.5 py-1.5`}
                    >
                      <div className="min-w-0 truncate">{s.textEn}</div>
                      <button
                        type="button"
                        onClick={() => void onDeleteStory(s.id)}
                        aria-label="Delete story"
                        className={`p-1 rounded-lg ${themeTokens.accentDanger} cursor-pointer shrink-0`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
