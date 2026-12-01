import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Gift,
  Heart,
  MapPin,
  Send,
  Sparkles,
  User,
  X,
  Zap,
} from 'lucide-react';
import type { NpcAgent } from '../sim/types';
import { MOOD_TRANSLATIONS } from '../sim/types';
import { getNpcLore, MBTI_VOICE_HINTS, type DateVenueId, type GiftItemId } from '../sim/npcBackstories';
import {
  DATE_VENUES,
  SHOP_ITEMS,
  getOrCreateRomance,
  type CampusGameplayState,
  type RomanceTier,
} from '../sim/gameplayStore';
import { parseNpcCommand, type NpcCommand } from '../sim/npcCommands';
import {
  requestNpcGemmaConversationStream,
  type GemmaConversationResult,
  type GemmaModelId,
} from '../services/gemmaNpcService';
import { soundFx } from '../services/soundFx';

interface ChatBubble {
  id: string;
  sender: 'player' | 'npc' | 'system';
  textNo: string;
  textEn?: string;
  cached?: boolean;
  tokens?: number;
  latencyMs?: number;
  typing?: boolean;
}

interface NpcChatModalProps {
  npc: NpcAgent;
  playerName: string;
  weather: string;
  simTimeLabel: string;
  bystander?: NpcAgent | null;
  gameplay: CampusGameplayState;
  geminiConfigured: boolean;
  onClose: () => void;
  onPlayerInteracting?: (npcId: string) => void;
  onNpcCommand?: (npcId: string, command: NpcCommand) => void;
  onApplyConversation: (
    npcId: string,
    result: GemmaConversationResult,
    bystanderId: string | null,
    usage: { promptTokens: number; outputTokens: number; cached: boolean },
  ) => void;
  onSetEcoMode: (mode: 'flash-lite' | 'hydrogen') => void;
  onGiveGift: (npcId: string, itemId: GiftItemId, isFavorite: boolean) => void;
  onStartDate: (npcId: string, npcName: string, venueId: DateVenueId) => void;
  onAdvanceRelationship: (npcId: string, targetTier: RomanceTier) => void;
  onTriggerWooHoo: (npcId: string, npcName: string) => void;
}

/**
 * Non-blocking In-Game NPC Chat & Romance HUD Panel.
 * Floats cleanly at the bottom-left over the live 3D campus so players talk directly
 * with NPCs in-world while watching their 3D speech bubbles, moods, and animations.
 */
