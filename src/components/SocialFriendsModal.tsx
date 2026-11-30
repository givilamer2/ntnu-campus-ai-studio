import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Mail,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { FriendEntry, HumanPlayerState, InboxMessage } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface SocialFriendsModalProps {
  open: boolean;
  myPlayer: HumanPlayerState;
  myUid: string | null;
  remotePlayers: HumanPlayerState[];
  friendships: FriendEntry[];
  inbox: InboxMessage[];
  themeTokens: CampusThemeTokens;
  onSignInGoogle: () => void;
  onAddFriend: (target: HumanPlayerState) => Promise<boolean>;
  onRespondFriend: (friendshipId: string, accept: boolean) => Promise<boolean>;
  onRemoveFriend: (friendshipId: string) => Promise<boolean>;
  onSendInboxMessage: (recipientUid: string, msg: string) => Promise<boolean>;
  onMarkInboxRead: (messageId: string) => void;
  onClose: () => void;
}

export const SocialFriendsModal: React.FC<SocialFriendsModalProps> = ({
  open,
  myPlayer,
  myUid,
  remotePlayers,
  friendships,
  inbox,
  themeTokens,
  onSignInGoogle,
  onAddFriend,
  onRespondFriend,
  onRemoveFriend,
  onSendInboxMessage,
  onMarkInboxRead,
  onClose,
}) => {
  const [tab, setTab] = useState<'friends' | 'discover' | 'inbox'>('friends');
  const [composeTargetUid, setComposeTargetUid] = useState<string>('');
  const [composeText, setComposeText] = useState('');
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });

  if (!open) return null;

  const acceptedFriends = friendships.filter((f) => f.status === 'accepted');
  const pendingIncoming = friendships.filter(
    (f) => f.status === 'pending' && f.requesterUid !== myUid,
  );
  const pendingOutgoing = friendships.filter(
    (f) => f.status === 'pending' && f.requesterUid === myUid,
  );
  const unreadCount = inbox.filter((m) => m.recipientUid === myUid && !m.read).length;

  const discoverPlayers = remotePlayers.filter(
    (p) => p.ownerUid && p.ownerUid !== 'guest' && p.ownerUid !== myUid,
  );

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await window.Notification.requestPermission();
      setNotifPerm(perm);
    } catch {
      // ignore
    }
  };

  const handleSendDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = composeTargetUid || acceptedFriends[0]?.otherUid || '';
    if (!target || !composeText.trim()) return;
    const ok = await onSendInboxMessage(target, composeText);
    if (ok) {
      setComposeText('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-friends-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-3 pointer-events-auto"
    >
      <div
        className={`w-full max-w-[520px] max-h-[86vh] flex flex-col rounded-3xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 p-4 pb-3 border-b border-current/10">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-2xl ${themeTokens.accentSecondary} flex items-center justify-center shrink-0`}>
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 id="social-friends-title" className="font-display text-lg font-bold leading-tight">
                Campus Friends & Inbox
              </h2>
              <p className={`text-[11px] font-semibold ${themeTokens.inkMuted}`}>
                Add friends, see who’s online on campus, and send offline inbox messages.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close friends modal"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Signed-in check */}
        {!myUid ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-sm font-bold">
              Sign in with Google or Apple to save friends across devices, get online alerts, and exchange inbox messages!
            </p>
            <button
              type="button"
              onClick={onSignInGoogle}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold ${themeTokens.accentPrimary} cursor-pointer`}
            >
              Sign in with Google
            </button>
          </div>
        ) : (
          <>
            {/* Navigation Tabs + Notification Bell */}
            <div className="px-4 py-2 flex items-center justify-between gap-2 border-b border-current/10 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className={`px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                    tab === 'friends'
                      ? themeTokens.accentPrimary
                      : `${themeTokens.surfaceAlt} ${themeTokens.border}`
                  }`}
                >
                  Friends ({acceptedFriends.length}
                  {pendingIncoming.length > 0 ? ` +${pendingIncoming.length}` : ''})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('discover')}
                  className={`px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer ${
                    tab === 'discover'
                      ? themeTokens.accentPrimary
                      : `${themeTokens.surfaceAlt} ${themeTokens.border}`
                  }`}
                >
                  Find Players ({discoverPlayers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('inbox')}
                  className={`px-2.5 py-1 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1 ${
                    tab === 'inbox'
                      ? themeTokens.accentPrimary
                      : `${themeTokens.surfaceAlt} ${themeTokens.border}`
                  }`}
                >
                  <Mail className="w-3 h-3" />
                  <span>Inbox{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
                </button>
              </div>

              {notifPerm !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  disabled={notifPerm === 'granted'}
                  className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[10px] font-extrabold cursor-pointer ${
                    notifPerm === 'granted'
                      ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30'
                      : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  {notifPerm === 'granted' ? (
                    <>
                      <Bell className="w-3 h-3" />
                      <span>Alerts On</span>
                    </>
                  ) : (
                    <>
                      <BellOff className="w-3 h-3" />
                      <span>Enable Alerts</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {tab === 'friends' && (
                <>
                  {pendingIncoming.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700">
                        Friend Requests
                      </div>
                      {pendingIncoming.map((fr) => (
                        <div
                          key={fr.friendshipId}
                          className={`flex items-center justify-between gap-2 rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5`}
                        >
                          <div>
                            <div className="font-extrabold">{fr.otherName}</div>
                            <div className={`text-[10px] font-semibold ${themeTokens.inkMuted}`}>
                              Wants to be campus friends
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void onRespondFriend(fr.friendshipId, true)}
                              className="px-2.5 py-1 rounded-xl bg-emerald-500 text-white font-extrabold cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRespondFriend(fr.friendshipId, false)}
                              className={`px-2 py-1 rounded-xl ${themeTokens.accentDanger} font-extrabold cursor-pointer`}
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {acceptedFriends.length === 0 ? (
                    <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-4 text-center space-y-2`}>
                      <p className="font-bold">No friends added yet.</p>
                      <p className={`text-[11px] ${themeTokens.inkMuted}`}>
                        Switch to “Find Players” to connect with fellow students in Play Mode!
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {acceptedFriends.map((fr) => (
                        <div
                          key={fr.friendshipId}
                          className={`flex items-center justify-between gap-2 rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                fr.online ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="font-extrabold truncate">{fr.otherName}</div>
                              <div className={`text-[10px] font-bold ${fr.online ? 'text-emerald-700' : themeTokens.inkMuted}`}>
                                {fr.online ? 'Online in Play Mode' : 'Offline / AI Roaming'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setComposeTargetUid(fr.otherUid);
                                setTab('inbox');
                              }}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondary} cursor-pointer flex items-center gap-1`}
                            >
                              <Mail className="w-3 h-3" />
                              <span>Message</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRemoveFriend(fr.friendshipId)}
                              aria-label={`Remove ${fr.otherName}`}
                              className={`p-1.5 rounded-xl ${themeTokens.accentDanger} cursor-pointer`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {pendingOutgoing.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-current/10">
                      <div className={`text-[10px] font-extrabold ${themeTokens.inkMuted}`}>
                        Sent Requests ({pendingOutgoing.length})
                      </div>
                      {pendingOutgoing.map((fr) => (
                        <div
                          key={fr.friendshipId}
                          className={`flex items-center justify-between rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-2.5 py-1.5`}
                        >
                          <span className="font-bold">{fr.otherName}</span>
                          <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Pending...</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {tab === 'discover' && (
                <div className="space-y-2">
                  {discoverPlayers.length === 0 ? (
                    <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-4 text-center`}>
                      <p className="font-bold">No other signed-in players on campus right now.</p>
                      <p className={`text-[11px] ${themeTokens.inkMuted} mt-1`}>
                        Invite friends to open the app, sign in, and join Play Mode as {myPlayer.name}’s classmates!
                      </p>
                    </div>
                  ) : (
                    discoverPlayers.map((p) => {
                      const existing = friendships.find((f) => f.otherUid === p.ownerUid);
                      const isOnline =
                        p.isHumanControlled && Date.now() - p.updatedMs < 30000;
                      return (
                        <div
                          key={p.playerId}
                          className={`flex items-center justify-between gap-2 rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5`}
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold flex items-center gap-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span className="truncate">{p.name}</span>
                            </div>
                            <div className={`text-[10px] font-semibold ${themeTokens.inkMuted} truncate`}>
                              {p.role} · {isOnline ? 'Online' : 'Roaming'}
                            </div>
                          </div>

                          {existing ? (
                            <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted} px-2`}>
                              {existing.status === 'accepted' ? 'Friends ✓' : 'Pending'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void onAddFriend(p)}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer shrink-0`}
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Add Friend</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === 'inbox' && (
                <div className="space-y-3">
                  {/* Compose form */}
                  {acceptedFriends.length > 0 && (
                    <form
                      onSubmit={(e) => void handleSendDirect(e)}
                      className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2`}
                    >
                      <div className="flex items-center gap-2">
                        <label htmlFor="inbox-recipient" className="text-[11px] font-extrabold shrink-0">
                          To:
                        </label>
                        <select
                          id="inbox-recipient"
                          value={composeTargetUid || acceptedFriends[0].otherUid}
                          onChange={(e) => setComposeTargetUid(e.target.value)}
                          className={`flex-1 px-2 py-1 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
                        >
                          {acceptedFriends.map((fr) => (
                            <option key={fr.otherUid} value={fr.otherUid}>
                              {fr.otherName} {fr.online ? '(Online)' : '(Offline)'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={280}
                          value={composeText}
                          onChange={(e) => setComposeText(e.target.value)}
                          placeholder="Leave a message in their campus inbox..."
                          className={`flex-1 px-2.5 py-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-xs font-bold focus:outline-none`}
                        />
                        <button
                          type="submit"
                          aria-label="Send inbox message"
                          className={`p-2 rounded-xl ${themeTokens.accentSecondary} cursor-pointer shrink-0`}
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Messages Feed */}
                  {inbox.length === 0 ? (
                    <p className={`text-center py-4 font-semibold ${themeTokens.inkMuted}`}>
                      Your campus inbox is empty.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {inbox.map((m) => {
                        const incoming = m.recipientUid === myUid;
                        return (
                          <div
                            key={m.messageId}
                            onClick={() => {
                              if (incoming && !m.read) onMarkInboxRead(m.messageId);
                            }}
                            className={`rounded-2xl p-2.5 border transition-colors ${
                              incoming && !m.read
                                ? `${themeTokens.surface} border-amber-500 ring-1 ring-amber-400/30 cursor-pointer`
                                : `${themeTokens.surfaceAlt} ${themeTokens.border}`
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold">
                              <span className={incoming ? themeTokens.accentPrimaryText : themeTokens.inkMuted}>
                                {incoming ? `From ${m.senderName}` : 'Sent by you'}
                                {incoming && !m.read && ' · NEW'}
                              </span>
                              <span className={themeTokens.inkMuted}>{m.createdAtLabel}</span>
                            </div>
                            <p className="font-bold mt-0.5 break-words">{m.message}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
