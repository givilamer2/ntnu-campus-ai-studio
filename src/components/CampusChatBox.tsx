import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Send,
  Square,
} from 'lucide-react';
import type { HumanChatEntry } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface CampusChatBoxProps {
  chats: HumanChatEntry[];
  onSendChat: (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => void;
  disabled?: boolean;
  modalBlocking?: boolean;
  canQuickEmote?: boolean;
  placeholder?: string;
  docked?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
  themeTokens: CampusThemeTokens;
}

const QUICK_EMOTES = ['Hei hei! 👋', 'Kaffe? ☕', 'Bli med! ✨'];
const AUTO_HIDE_MS = 9000;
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
  onSendChat,
  disabled = false,
  modalBlocking = false,
  canQuickEmote = true,
  placeholder = 'Press Enter to chat with campus...',
  docked = false,
  onVisibilityChange,
  themeTokens,
}) => {
  const [chatText, setChatText] = useState('');
  const [visible, setVisible] = useState(() => {
    const latestMs = chats[0]?.createdMs ?? 0;
    return latestMs > 0 && Date.now() - latestMs < AUTO_HIDE_MS;
  });
  const [historyOpen, setHistoryOpen] = useState(true);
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
        setVisible(false);
      }
    }, AUTO_HIDE_MS);
  }, [clearHideTimer, recording]);

  const revealChat = useCallback(
    (focusInput = false) => {
      setVisible(true);
      scheduleAutoHide();
      if (focusInput) {
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    },
    [scheduleAutoHide],
  );

  // Notify parent when visibility changes so overlapping docks can clear space cleanly
  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [onVisibilityChange, visible]);

  // Schedule auto-hide on mount & whenever recording stops
  useEffect(() => {
    scheduleAutoHide();
    return clearHideTimer;
  }, [clearHideTimer, scheduleAutoHide]);

  // Reveal automatically when a new message arrives
  useEffect(() => {
    const topId = chats[0]?.chatId ?? null;
    if (topId && topId !== lastTopChatIdRef.current) {
      lastTopChatIdRef.current = topId;
      revealChat(false);
      window.requestAnimationFrame(() => {
        historyEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    }
  }, [chats, revealChat]);

  // Global Enter key shortcut to open & focus chat input (and Esc to close)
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
        revealChat(true);
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        inputRef.current?.blur();
        isFocusedRef.current = false;
        setVisible(false);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [disabled, modalBlocking, revealChat]);

  // Audio + recorder cleanup on unmount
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

  const orderedChats = useMemo(() => chats.slice(0, 25).reverse(), [chats]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) {
      inputRef.current?.blur();
      isFocusedRef.current = false;
      setVisible(false);
      return;
    }
    if (disabled) return;
    onSendChat(trimmed);
    setChatText('');
    revealChat(false);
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
    revealChat(false);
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
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 20000 })
        : new MediaRecorder(stream);

      const chunks: Blob[] = [];
      recStartMsRef.current = Date.now();
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationMs = Math.min(5500, Math.max(400, Date.now() - recStartMsRef.current));
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl.startsWith('data:audio/') || dataUrl.length > 64000) {
            setRecError('Clip too long (keep under 4s)');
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
      }, 4500);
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
    ? 'pointer-events-auto relative flex flex-col items-stretch'
    : 'fixed bottom-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-auto';

  if (!visible) {
    return (
      <div
        onMouseEnter={() => revealChat(false)}
        className={wrapperClass}
      >
        <button
          type="button"
          data-testid="chat-collapsed-trigger"
          onClick={() => revealChat(true)}
          aria-label="Open campus chatbox (or press Enter)"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.ink} ${themeTokens.surfaceHover} text-[11px] font-extrabold cursor-pointer transition-all whitespace-nowrap`}
        >
          <MessageCircle className="w-3.5 h-3.5 text-cyan-700" />
          <span>Chat [Enter]</span>
          {chats.length > 0 && (
            <span className={`px-1.5 py-0.2 rounded-full ${themeTokens.surface} text-[10px] font-mono-tabular`}>
              {chats.length}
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
          ? 'pointer-events-auto w-[calc(100vw-24px)] sm:w-[400px] max-w-full flex flex-col gap-1 transition-all'
          : 'fixed bottom-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-auto w-[calc(100vw-16px)] sm:w-[420px] max-w-[96vw] flex flex-col gap-1 transition-all'
      }
    >
      {historyOpen && orderedChats.length > 0 && (
        <div
          data-testid="campus-chat-scroll"
          aria-label="Campus chat history"
          className={`rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-2.5 py-1.5 space-y-1.5 max-h-20 sm:max-h-28 overflow-y-scroll [scrollbar-width:thin]`}
        >
          {orderedChats.map((c) => {
            const isPlayingThis = playingAudioId === c.chatId;
            const progress = isPlayingThis ? playbackProgress : 0;
            const timeLabel = formatChatTime(c.createdMs);
            const seedOffset = c.chatId.charCodeAt(c.chatId.length - 1) || 0;

            if (c.audioDataUrl) {
              return (
                <div
                  key={c.chatId}
                  className="flex flex-col gap-0.5 rounded-2xl bg-[#D9FDD3]/85 border border-emerald-600/25 px-2.5 py-1.5 text-slate-900"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold text-emerald-900">
                    <span className="truncate">{c.senderName}</span>
                    <span className="font-mono-tabular text-[9px] text-emerald-900/70 shrink-0">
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
                              active ? 'bg-emerald-700' : 'bg-emerald-950/30'
                            }`}
                            style={{ height: `${Math.max(22, h)}%` }}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[10px] font-mono-tabular font-bold text-emerald-950/80 shrink-0">
                      {formatAudioSeconds(c.audioDurationMs)}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={c.chatId}
                className="flex items-baseline justify-between gap-2 text-[11px] leading-snug"
              >
                <div className="min-w-0 break-words">
                  <span className="font-extrabold text-cyan-800">{c.senderName.split(' ')[0]}: </span>
                  <span className="font-semibold">{c.message}</span>
                </div>
                <span className={`font-mono-tabular text-[9px] font-bold ${themeTokens.inkMuted} shrink-0`}>
                  {timeLabel}
                </span>
              </div>
            );
          })}
          <div ref={historyEndRef} />
        </div>
      )}

      {recError && (
        <div
          role="status"
          className={`self-center rounded-xl ${themeTokens.surface} ${themeTokens.border} px-2.5 py-0.5 text-[10px] font-extrabold text-rose-700`}
        >
          {recError}
        </div>
      )}

      <form
        onSubmit={handleChatSubmit}
        className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.ink} p-1.5 space-y-1`}
      >
        <div className="flex items-center justify-between gap-1 px-0.5">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              aria-label={historyOpen ? 'Hide chat history' : 'Show chat history'}
              className={`p-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              <MessageCircle className="w-3 h-3" />
            </button>
            {canQuickEmote &&
              QUICK_EMOTES.map((emote) => (
                <button
                  key={emote}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSendChat(emote)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer whitespace-nowrap disabled:opacity-50`}
                >
                  {emote}
                </button>
              ))}
          </div>

          <button
            type="button"
            onClick={() => {
              inputRef.current?.blur();
              isFocusedRef.current = false;
              setVisible(false);
            }}
            aria-label="Minimize chatbox"
            title="Hide chatbox (or press Enter while empty)"
            className={`p-1 rounded-lg ${themeTokens.inkMuted} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            type="text"
            maxLength={140}
            disabled={disabled}
            value={chatText}
            onFocus={() => {
              isFocusedRef.current = true;
              clearHideTimer();
            }}
            onBlur={() => {
              isFocusedRef.current = false;
              scheduleAutoHide();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && chatText.trim() === '') {
                e.preventDefault();
                e.stopPropagation();
                inputRef.current?.blur();
                isFocusedRef.current = false;
                setVisible(false);
              }
            }}
            onChange={(e) => {
              setChatText(e.target.value);
              clearHideTimer();
            }}
            placeholder={placeholder}
            aria-label="Say something to campus"
            className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-xs font-bold focus:outline-none focus:ring-2 focus:ring-cyan-500/40`}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => void toggleVoiceRecord()}
            aria-label={recording ? 'Stop and send voice clip' : 'Record short voice message'}
            title={recording ? 'Tap to stop & send' : 'Record 4s voice message'}
            className={`p-2 rounded-xl cursor-pointer shrink-0 transition-all ${
              recording
                ? 'bg-rose-500 text-white'
                : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
            }`}
          >
            {recording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          <button
            type="submit"
            disabled={disabled}
            aria-label="Send chat message"
            className={`p-2 rounded-xl ${themeTokens.accentSecondary} cursor-pointer hover:brightness-105 shrink-0 disabled:opacity-50`}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
};