export const NpcChatModal: React.FC<NpcChatModalProps> = ({
  npc,
  playerName,
  weather,
  simTimeLabel,
  bystander,
  gameplay,
  geminiConfigured,
  onClose,
  onPlayerInteracting,
  onNpcCommand,
  onApplyConversation,
  onSetEcoMode,
  onGiveGift,
  onStartDate,
  onAdvanceRelationship,
  onTriggerWooHoo,
}) => {
  const lore = getNpcLore(npc.id);
  const mbtiVoice = MBTI_VOICE_HINTS[npc.personality.mbti] || 'Campus student';
  const romance = getOrCreateRomance(gameplay, npc.id);
  const moodInfo = MOOD_TRANSLATIONS[npc.mood];

  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBio, setShowBio] = useState(true);
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>([
    'Tell me your backstory!',
    'What is your life goal?',
    'You look great today 😉',
  ]);
  const [activeSubPanel, setActiveSubPanel] = useState<'none' | 'gifts' | 'date'>('none');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  // Reset inline conversation cleanly whenever switching to a different NPC in-world
  useEffect(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setSending(false);
    const introNo = npc.speechNo || '';
    const introEn = npc.speechEn || '';
    setMessages(
      introNo || introEn
        ? [
            {
              id: `intro_${npc.id}`,
              sender: 'npc',
              textNo: introNo || introEn,
              textEn: introEn || undefined,
            },
          ]
        : [],
    );
    setErrorMsg(null);
    setActiveSubPanel('none');
    setSuggestedReplies([
      'Tell me your backstory!',
      'What is your life goal?',
      'You look great today 😉',
    ]);
  }, [npc.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    streamAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const activeModel: GemmaModelId =
    gameplay.geminiUsage.ecoMode === 'hydrogen' ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';

  const canAskOfficial =
    romance.romance >= 52 &&
    romance.tier !== 'Dating' &&
    romance.tier !== 'Partner' &&
    romance.tier !== 'Engaged';

  const canPropose = romance.romance >= 85 && romance.tier === 'Partner';

  const canWooHoo =
    romance.romance >= 65 ||
    romance.tier === 'Dating' ||
    romance.tier === 'Partner' ||
    romance.tier === 'Engaged' ||
    ((npc.mood === 'Yr' || npc.mood === 'Forelsket') && romance.romance >= 40);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim().slice(0, 140);
    if (!text || sending) return;
    setErrorMsg(null);
    setDraft('');
    setSending(true);
    // Reset the live-interaction window at send time, not only when the panel opens.
    onPlayerInteracting?.(npc.id);
    const command = parseNpcCommand(text);
    if (command) onNpcCommand?.(npc.id, command);
    const t0 = performance.now();

    const playerBubble: ChatBubble = {
      id: `p_${Date.now()}`,
      sender: 'player',
      textNo: text,
    };
    setMessages((prev) => [...prev, playerBubble]);

    // Compact 2-turn history to keep free-tier prompts tiny & ultra-fast
    const compactHistory = messages
      .filter((m) => m.sender !== 'system')
      .slice(-2)
      .map((m) => ({
        who: m.sender === 'player' ? 'P' : 'N',
        text: (m.textEn || m.textNo).slice(0, 55),
      }));

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    const npcBubbleId = `n_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: npcBubbleId, sender: 'npc', textNo: '', textEn: '', typing: true },
    ]);

    const res = await requestNpcGemmaConversationStream(
      {
        speaker: npc,
        partnerName: playerName,
        playerMessage: text,
        bystander: bystander || null,
        weather,
        simTimeLabel,
        model: activeModel,
        romanceTier: romance.tier,
        romanceScore: romance.romance,
        history: compactHistory,
      },
      {
        signal: controller.signal,
        onDelta: (field, deltaText) => {
          if (streamAbortRef.current !== controller || controller.signal.aborted) return;
          setErrorMsg(null);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === npcBubbleId
                ? {
                    ...m,
                    ...(field === 'replyNo'
                      ? { textNo: m.textNo + deltaText }
                      : { textEn: m.textEn + deltaText }),
                  }
                : m,
            ),
          );
        },
      },
    );

    const elapsedMs = Math.round(performance.now() - t0);
    if (streamAbortRef.current !== controller || controller.signal.aborted) return;
    streamAbortRef.current = null;
    setSending(false);

    if (!res.ok || !res.result) {
      setMessages((prev) => prev.filter((m) => m.id !== npcBubbleId));
      setErrorMsg(res.error || 'The campus NPC AI did not answer. Try again in a moment.');
      return;
    }

    const r = res.result;
    onApplyConversation(npc.id, r, bystander?.id || null, {
      promptTokens: 0,
      outputTokens: 0,
      cached: false,
    });

    if ((r.romanceDelta || 0) > 2) {
      soundFx.playRomanceChime();
    }

    // The deltas already typed the line; snap to the final structured result
    // in case the stream's partial JSON missed a character at the very end.
    setMessages((prev) =>
      prev.map((m) =>
        m.id === npcBubbleId
          ? {
              ...m,
              textNo: r.replyNo,
              textEn: r.replyEn,
              typing: false,
              latencyMs: elapsedMs,
            }
          : m,
      ),
    );

    if (r.suggestedReplies && r.suggestedReplies.length > 0) {
      setSuggestedReplies(r.suggestedReplies);
    }
  };

  const handleGiftClick = (itemId: GiftItemId) => {
    const item = SHOP_ITEMS.find((s) => s.id === itemId);
    if (!item) return;
    const owned = gameplay.inventory[itemId] || 0;
    if (owned <= 0 && gameplay.nok < item.priceNok) {
      setErrorMsg(`Need ${item.priceNok} kr for ${item.name}! Earn NOK via Vending, Deliveries, or Arcade.`);
      return;
    }
    const isFav = lore.favoriteGift === itemId;
    onGiveGift(npc.id, itemId, isFav);
    soundFx.playRomanceChime();
    setActiveSubPanel('none');
    setMessages((prev) => [
      ...prev,
      {
        id: `g_${Date.now()}`,
        sender: 'system',
        textNo: isFav
          ? `Gave ${item.emoji} ${item.name} — FAVORITE! (+${item.romanceBonus * 2} Rom, +${item.affinityBonus * 2} Aff)`
          : `Gave ${item.emoji} ${item.name} (+${item.romanceBonus} Rom, +${item.affinityBonus} Aff)`,
      },
      {
        id: `gr_${Date.now()}`,
        sender: 'npc',
        textNo: isFav
          ? `Ååå! ${item.nameNo} er absolutt favoritten min!`
          : `Tusen takk for ${item.nameNo}, ${playerName.split(' ')[0]}!`,
        textEn: isFav
          ? `Whoa! ${item.name} is my absolute favorite! You remembered!`
          : `Thank you so much for the ${item.name}, ${playerName.split(' ')[0]}!`,
      },
    ]);
  };

  const tierColors: Record<RomanceTier, string> = {
    Stranger: 'bg-slate-700 text-slate-200',
    Friend: 'bg-sky-700 text-sky-100',
    Crush: 'bg-pink-600 text-white',
    Dating: 'bg-rose-600 text-white',
    Partner: 'bg-fuchsia-600 text-white',
    Engaged: 'bg-amber-500 text-slate-950',
  };

  const handleClose = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    onClose();
  };

  return (
    <div
      data-testid="in-game-npc-chat"
      className="pointer-events-auto fixed bottom-24 left-2 right-2 top-28 z-30 mx-auto flex w-[min(94vw,420px)] flex-col overflow-hidden rounded-3xl border-[3px] border-[#003E7E] bg-gradient-to-b from-white to-[#EAF7FF] text-[#072B52] shadow-[0_6px_0_rgba(0,56,114,0.38),0_18px_36px_rgba(0,44,92,0.3)] sm:top-auto sm:bottom-24 sm:left-3 sm:right-auto sm:mx-0 sm:max-h-[72vh]"
    >
      {/* COMPACT IN-GAME HEADER */}
      <div className="cp-card-header flex shrink-0 items-center justify-between gap-2 border-b-2 border-[#003E7E] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-white/70 text-xs font-black text-white shadow-md"
            style={{ backgroundColor: npc.appearance.jacketColor }}
          >
            {npc.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-xs font-black text-white">{npc.name}</h2>
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[9px] font-black text-white">
                {npc.personality.mbti}
              </span>
              <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${tierColors[romance.tier]}`}>
                {romance.tier}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-[#D6EEFF] truncate">
              <span>{moodInfo.emoji} {moodInfo.en}</span>
              <span>·</span>
              <span className="truncate">{npc.role}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowBio((v) => !v)}
            aria-label="Toggle NPC backstory and meters"
            title="Backstory and relationship"
            className="cp-btn-ice flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-extrabold cursor-pointer"
          >
            <User className="h-3 w-3" />
            <span className="hidden sm:inline">Bio</span>
            {showBio ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close NPC chat"
            className="cp-btn-red flex h-8 w-8 items-center justify-center rounded-full cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* EXPANDABLE COMPACT BIO + ROMANCE BARS + ECO TOKEN SWITCH */}
      {showBio && (
        <div className="shrink-0 max-h-24 overflow-y-auto border-b-2 border-[#B9E2FF] bg-white/85 px-3 py-2 space-y-1.5 text-[11px] text-[#123B62] sm:max-h-36">
          <p className="leading-snug">{lore.backstoryEn}</p>
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#0B5C9E]">
            <span className="truncate font-semibold">🎯 {npc.lifeGoalEn}</span>
            <span className="shrink-0 text-[#5B7F9E]">({mbtiVoice.split(',')[0]})</span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <div className="flex justify-between text-[9px] font-bold text-[#0B5C9E]">
                <span>Friendship</span>
                <span>{romance.affinity}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#CFE8FA]">
                <div className="h-full bg-[#0EA5E9] transition-all" style={{ width: `${romance.affinity}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[9px] font-bold text-pink-700">
                <span>Romance ❤️</span>
                <span>{romance.romance}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#FDE2EA]">
                <div className="h-full bg-gradient-to-r from-pink-500 to-rose-400 transition-all" style={{ width: `${romance.romance}%` }} />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px]">
            <div className="flex items-center gap-1">
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${geminiConfigured ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              <span className="font-bold text-[#3F6D9C]">
                {gameplay.geminiUsage.promptTokens + gameplay.geminiUsage.outputTokens} tok
                {gameplay.geminiUsage.cacheHits > 0 ? ` · ${gameplay.geminiUsage.cacheHits}⚡` : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* INLINE ACTION BAR: Gift, Date, Official/Propose, WooHoo */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b-2 border-[#B9E2FF] bg-[#DFF3FF] px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => setActiveSubPanel((p) => (p === 'gifts' ? 'none' : 'gifts'))}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-extrabold cursor-pointer ${
            activeSubPanel === 'gifts' ? 'cp-btn-yellow' : 'cp-btn-ice'
          }`}
        >
          <Gift className="h-3 w-3 text-[#9A5B00]" /> Gift ({gameplay.nok} kr)
        </button>

        <button
          type="button"
          onClick={() => setActiveSubPanel((p) => (p === 'date' ? 'none' : 'date'))}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-extrabold cursor-pointer ${
            activeSubPanel === 'date' ? 'cp-btn-yellow' : 'cp-btn-ice'
          }`}
        >
          <MapPin className="h-3 w-3 text-pink-600" /> Date
        </button>

        {canAskOfficial && (
          <button
            type="button"
            onClick={() => {
              onAdvanceRelationship(npc.id, 'Dating');
              soundFx.playRomanceChime();
            }}
            className="flex items-center gap-1 rounded-lg border-2 border-rose-700 bg-gradient-to-r from-pink-500 to-rose-500 px-2 py-1 text-[10px] font-extrabold text-white shadow-[0_2px_0_#750c17] cursor-pointer"
          >
            <Heart className="h-3 w-3 fill-current" /> Go Official
          </button>
        )}

        {canPropose && (
          <button
            type="button"
            onClick={() => {
              onAdvanceRelationship(npc.id, 'Engaged');
              soundFx.playWooHooFanfare();
            }}
            className="flex items-center gap-1 rounded-lg border-2 border-[#7C4900] bg-gradient-to-r from-amber-300 to-pink-400 px-2 py-1 text-[10px] font-extrabold text-[#072B52] shadow-[0_2px_0_#7C4900] cursor-pointer"
          >
            💍 Propose
          </button>
        )}

        <button
          type="button"
          disabled={!canWooHoo}
          onClick={() => {
            onTriggerWooHoo(npc.id, npc.name);
            handleClose();
          }}
          title={canWooHoo ? 'Private intimate cabin time (Sims-style WooHoo)' : 'Build 65%+ Romance or Dating tier first'}
          className={`ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-extrabold transition ${
            canWooHoo
              ? 'border-2 border-rose-800 bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-[0_2px_0_#750c17] cursor-pointer'
              : 'border-2 border-[#A8CBE4] bg-white/60 text-[#5F7F9B] cursor-not-allowed'
          }`}
        >
          <Flame className="h-3 w-3" /> {canWooHoo ? 'WooHoo ❤️‍🔥' : 'WooHoo 65%'}
        </button>
      </div>

      {/* INLINE GIFT OR SCENIC DATE DRAWER */}
      {activeSubPanel === 'gifts' && (
        <div className="shrink-0 border-b-2 border-[#B9E2FF] bg-[#F5FBFF] p-2">
          <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
            {SHOP_ITEMS.map((item) => {
              const owned = gameplay.inventory[item.id] || 0;
              const isFav = lore.favoriteGift === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleGiftClick(item.id)}
                  className="flex items-center justify-between gap-1 rounded-lg border border-[#9DCBE8] bg-white px-2 py-1 text-left text-[10px] text-[#072B52] hover:border-[#0074D9] cursor-pointer"
                >
                  <span className="truncate font-bold text-[#123B62]">
                    {item.emoji} {item.name}
                    {isFav && <span className="ml-1 text-pink-400">★2x</span>}
                  </span>
                  <span className="shrink-0 font-mono text-[9px] text-[#0B5C9E]">
                    {owned > 0 ? `x${owned}` : `${item.priceNok}kr`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeSubPanel === 'date' && (
        <div className="shrink-0 border-b-2 border-[#B9E2FF] bg-[#FFF5FA] p-2">
          <div className="grid grid-cols-2 gap-1.5">
            {DATE_VENUES.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  onStartDate(npc.id, npc.name, v.id);
                  soundFx.playRomanceChime();
                  setActiveSubPanel('none');
                }}
                className="flex flex-col items-start rounded-lg border border-pink-300 bg-white p-1.5 text-left text-[#072B52] hover:border-pink-500 cursor-pointer"
              >
                <span className="text-[10px] font-bold text-[#072B52]">
                  💖 {v.name}
                </span>
                <span className="text-[9px] font-semibold text-pink-600">+{v.bonusRomance} Romance</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* LIVE IN-GAME DIALOGUE STREAM */}
      <div ref={scrollRef} className="min-h-[56px] flex-1 space-y-2 overflow-y-auto bg-[#F7FCFF] px-3 py-2 sm:max-h-48">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${
              m.sender === 'player'
                ? 'items-end'
                : m.sender === 'system'
                ? 'items-center'
                : 'items-start'
            }`}
          >
            {m.sender === 'system' ? (
              <div className="rounded-lg border border-[#E3B341] bg-[#FFF4C2] px-2.5 py-0.5 text-[10px] font-bold text-[#5B4300] text-center">
                {m.textNo}
              </div>
            ) : m.sender === 'player' ? (
              <div className="max-w-[85%] rounded-xl rounded-br-sm border-2 border-[#003E7E] bg-[#0074D9] px-2.5 py-1.5 text-xs font-semibold text-white shadow-[0_2px_0_rgba(0,56,112,0.3)]">
                {m.textNo}
              </div>
            ) : (
              <div className="max-w-[90%] rounded-xl rounded-bl-sm border-2 border-[#8FC9EA] bg-white px-2.5 py-1.5 shadow-[0_2px_0_rgba(0,62,126,0.12)]">
                <p className="text-xs font-semibold text-[#072B52] leading-snug">
                  {m.textNo || m.textEn}
                  {m.typing && <span className="ml-0.5 inline-block animate-pulse text-[#0074D9]">▍</span>}
                </p>
                {m.textNo && m.textEn && m.textNo !== m.textEn && (
                  <p className="mt-0.5 text-[10px] italic text-[#4A7092] leading-snug">“{m.textEn}”</p>
                )}
                {(m.cached || m.tokens !== undefined) && (
                  <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-[#5B7F9E]">
                    {m.cached ? (
                      <span className="text-emerald-700 font-bold">⚡ Instant cache (0 tok)</span>
                    ) : (
                      <span>{m.tokens} tok{m.latencyMs ? ` · ${m.latencyMs}ms` : ''}</span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-center gap-1.5 text-[11px] text-[#0074D9]">
            <Sparkles className="h-3.5 w-3.5 animate-spin" />
            <span>{npc.name.split(' ')[0]} is replying...</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-400 bg-rose-50 px-2.5 py-1.5 text-[10px] font-semibold text-rose-700">
            {errorMsg}
          </div>
        )}
      </div>

      {/* QUICK PROMPT CHIPS */}
      <div className="flex shrink-0 gap-1 overflow-x-auto border-t-2 border-[#B9E2FF] bg-[#EAF7FF] px-2.5 py-1.5">
        {suggestedReplies.map((s) => (
          <button
            key={s}
            type="button"
            disabled={sending}
            onClick={() => void sendMessage(s)}
            className="cp-btn-ice shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-extrabold disabled:opacity-50 cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {/* IN-GAME MESSAGE INPUT */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(draft);
        }}
        className="flex shrink-0 items-center gap-1.5 border-t-2 border-[#B9E2FF] bg-white/90 p-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Talk to ${npc.name.split(' ')[0]} in-game...`}
          maxLength={140}
          className="min-w-0 flex-1 rounded-full border-2 border-[#003E7E] bg-white px-3 py-1.5 text-xs font-bold text-[#072B52] placeholder:text-[#3F6D9C] shadow-[inset_0_2px_4px_rgba(0,62,126,0.12)] focus:outline-none focus:ring-2 focus:ring-[#FFE45E]"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Send message"
          className="cp-btn-yellow flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-black disabled:opacity-40 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
};
