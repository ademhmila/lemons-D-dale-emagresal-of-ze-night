/**
 * Zero-asset retro SFX synthesized with the Web Audio API.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch {
      // No Web Audio support, or the browser refused to construct a context — SFX just stay silent.
      return null;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  /** Creates/resumes the AudioContext ahead of time so the first real SFX isn't the one paying for it. */
  async warmUp(): Promise<boolean> {
    const wasMuted = this.muted;
    this.muted = false;
    const ctx = this.ensure();
    this.muted = wasMuted;
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        // Some browsers never settle this promise at all without a prior user
        // gesture (no resolve, no reject) — race it so warm-up can't hang the
        // boot sequence forever; it'll resume for real on the next click/key.
        await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 1200))]);
      } catch {
        // Needs a real user gesture first in some browsers — it'll resume on the next click/key anyway.
      }
    }
    return true;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0,
  ) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const t0 = ctx.currentTime + delay;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + Math.min(0.02, duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noise(duration: number, gainPeak: number, delay = 0, filterFreq = 1200) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    gain.gain.setValueAtTime(gainPeak, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  laserShot() {
    this.tone(1100, 220, 0.11, 'sawtooth', 0.22);
  }

  megaBeam() {
    this.tone(220, 900, 0.35, 'sawtooth', 0.3);
    this.noise(0.35, 0.08, 0, 4000);
  }

  wallBreak() {
    this.noise(0.22, 0.4, 0, 1800);
    this.tone(180, 60, 0.18, 'square', 0.15);
  }

  wallRicochet() {
    this.tone(500, 900, 0.08, 'triangle', 0.2);
  }

  doorOpen() {
    this.tone(400, 800, 0.18, 'sine', 0.25);
    this.tone(800, 1200, 0.22, 'sine', 0.18, 0.05);
  }

  doorGood() {
    this.tone(500, 1400, 0.25, 'triangle', 0.25);
  }

  doorBad() {
    this.tone(400, 120, 0.3, 'sawtooth', 0.25);
  }

  invertAlert() {
    this.tone(900, 300, 0.15, 'square', 0.22);
    this.tone(300, 900, 0.15, 'square', 0.22, 0.16);
  }

  sequenceFanfare() {
    this.tone(523, 523, 0.12, 'square', 0.25, 0);
    this.tone(659, 659, 0.12, 'square', 0.25, 0.12);
    this.tone(784, 784, 0.12, 'square', 0.25, 0.24);
    this.tone(1046, 1046, 0.3, 'square', 0.3, 0.36);
  }

  hit() {
    this.noise(0.15, 0.3, 0, 900);
    this.tone(220, 80, 0.15, 'sawtooth', 0.2);
  }

  teleport() {
    this.tone(200, 1600, 0.3, 'sine', 0.22);
  }

  pickup() {
    this.tone(700, 1100, 0.14, 'triangle', 0.22);
  }

  countdownTick() {
    this.tone(880, 880, 0.08, 'square', 0.15);
  }

  clutchTick(secondsLeft: number) {
    const urgency = Math.max(0, Math.min(1, (10 - secondsLeft) / 10));
    const freq = 740 + urgency * 520;
    this.tone(freq, freq * 0.9, 0.07, 'square', 0.14 + urgency * 0.1);
    if (secondsLeft <= 5) {
      this.tone(freq * 1.25, freq * 1.1, 0.06, 'triangle', 0.14, 0.12);
    }
  }

  victory() {
    this.tone(523.25, 523.25, 0.13, 'triangle', 0.3, 0);
    this.tone(659.25, 659.25, 0.13, 'triangle', 0.3, 0.12);
    this.tone(783.99, 783.99, 0.13, 'triangle', 0.3, 0.24);
    this.tone(1046.5, 1046.5, 0.22, 'triangle', 0.35, 0.36);
    this.tone(1318.5, 1318.5, 0.45, 'sine', 0.28, 0.52);
    this.tone(261.63, 261.63, 0.55, 'sawtooth', 0.1, 0.36);
  }

  timeUp() {
    this.tone(400, 100, 0.6, 'sawtooth', 0.3);
  }

  /** Defeat cue — the deliberate inverse of victory()'s ascending arpeggio: a descending sawtooth sweep ending in a low noise hit. */
  defeat() {
    this.tone(1318.5, 1318.5, 0.13, 'sawtooth', 0.3, 0);
    this.tone(1046.5, 1046.5, 0.13, 'sawtooth', 0.3, 0.12);
    this.tone(783.99, 783.99, 0.13, 'sawtooth', 0.3, 0.24);
    this.tone(659.25, 400, 0.35, 'sawtooth', 0.32, 0.36);
    this.tone(220, 55, 0.5, 'sawtooth', 0.28, 0.5);
    this.noise(0.4, 0.25, 0.55, 600);
  }

  perfectBeat() {
    this.tone(1200, 1800, 0.1, 'square', 0.3);
    this.tone(1800, 2400, 0.08, 'sine', 0.2, 0.05);
  }

  gateOpen() {
    this.tone(220, 1200, 0.5, 'sawtooth', 0.28);
    this.noise(0.3, 0.2, 0, 3000);
  }

  phaseShift() {
    this.tone(1000, 300, 0.25, 'sine', 0.2);
    this.tone(300, 1000, 0.25, 'sine', 0.2, 0.1);
  }

  echoSpawn() {
    this.tone(260, 520, 0.4, 'triangle', 0.2);
    this.tone(520, 260, 0.4, 'triangle', 0.15, 0.1);
  }

  decoyBot() {
    this.tone(150, 400, 0.2, 'square', 0.22);
  }

  pact() {
    this.tone(700, 500, 0.1, 'triangle', 0.22, 0);
    this.tone(500, 700, 0.1, 'triangle', 0.22, 0.1);
  }

  sensorLit() {
    this.tone(900, 1300, 0.14, 'sine', 0.22);
  }

  dash() {
    this.tone(300, 1100, 0.14, 'sine', 0.26);
  }

  /** Short glassy chime for a Mutating Door morphing into a new kind. */
  doorMutate() {
    this.tone(660, 990, 0.12, 'sine', 0.18);
    this.tone(990, 1320, 0.14, 'triangle', 0.14, 0.08);
  }

  // --- Optional synthwave background loop (zero external assets) ---
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;

  startMusic(bpm: number) {
    if (this.musicTimer) return;
    const beatSec = 60 / bpm;
    const bassNotes = [110, 110, 130.81, 98];
    const padNotes = [220, 261.63, 196, 293.66];
    this.musicStep = 0;
    this.musicTimer = setInterval(() => {
      const i = this.musicStep % bassNotes.length;
      this.tone(bassNotes[i], bassNotes[i] * 0.98, beatSec * 0.85, 'sawtooth', 0.07);
      if (this.musicStep % 2 === 0) {
        this.tone(padNotes[i], padNotes[i], beatSec * 1.6, 'triangle', 0.035);
      }
      this.musicStep += 1;
    }, beatSec * 1000);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
