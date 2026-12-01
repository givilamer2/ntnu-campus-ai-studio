import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Coffee,
  Gamepad2,
  Play,
  RotateCcw,
  Snowflake,
  Trophy,
  Utensils,
  Waves,
  X,
} from 'lucide-react';
import type { MiniGameId, MiniGameRecord } from '../sim/gameplayStore';
import { soundFx } from '../services/soundFx';

interface MiniGamesHubModalProps {
  open: boolean;
  onClose: () => void;
  records: Record<MiniGameId, MiniGameRecord>;
  playerNok: number;
  onCompleteGame: (gameId: MiniGameId, score: number, nokEarned: number) => void;
}

const GAME_META: Record<
  MiniGameId,
  {
    title: string;
    inspiredBy: string;
    subtitle: string;
    accent: string;
    icon: React.ReactNode;
    controlsHint: string;
  }
> = {
  barista_catch: {
    title: 'Ankeret Barista Catch',
    inspiredBy: 'Bean Counters',
    subtitle: 'Catch falling espresso bags & warm kanelboller. Dodge heavy anvils & cod fish!',
    accent: 'from-amber-500 to-orange-600',
    icon: <Coffee className="w-5 h-5" />,
    controlsHint: 'Move mouse or Left/Right arrow keys to catch!',
  },
  fjord_surfer: {
    title: 'Borgundfjord Kayak Surfer',
    inspiredBy: 'Cart Surfer / Sled Racing',
    subtitle: 'Switch 3 fjord lanes, dodge ice floes & buoys, hit orange ramps for massive trick combos!',
    accent: 'from-sky-500 to-cyan-600',
    icon: <Waves className="w-5 h-5" />,
    controlsHint: 'Press A/D, Left/Right arrows, or click Left/Center/Right lane!',
  },
  waffletron: {
    title: 'Waffletron 3000',
    inspiredBy: 'Pizzatron 3000',
    subtitle: 'Build Norwegian student waffle orders with Brunost, Jam, Sour Cream & Sugar fast!',
    accent: 'from-rose-500 to-pink-600',
    icon: <Utensils className="w-5 h-5" />,
    controlsHint: 'Click toppings matching the active student order, then click Serve!',
  },
  snowball_toss: {
    title: 'Sunnmøre Snowball Toss',
    inspiredBy: 'Club Penguin Snowball Arena',
    subtitle: 'Click moving snowmen, golden trophies & cheeky gulls across Ålesund snowbanks!',
    accent: 'from-indigo-500 to-violet-600',
    icon: <Snowflake className="w-5 h-5" />,
    controlsHint: 'Click directly on moving targets to launch snowballs!',
  },
};

