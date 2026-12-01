import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Send,
  Smile,
  Square,
} from 'lucide-react';
import type { HumanChatEntry } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface CampusChatBoxProps {
  chats: HumanChatEntry[];
  localPlayerId?: string | null;
  onSendChat: (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => void;
  onFocusChange?: (focused: boolean) => void;
  disabled?: boolean;
  modalBlocking?: boolean;
  canQuickEmote?: boolean;
  placeholder?: string;
  docked?: boolean;
  alwaysShowInput?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
  themeTokens: CampusThemeTokens;
}

const QUICK_EMOTES = ['👋', '😄', '😂', '❤️', '🔥', '🎉', '👀', '🤝', '☕', '🌧️', '⛵', '🎵'];
const AUTO_HIDE_MS = 11000;
const WAVE_BAR_HEIGHTS = [38, 62, 85, 50, 92, 68, 42, 78, 96, 56, 72, 88, 46, 80, 64, 90, 52, 40];

function formatChatTime(ms: number): string {
  const d = new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now());
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatAudioSeconds(ms?: number): string {
  const sec = Math.max(1, Math.round((ms ?? 2000) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const CampusChatBox: React.FC<CampusChatBoxProps> = ({
  chats,
  localPlayerId,
  onSendChat,
  onFocusChange,
  disabled = false,
  modalBlocking = false,
  canQuickEmote = true,
  placeholder = 'Press Enter to chat...',
  docked = false,
  alwaysShowInput = false,
  onVisibilityChange,
  themeTokens,
}) => {
  const [chatText, setChatText] = useState('');
  const [visible, setVisible] = useState(() => {
    if (alwaysShowInput) return true;
    const latestMs = chats[0]?.createdMs ?? 0;
    return latestMs > 0 && Date.now() - latestMs < AUTO_HIDE_MS;
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [emotesOpen, setEmotesOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [playbackProgress, setPlaybackProgress] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const lastTopChatIdRef = useRef<string | null>(chats[0]?.chatId ?? null);
  const suppressAutoOpenRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recStartMsRef = useRef<number>(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (isHoveredRef.current || isFocusedRef.current || recording) return;
    hideTimerRef.current = window.setTimeout(() => {
      if (!isHoveredRef.current && !isFocusedRef.current && !recording) {
        if (alwaysShowInput) {
          setHistoryOpen(false);
          setEmotesOpen(false);
        } else {
          setVisible(false);
        }
      }
    }, AUTO_HIDE_MS);
  }, [alwaysShowInput, clearHideTimer, recording]);

  const revealChat = useCallback(
    (focusInput = false, showHistory = true) => {
      setVisible(true);
      if (showHistory && chats.length > 0) setHistoryOpen(true);
      scheduleAutoHide();
      if (focusInput) {
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    },
    [chats.length, scheduleAutoHide],
  );

  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [onVisibilityChange, visible]);

  useEffect(() => {
    scheduleAutoHide();
    return clearHideTimer;
  }, [clearHideTimer, scheduleAutoHide]);

  // Reveal the log for other players' messages. Never for NPC replies or for
  // the local player's own send (the send handler explicitly exits the box).
  useEffect(() => {
    const topChat = chats[0];
    const topId = topChat?.chatId ?? null;
    if (!topId || topId === lastTopChatIdRef.current) return;
    lastTopChatIdRef.current = topId;
    const isNpcReply = topChat.playerId.startsWith('npc_');
    const chatPlayerId = localPlayerId
      ? localPlayerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80)
      : null;
    const isOwnMessage = Boolean(chatPlayerId && topChat.playerId === chatPlayerId);
    if (isNpcReply || isOwnMessage || suppressAutoOpenRef.current) return;
    setVisible(true);
    setHistoryOpen(true);
    scheduleAutoHide();
    window.requestAnimationFrame(() => {
      historyEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  }, [chats, localPlayerId, scheduleAutoHide]);

  // Global Enter key shortcut to open & focus chat input (and Esc to close/blur)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (disabled || modalBlocking) return;
      const target = e.target as HTMLElement | null;
      const isOtherInput =
        target &&
        target !== inputRef.current &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isOtherInput) return;

      if (e.key === 'Enter' && document.activeElement !== inputRef.current) {
        e.preventDefault();
        revealChat(true, true);
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        inputRef.current?.blur();
        isFocusedRef.current = false;
        onFocusChange?.(false);
        setHistoryOpen(false);
        setEmotesOpen(false);
        if (!alwaysShowInput) setVisible(false);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [alwaysShowInput, disabled, modalBlocking, onFocusChange, revealChat]);

  useEffect(() => {
    return () => {
      if (recTimerRef.current !== null) window.clearTimeout(recTimerRef.current);
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      }
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
    };
  }, []);

  // MapleStory-style log: only the local player's recent lines, never NPC
  // replies, and only the last handful so the box stays compact.
  const playerChats = useMemo(
    () => chats.filter((c) => !c.playerId.startsWith('npc_')),
    [chats],
  );
  const orderedChats = useMemo(() => playerChats.slice(0, 5).reverse(), [playerChats]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) {
      inputRef.current?.blur();
      isFocusedRef.current = false;
      onFocusChange?.(false);
      if (!alwaysShowInput) setVisible(false);
      return;
    }
    if (disabled) return;
    suppressAutoOpenRef.current = true;
    onSendChat(trimmed);
    setChatText('');
    setEmotesOpen(false);
    setHistoryOpen(false);
    inputRef.current?.blur();
    isFocusedRef.current = false;
    onFocusChange?.(false);
    if (!alwaysShowInput) setVisible(false);
    scheduleAutoHide();
    window.setTimeout(() => {
      suppressAutoOpenRef.current = false;
    }, 250);
  };

  const stopRecording = () => {
    if (recTimerRef.current !== null) {
      window.clearTimeout(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const toggleVoiceRecord = async () => {
    if (disabled) return;
    setRecError(null);
    revealChat(false, true);
    if (recording) {
      stopRecording();
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setRecError('Mic unavailable in this browser');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(
        (m) => MediaRecorder.isTypeSupported(m),
      );
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 12000 })
        : new MediaRecorder(stream);

      const chunks: Blob[] = [];
      recStartMsRef.current = Date.now();
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationMs = Math.min(30000, Math.max(400, Date.now() - recStartMsRef.current));
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl.startsWith('data:audio/') || dataUrl.length > 90000) {
            setRecError('Clip too long (max 30s)');
            return;
          }
          onSendChat('Voice message', dataUrl, durationMs);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setRecording(true);
      recTimerRef.current = window.setTimeout(() => {
        stopRecording();
      }, 30000);
    } catch {
      setRecError('Mic permission denied');
      setRecording(false);
    }
  };

  const toggleVoiceClip = (chatId: string, url: string) => {
    if (playingAudioId === chatId && audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
      setPlayingAudioId(null);
      setPlaybackProgress(0);
      return;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    try {
      const audio = new Audio(url);
      audioElRef.current = audio;
      setPlayingAudioId(chatId);
      setPlaybackProgress(0);
      audio.ontimeupdate = () => {
        if (audio.duration && Number.isFinite(audio.duration)) {
          setPlaybackProgress(Math.min(1, audio.currentTime / audio.duration));
        }
      };
      audio.onended = () => {
        setPlayingAudioId(null);
        setPlaybackProgress(0);
        audioElRef.current = null;
      };
      audio.onerror = () => {
        setPlayingAudioId(null);
        setPlaybackProgress(0);
        audioElRef.current = null;
      };
      void audio.play();
    } catch {
      setPlayingAudioId(null);
      setPlaybackProgress(0);
    }
  };

  const wrapperClass = docked
    ? 'pointer-events-auto relative flex items-center'
    : 'fixed bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-auto';

  if (!visible && !alwaysShowInput) {
    return (
      <div
        onMouseEnter={() => revealChat(false, false)}
        className={wrapperClass}
      >
        <button
          type="button"
          data-testid="chat-collapsed-trigger"
          onClick={() => revealChat(true, true)}
          aria-label="Open campus chatbox (or press Enter)"
          className="cp-btn-ice flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-display font-bold cursor-pointer whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5 text-[#0074D9]" />
          <span>Chat [Enter]</span>
          {playerChats.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#FFE45E] border border-[#7A4A00] text-[#072B52] text-[10px] font-mono-tabular font-black">
              {playerChats.length}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="campus-chatbox"
      onMouseEnter={() => {
        isHoveredRef.current = true;
        clearHideTimer();
      }}
      onMouseLeave={() => {
        isHoveredRef.current = false;
        scheduleAutoHide();
      }}
      className={
        docked
          ? 'pointer-events-auto relative flex items-center gap-1.5'
          : 'fixed bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-auto relative flex items-center gap-1.5'
      }
    >
      {/* Floating Club Penguin Chat Log Popup above the bar */}
      {historyOpen && orderedChats.length > 0 && (
        <div
          data-testid="campus-chat-scroll"
          aria-label="Campus chat history"
          className="absolute bottom-full left-0 mb-2.5 w-[min(92vw,400px)] rounded-3xl border-2 border-[#003E7E] bg-gradient-to-b from-white to-[#EAF7FF] px-3 py-2 space-y-1 max-h-32 overflow-y-auto text-[#072B52] shadow-[0_5px_0_rgba(0,56,114,0.35),0_10px_22px_rgba(0,42,86,0.18)] z-30"
        >
          <div className="flex items-center justify-between border-b-2 border-[#B9E2FF] pb-1">
            <span className="font-display text-[11px] font-bold text-[#0B5C9E]">
              💬 Campus Chat Log
            </span>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              aria-label="Hide chat history"
              className="cp-btn-ice flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold cursor-pointer"
            >
              <span>Close</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
          {orderedChats.map((c) => {
            const isPlayingThis = playingAudioId === c.chatId;
            const progress = isPlayingThis ? playbackProgress : 0;
            const timeLabel = formatChatTime(c.createdMs);
            const seedOffset = c.chatId.charCodeAt(c.chatId.length - 1) || 0;
            if (c.audioDataUrl) {
              return (
                <div
                  key={c.chatId}
                  className="flex flex-col gap-0.5 rounded-2xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[#064E3B]"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold text-emerald-800">
                    <span className="truncate">{c.senderName}</span>
                    <span className="font-mono-tabular text-[9px] text-emerald-700 shrink-0">
                      {timeLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleVoiceClip(c.chatId, c.audioDataUrl!)}
                      aria-label={isPlayingThis ? 'Pause voice note' : 'Play voice note'}
                      className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 cursor-pointer hover:brightness-105 shadow-sm"
                    >
                      {isPlayingThis ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0 flex items-center gap-[2px] h-5" aria-hidden="true">
                      {WAVE_BAR_HEIGHTS.map((_baseH, idx) => {
                        const h = WAVE_BAR_HEIGHTS[(idx + seedOffset) % WAVE_BAR_HEIGHTS.length];
                        const barFrac = (idx + 1) / WAVE_BAR_HEIGHTS.length;
                        const active = isPlayingThis && barFrac <= progress + 0.04;
                        return (
                          <span
                            key={idx}
                            className={`flex-1 rounded-full transition-colors ${
                              active ? 'bg-emerald-500' : 'bg-emerald-200'
                            }`}
                            style={{ height: `${Math.max(22, h)}%` }}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[10px] font-mono-tabular font-bold text-emerald-800 shrink-0">
                      {formatAudioSeconds(c.audioDurationMs)}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={c.chatId}
                className="flex items-baseline justify-between gap-2 rounded-xl border border-[#B9E2FF] bg-white/80 px-2 py-1 text-[11px] leading-snug text-[#072B52]"
              >
                <div className="min-w-0 break-words">
                  <span
                    className="font-extrabold text-[#0074D9]"
                  >
                    {c.senderName.split(' ')[0]}:{' '}
                  </span>
                  <span className="font-bold text-[#123B62]">{c.message}</span>
                </div>
                <span className="font-mono-tabular text-[9px] font-bold text-[#5B7F9E] shrink-0">
                  {timeLabel}
                </span>
              </div>
            );
          })}
          <div ref={historyEndRef} />
        </div>
      )}

      {/* Quick Emote Popover */}
      {canQuickEmote && emotesOpen && (
        <div className="cp-card absolute bottom-full left-0 mb-2.5 flex max-w-[min(92vw,340px)] flex-wrap items-center gap-1.5 rounded-3xl p-2 z-30">
          {QUICK_EMOTES.map((emote) => (
            <button
              key={emote}
              type="button"
              disabled={disabled}
              onClick={() => {
                onSendChat(emote);
                setEmotesOpen(false);
              }}
              className="cp-btn-ice px-2 py-1 rounded-full text-lg leading-none cursor-pointer disabled:opacity-50"
            >
              {emote}
            </button>
          ))}
        </div>
      )}

      {recError && (
        <div
          role="status"
          className="cp-card absolute bottom-full left-1/2 -translate-x-1/2 mb-2 rounded-full px-3 py-0.5 text-[10px] font-extrabold text-rose-700 whitespace-nowrap z-30"
        >
          {recError}
        </div>
      )}

      {/* Classic Club Penguin White Rounded Input Bar inside the Blue Dock */}
      <form onSubmit={handleChatSubmit} className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          aria-label={historyOpen ? 'Hide chat history' : 'Show chat history'}
          title="Chat log"
          className={`hidden p-2 rounded-full cursor-pointer shrink-0 transition-all sm:flex ${
            historyOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
          }`}
        >
          <MessageCircle className="w-3.5 h-3.5" />
        </button>

        {canQuickEmote && (
          <button
            type="button"
            onClick={() => setEmotesOpen((v) => !v)}
            aria-label="Quick emotes"
            title="Quick emojis"
            className={`flex p-2 rounded-full cursor-pointer shrink-0 transition-all ${
              emotesOpen ? 'cp-btn-yellow' : 'cp-btn-ice'
            }`}
          >
            <Smile className="w-3.5 h-3.5" />
          </button>
        )}

        <input
          ref={inputRef}
          type="text"
          maxLength={140}
          disabled={disabled}
          value={chatText}
          onFocus={() => {
            isFocusedRef.current = true;
            onFocusChange?.(true);
            clearHideTimer();
          }}
          onBlur={() => {
            isFocusedRef.current = false;
            onFocusChange?.(false);
            scheduleAutoHide();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && chatText.trim() === '') {
              e.preventDefault();
              e.stopPropagation();
              inputRef.current?.blur();
              isFocusedRef.current = false;
              onFocusChange?.(false);
              if (!alwaysShowInput) setVisible(false);
            }
          }}
          onChange={(e) => {
            setChatText(e.target.value);
            clearHideTimer();
          }}
          placeholder={placeholder}
          aria-label="Say something to campus"
          className={`${docked ? 'w-[184px] shrink-0 sm:w-[260px]' : 'w-[150px] min-[380px]:w-[180px] sm:w-[270px] md:w-[320px]'} px-3.5 py-1.5 rounded-full bg-white border-2 border-[#003E7E] text-[#072B52] placeholder:text-[#3F6D9C] text-sm font-extrabold shadow-[inset_0_2px_4px_rgba(0,62,126,0.14)] focus:outline-none focus:ring-2 focus:ring-[#FFE45E]`}
        />

        <button
          type={chatText.trim() && !recording ? 'submit' : 'button'}
          disabled={disabled}
          onClick={() => {
            if (recording) {
              stopRecording();
            } else if (!chatText.trim()) {
              void toggleVoiceRecord();
            }
          }}
          aria-label={
            recording
              ? 'Stop and send voice clip'
              : chatText.trim()
                ? 'Send chat message'
                : 'Record voice message'
          }
          title={
            recording
              ? 'Tap to stop & send'
              : chatText.trim()
                ? 'Send'
                : 'Record up to 30s'
          }
          className={`${recording ? 'cp-btn-red' : 'cp-btn-yellow'} p-2 rounded-full cursor-pointer shrink-0 disabled:opacity-50`}
        >
          {recording ? (
            <Square className="w-3.5 h-3.5 fill-current" />
          ) : chatText.trim() ? (
            <Send className="w-3.5 h-3.5" />
          ) : (
            <Mic className="w-3.5 h-3.5" />
          )}
        </button>

        {!alwaysShowInput && (
          <button
            type="button"
            onClick={() => {
              inputRef.current?.blur();
              isFocusedRef.current = false;
              onFocusChange?.(false);
              setVisible(false);
            }}
            aria-label="Minimize chatbox"
            title="Minimize chat"
            className="cp-btn-ice p-1.5 rounded-full cursor-pointer shrink-0"
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        )}
      </form>
    </div>
  );
};
