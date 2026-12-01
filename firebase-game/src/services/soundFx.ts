// Procedural Web Audio API SFX synthesizer (zero external audio files, zero broken URLs)

class CampusSoundFx {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private beep(freq: number, dur: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainVal, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playCoin() {
    this.beep(988, 0.09, 'triangle', 0.09, 0);
    this.beep(1319, 0.16, 'triangle', 0.09, 0.07);
  }

  playVending() {
    this.beep(320, 0.08, 'square', 0.05, 0);
    this.beep(480, 0.08, 'square', 0.05, 0.09);
    this.beep(220, 0.14, 'triangle', 0.07, 0.18);
  }

  playGearShift(up: boolean) {
    this.beep(up ? 260 : 190, 0.07, 'sawtooth', 0.05, 0);
    this.beep(up ? 390 : 140, 0.09, 'sawtooth', 0.04, 0.05);
  }

  playHorn() {
    this.beep(415, 0.18, 'sawtooth', 0.06, 0);
    this.beep(523, 0.18, 'sawtooth', 0.05, 0);
    this.beep(415, 0.24, 'sawtooth', 0.06, 0.22);
    this.beep(523, 0.24, 'sawtooth', 0.05, 0.22);
  }

  playRomanceChime() {
    this.beep(523.25, 0.16, 'sine', 0.08, 0);
    this.beep(659.25, 0.18, 'sine', 0.08, 0.1);
    this.beep(783.99, 0.24, 'sine', 0.08, 0.2);
    this.beep(1046.5, 0.34, 'triangle', 0.07, 0.32);
  }

  playWooHooFanfare() {
    const notes = [523, 659, 784, 1046, 988, 1046];
    notes.forEach((n, idx) => {
      this.beep(n, 0.18, 'triangle', 0.08, idx * 0.11);
    });
  }

  playWantedStar() {
    this.beep(660, 0.12, 'sawtooth', 0.06, 0);
    this.beep(880, 0.18, 'sawtooth', 0.06, 0.11);
  }

  playBusted() {
    this.beep(240, 0.22, 'sawtooth', 0.08, 0);
    this.beep(180, 0.35, 'sawtooth', 0.08, 0.2);
  }

  playArcadeHit(good: boolean) {
    if (good) {
      this.beep(740, 0.07, 'triangle', 0.08, 0);
      this.beep(1080, 0.1, 'triangle', 0.07, 0.05);
    } else {
      this.beep(160, 0.18, 'sawtooth', 0.07, 0);
    }
  }
}

export const soundFx = new CampusSoundFx();