// =========================================================================
// 1. BARISTA CATCH (Canvas 60fps — Bean Counters inspired)
// =========================================================================
const BaristaCatchGame: React.FC<{ onFinish: (score: number) => void }> = ({ onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hud, setHud] = useState({ score: 0, lives: 3, timeLeft: 35, combo: 0 });
  const finishedRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 560;
    const H = 340;
    let playerX = W / 2;
    let score = 0;
    let lives = 3;
    let combo = 0;
    let timeLeft = 35;
    let spawnTimer = 0;
    let hudTick = 0;
    const keys = { left: false, right: false };

    interface DropItem {
      x: number;
      y: number;
      vy: number;
      kind: 'bean' | 'bolle' | 'golden' | 'anvil';
    }
    const items: DropItem[] = [];

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
    };
    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * W;
      playerX = Math.max(38, Math.min(W - 38, relX));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointermove', onPointerMove);

    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (keys.left) playerX = Math.max(38, playerX - 360 * dt);
      if (keys.right) playerX = Math.min(W - 38, playerX + 360 * dt);

      timeLeft = Math.max(0, timeLeft - dt);
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = Math.max(0.32, 0.72 - (35 - timeLeft) * 0.01);
        const r = Math.random();
        const kind: DropItem['kind'] =
          r < 0.24 ? 'anvil' : r < 0.36 ? 'golden' : r < 0.68 ? 'bean' : 'bolle';
        items.push({
          x: 32 + Math.random() * (W - 64),
          y: -18,
          vy: 145 + Math.random() * 95 + (35 - timeLeft) * 2.5,
          kind,
        });
      }

      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.y += it.vy * dt;
        const caught = Math.abs(it.x - playerX) < 42 && it.y > H - 56 && it.y < H - 14;
        if (caught) {
          if (it.kind === 'anvil') {
            lives -= 1;
            combo = 0;
            soundFx.playArcadeHit(false);
          } else {
            combo += 1;
            const pts = it.kind === 'golden' ? 50 : it.kind === 'bolle' ? 25 : 15;
            score += pts + Math.min(20, combo * 2);
            soundFx.playArcadeHit(true);
          }
          items.splice(i, 1);
          continue;
        }
        if (it.y > H + 24) {
          items.splice(i, 1);
        }
      }

      // Draw Cozy Ankeret Cafe Backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(1, '#0f172a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Floor counter
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, H - 24, W, 24);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(0, H - 26, W, 4);

      // Falling items
      ctx.font = '26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const it of items) {
        const icon =
          it.kind === 'anvil' ? '⚓' : it.kind === 'golden' ? '⭐' : it.kind === 'bolle' ? '🥐' : '☕';
        ctx.fillText(icon, it.x, it.y);
      }

      // Barista tray + avatar
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(playerX - 36, H - 46, 72, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('TRAY', playerX, H - 37);

      hudTick += dt;
      if (hudTick >= 0.1) {
        hudTick = 0;
        setHud({ score, lives, timeLeft: Math.ceil(timeLeft), combo });
      }

      if ((lives <= 0 || timeLeft <= 0) && !finishedRef.current) {
        finishedRef.current = true;
        onFinish(score);
        return;
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointermove', onPointerMove);
    };
  }, [onFinish]);

  return (
    <div className="flex flex-col items-center">
      <div className="w-full max-w-[560px] flex items-center justify-between text-xs font-extrabold mb-2 px-1">
        <span className="text-amber-300">Score: {hud.score}</span>
        <span className="text-sky-300">Combo: x{Math.max(1, hud.combo)}</span>
        <span className="text-rose-400">Lives: {'❤️'.repeat(Math.max(0, hud.lives))}</span>
        <span className="text-slate-200">Time: {hud.timeLeft}s</span>
      </div>
      <canvas
        ref={canvasRef}
        width={560}
        height={340}
        className="w-full max-w-[560px] rounded-2xl border-2 border-amber-400/50 cursor-ew-resize bg-slate-900"
      />
    </div>
  );
};

// =========================================================================
// 2. BORGUNDFJORD KAYAK SURFER (3-lane Canvas 60fps — Cart Surfer inspired)
// =========================================================================
const FjordSurferGame: React.FC<{ onFinish: (score: number) => void }> = ({ onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hud, setHud] = useState({ score: 0, lives: 3, timeLeft: 35, speed: 1 });
  const finishedRef = useRef(false);
  const laneRef = useRef(1); // 0, 1, 2

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 560;
    const H = 340;
    const laneX = [W * 0.24, W * 0.5, W * 0.76];
    let visualX = laneX[1];
    let score = 0;
    let lives = 3;
    let timeLeft = 35;
    let spawnTimer = 0;
    let hudTick = 0;
    let waveOffset = 0;
    let jumpTimer = 0;

    interface Obj {
      lane: number;
      y: number;
      kind: 'ice' | 'buoy' | 'ramp' | 'coin';
    }
    const objs: Obj[] = [];

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        laneRef.current = Math.max(0, laneRef.current - 1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        laneRef.current = Math.min(2, laneRef.current + 1);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const rel = (e.clientX - rect.left) / rect.width;
      laneRef.current = rel < 0.34 ? 0 : rel < 0.67 ? 1 : 2;
    };

    window.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('pointerdown', onPointerDown);

    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const speedScale = 1 + (35 - timeLeft) * 0.03;
      timeLeft = Math.max(0, timeLeft - dt);
      score += dt * 10 * speedScale;
      waveOffset = (waveOffset + dt * 180 * speedScale) % 40;
      if (jumpTimer > 0) jumpTimer = Math.max(0, jumpTimer - dt);

      visualX += (laneX[laneRef.current] - visualX) * (1 - Math.exp(-15 * dt));

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = Math.max(0.36, 0.78 / speedScale);
        const r = Math.random();
        const kind: Obj['kind'] =
          r < 0.36 ? 'ice' : r < 0.52 ? 'buoy' : r < 0.74 ? 'coin' : 'ramp';
        objs.push({ lane: Math.floor(Math.random() * 3), y: -24, kind });
      }

      for (let i = objs.length - 1; i >= 0; i--) {
        const o = objs[i];
        o.y += 220 * speedScale * dt;
        const hit = o.lane === laneRef.current && o.y > H - 86 && o.y < H - 36;
        if (hit) {
          if (o.kind === 'ramp') {
            jumpTimer = 0.7;
            score += 65;
            soundFx.playArcadeHit(true);
          } else if (o.kind === 'coin') {
            score += 35;
            soundFx.playCoin();
          } else if (jumpTimer <= 0) {
            lives -= 1;
            soundFx.playArcadeHit(false);
          }
          objs.splice(i, 1);
          continue;
        }
        if (o.y > H + 30) objs.splice(i, 1);
      }

      // Draw Borgundfjord waves
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0c4a6e');
      bg.addColorStop(1, '#082f49');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Lane dividers
      ctx.strokeStyle = 'rgba(125,211,252,0.25)';
      ctx.setLineDash([14, 16]);
      ctx.lineDashOffset = -waveOffset;
      ctx.lineWidth = 3;
      [W * 0.37, W * 0.63].forEach((lx) => {
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, H);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Draw objects
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const o of objs) {
        const icon =
          o.kind === 'ice' ? '🧊' : o.kind === 'buoy' ? '🛟' : o.kind === 'ramp' ? '⚡' : '🪙';
        ctx.fillText(icon, laneX[o.lane], o.y);
      }

      // Player kayak
      const scale = jumpTimer > 0 ? 1.32 : 1.0;
      ctx.save();
      ctx.translate(visualX, H - 56 - (jumpTimer > 0 ? 18 : 0));
      ctx.scale(scale, scale);
      ctx.fillStyle = jumpTimer > 0 ? '#facc15' : '#f97316';
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -3, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      hudTick += dt;
      if (hudTick >= 0.1) {
        hudTick = 0;
        setHud({ score: Math.round(score), lives, timeLeft: Math.ceil(timeLeft), speed: Number(speedScale.toFixed(1)) });
      }

      if ((lives <= 0 || timeLeft <= 0) && !finishedRef.current) {
        finishedRef.current = true;
        onFinish(Math.round(score));
        return;
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onFinish]);

  return (
    <div className="flex flex-col items-center">
      <div className="w-full max-w-[560px] flex items-center justify-between text-xs font-extrabold mb-2 px-1">
        <span className="text-sky-300">Score: {hud.score}</span>
        <span className="text-amber-300">Speed: {hud.speed}x</span>
        <span className="text-rose-400">Lives: {'❤️'.repeat(Math.max(0, hud.lives))}</span>
        <span className="text-slate-200">Time: {hud.timeLeft}s</span>
      </div>
      <canvas
        ref={canvasRef}
        width={560}
        height={340}
        className="w-full max-w-[560px] rounded-2xl border-2 border-sky-400/50 cursor-pointer bg-sky-950"
      />
    </div>
  );
};

// =========================================================================
// 3. WAFFLETRON 3000 (Pizzatron 3000 inspired order builder)
// =========================================================================
type ToppingId = 'brunost' | 'jam' | 'sourcream' | 'sugar';
const TOPPINGS: { id: ToppingId; label: string; emoji: string; color: string }[] = [
  { id: 'brunost', label: 'Brunost', emoji: '🧀', color: 'bg-amber-600' },
  { id: 'jam', label: 'Strawberry Jam', emoji: '🍓', color: 'bg-rose-600' },
  { id: 'sourcream', label: 'Rømme', emoji: '🥛', color: 'bg-slate-200 text-slate-900' },
  { id: 'sugar', label: 'Cardamom Sugar', emoji: '✨', color: 'bg-sky-500' },
];

function makeRandomWaffleOrder(): ToppingId[] {
  const count = 2 + Math.floor(Math.random() * 2);
  const pool = [...TOPPINGS].sort(() => Math.random() - 0.5);
  return pool.slice(0, count).map((t) => t.id);
}

const WaffletronGame: React.FC<{ onFinish: (score: number) => void }> = ({ onFinish }) => {
  const [timeLeft, setTimeLeft] = useState(35);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [targetOrder, setTargetOrder] = useState<ToppingId[]>(() => makeRandomWaffleOrder());
  const [plate, setPlate] = useState<ToppingId[]>([]);
  const [feedback, setFeedback] = useState<string>('Match the student waffle order!');
  const scoreRef = useRef(0);
  const finishedRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          if (!finishedRef.current) {
            finishedRef.current = true;
            onFinish(scoreRef.current);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [onFinish]);

  const toggleTopping = (tid: ToppingId) => {
    setPlate((prev) => (prev.includes(tid) ? prev.filter((x) => x !== tid) : [...prev, tid]));
  };

  const serveWaffle = () => {
    const match =
      plate.length === targetOrder.length && targetOrder.every((t) => plate.includes(t));
    if (match) {
      const nextStreak = streak + 1;
      const pts = 55 + nextStreak * 12;
      scoreRef.current += pts;
      setScore(scoreRef.current);
      setStreak(nextStreak);
      setFeedback(`Perfect Norwegian Waffle! +${pts} pts`);
      soundFx.playArcadeHit(true);
    } else {
      setStreak(0);
      setFeedback('Wrong toppings! Student wanted a different combo.');
      soundFx.playArcadeHit(false);
    }
    setPlate([]);
    setTargetOrder(makeRandomWaffleOrder());
  };

  return (
    <div className="w-full max-w-[560px] mx-auto bg-slate-900 border-2 border-rose-400/50 rounded-2xl p-4 text-white">
      <div className="flex items-center justify-between text-xs font-extrabold mb-3">
        <span className="text-rose-300">Score: {score}</span>
        <span className="text-amber-300">Streak: {streak}🔥</span>
        <span className="text-slate-200">Time: {timeLeft}s</span>
      </div>

      {/* Student Order Ticket */}
      <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 mb-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
          Incoming NTNU Student Order
        </div>
        <div className="flex flex-wrap gap-2">
          {targetOrder.map((tid) => {
            const def = TOPPINGS.find((t) => t.id === tid)!;
            return (
              <span
                key={tid}
                className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-amber-300/40 text-xs font-extrabold"
              >
                {def.emoji} {def.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Live Waffle Plate */}
      <div className="p-4 rounded-2xl bg-slate-800/80 border border-white/10 text-center mb-3">
        <div className="text-4xl mb-1">🧇</div>
        <div className="text-xs font-bold text-slate-300">
          On your waffle:{' '}
          {plate.length === 0
            ? 'Plain heart waffle'
            : plate.map((tid) => TOPPINGS.find((t) => t.id === tid)?.emoji).join(' ')}
        </div>
        <div className="text-[11px] text-emerald-300 font-semibold mt-1">{feedback}</div>
      </div>

      {/* Topping Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        {TOPPINGS.map((t) => {
          const active = plate.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => toggleTopping(t.id)}
              className={`p-2.5 rounded-xl border-2 text-xs font-extrabold transition ${
                active
                  ? 'border-emerald-400 bg-emerald-500/25 text-white scale-[1.02]'
                  : 'border-white/15 bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xl">{t.emoji}</div>
              <div className="mt-1">{t.label}</div>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={serveWaffle}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white font-black text-sm transition"
      >
        Serve Waffle! 🧇
      </button>
    </div>
  );
};

// =========================================================================
// 4. SUNNMØRE SNOWBALL TOSS (Canvas 60fps — Target Gallery)
// =========================================================================
const SnowballTossGame: React.FC<{ onFinish: (score: number) => void }> = ({ onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hud, setHud] = useState({ score: 0, timeLeft: 30, hits: 0 });
  const finishedRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 560;
    const H = 340;
    let score = 0;
    let hits = 0;
    let timeLeft = 30;
    let spawnTimer = 0;
    let hudTick = 0;

    interface Target {
      x: number;
      y: number;
      vx: number;
      radius: number;
      kind: 'snowman' | 'gold' | 'gull';
    }
    interface Splatter {
      x: number;
      y: number;
      life: number;
    }

    const targets: Target[] = [];
    const splatters: Splatter[] = [];

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * W;
      const my = ((e.clientY - rect.top) / rect.height) * H;
      splatters.push({ x: mx, y: my, life: 0.35 });

      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        if (Math.hypot(mx - t.x, my - t.y) <= t.radius + 10) {
          const pts = t.kind === 'gold' ? 75 : t.kind === 'gull' ? 45 : 30;
          score += pts;
          hits += 1;
          soundFx.playArcadeHit(true);
          targets.splice(i, 1);
          return;
        }
      }
      soundFx.playArcadeHit(false);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      timeLeft = Math.max(0, timeLeft - dt);

      spawnTimer -= dt;
      if (spawnTimer <= 0 && targets.length < 6) {
        spawnTimer = 0.58;
        const r = Math.random();
        const kind: Target['kind'] = r < 0.2 ? 'gold' : r < 0.55 ? 'gull' : 'snowman';
        const fromLeft = Math.random() < 0.5;
        targets.push({
          x: fromLeft ? -20 : W + 20,
          y: kind === 'gull' ? 65 + Math.random() * 80 : 185 + Math.random() * 115,
          vx: (fromLeft ? 1 : -1) * (kind === 'gold' ? 190 : kind === 'gull' ? 145 : 95),
          radius: kind === 'gold' ? 20 : 25,
          kind,
        });
      }

      for (let i = targets.length - 1; i >= 0; i--) {
        targets[i].x += targets[i].vx * dt;
        if (targets[i].x < -45 || targets[i].x > W + 45) targets.splice(i, 1);
      }
      for (let i = splatters.length - 1; i >= 0; i--) {
        splatters[i].life -= dt;
        if (splatters[i].life <= 0) splatters.splice(i, 1);
      }

      // Draw Sunnmøre Alpine Snow Backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#1e1b4b');
      bg.addColorStop(0.55, '#312e81');
      bg.addColorStop(0.56, '#e2e8f0');
      bg.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Targets
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of targets) {
        const icon = t.kind === 'gold' ? '🏆' : t.kind === 'gull' ? '🕊️' : '⛄';
        ctx.fillText(icon, t.x, t.y);
      }

      // Snowball splatters
      for (const s of splatters) {
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, s.life * 3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 16 * (1 - s.life), 0, Math.PI * 2);
        ctx.fill();
      }

      hudTick += dt;
      if (hudTick >= 0.1) {
        hudTick = 0;
        setHud({ score, timeLeft: Math.ceil(timeLeft), hits });
      }

      if (timeLeft <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        onFinish(score);
        return;
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onFinish]);

  return (
    <div className="flex flex-col items-center">
      <div className="w-full max-w-[560px] flex items-center justify-between text-xs font-extrabold mb-2 px-1">
        <span className="text-indigo-300">Score: {hud.score}</span>
        <span className="text-amber-300">Hits: {hud.hits}</span>
        <span className="text-slate-200">Time: {hud.timeLeft}s</span>
      </div>
      <canvas
        ref={canvasRef}
        width={560}
        height={340}
        className="w-full max-w-[560px] rounded-2xl border-2 border-indigo-400/50 cursor-crosshair bg-indigo-950"
      />
    </div>
  );
};

// =========================================================================
// MASTER CLUB PENGUIN-INSPIRED MINI-GAMES ARCADE MODAL
// =========================================================================
export const MiniGamesHubModal: React.FC<MiniGamesHubModalProps> = ({
  open,
  onClose,
  records,
  playerNok,
  onCompleteGame,
}) => {
  const [selectedGame, setSelectedGame] = useState<MiniGameId | null>(null);
  const [playNonce, setPlayNonce] = useState(0);
  const [lastResult, setLastResult] = useState<{ gameId: MiniGameId; score: number; nok: number } | null>(
    null,
  );

  if (!open) return null;

  const handleFinish = (gameId: MiniGameId, score: number) => {
    const nokEarned = Math.max(25, Math.round(score * 0.45));
    soundFx.playCoin();
    onCompleteGame(gameId, score, nokEarned);
    setLastResult({ gameId, score, nok: nokEarned });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
      data-testid="minigames-hub-modal"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[#111827] border-2 border-sky-400/45 rounded-3xl p-5 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg">
              <Gamepad2 className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">
                NTNU Ålesund Club Arcade
              </h2>
              <p className="text-xs text-slate-400">
                Club Penguin-inspired campus mini-games • Earn NOK, XP &amp; Gold Medals
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-black">
              {playerNok} NOK
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedGame(null);
                setLastResult(null);
                onClose();
              }}
              aria-label="Close Mini-Games Arcade"
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/30 text-slate-300 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Lobby Grid vs Active Game */}
        {!selectedGame ? (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {(Object.keys(GAME_META) as MiniGameId[]).map((gid) => {
              const meta = GAME_META[gid];
              const rec = records[gid];
              return (
                <div
                  key={gid}
                  className="rounded-2xl bg-slate-900/90 border border-white/10 hover:border-sky-400/50 p-4 flex flex-col justify-between transition"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div
                        className={`w-9 h-9 rounded-xl bg-gradient-to-br ${meta.accent} flex items-center justify-center text-white shadow`}
                      >
                        {meta.icon}
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-bold text-sky-200">
                        {meta.inspiredBy}
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-white">{meta.title}</h3>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{meta.subtitle}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-300 font-bold flex items-center gap-2">
                      <span className="flex items-center gap-1 text-amber-300">
                        <Trophy className="w-3.5 h-3.5" /> {rec.highScore}
                      </span>
                      <span className="flex items-center gap-1 text-sky-300">
                        <Award className="w-3.5 h-3.5" /> {rec.medal}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLastResult(null);
                        setSelectedGame(gid);
                        setPlayNonce((n) => n + 1);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs flex items-center gap-1 transition"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Play
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-base font-black text-white">{GAME_META[selectedGame].title}</h3>
                <p className="text-xs text-slate-400">{GAME_META[selectedGame].controlsHint}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedGame(null);
                  setLastResult(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
              >
                ← All Games
              </button>
            </div>

            {lastResult ? (
              <div className="rounded-2xl bg-slate-900 border-2 border-amber-400/50 p-6 text-center">
                <div className="text-4xl mb-2">🏆</div>
                <div className="text-xs font-black uppercase tracking-widest text-amber-300">
                  Round Complete!
                </div>
                <div className="text-3xl font-black text-white mt-1">
                  {lastResult.score} Points
                </div>
                <div className="text-sm font-extrabold text-emerald-300 mt-1">
                  +{lastResult.nok} NOK &amp; +{Math.round(lastResult.score * 0.25)} XP Earned!
                </div>
                <div className="mt-5 flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setLastResult(null);
                      setPlayNonce((n) => n + 1);
                    }}
                    className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition"
                  >
                    <RotateCcw className="w-4 h-4" /> Play Again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGame(null);
                      setLastResult(null);
                    }}
                    className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition"
                  >
                    Back to Arcade
                  </button>
                </div>
              </div>
            ) : (
              <div key={`${selectedGame}-${playNonce}`}>
                {selectedGame === 'barista_catch' && (
                  <BaristaCatchGame onFinish={(s) => handleFinish('barista_catch', s)} />
                )}
                {selectedGame === 'fjord_surfer' && (
                  <FjordSurferGame onFinish={(s) => handleFinish('fjord_surfer', s)} />
                )}
                {selectedGame === 'waffletron' && (
                  <WaffletronGame onFinish={(s) => handleFinish('waffletron', s)} />
                )}
                {selectedGame === 'snowball_toss' && (
                  <SnowballTossGame onFinish={(s) => handleFinish('snowball_toss', s)} />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
