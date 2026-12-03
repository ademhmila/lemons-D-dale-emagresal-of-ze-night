/**
 * Zero-asset retro SFX synthesized with the Web Audio API.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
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

  victory() {
    this.tone(523, 523, 0.14, 'triangle', 0.3, 0);
    this.tone(659, 659, 0.14, 'triangle', 0.3, 0.14);
    this.tone(784, 784, 0.14, 'triangle', 0.3, 0.28);
    this.tone(1046, 1046, 0.4, 'triangle', 0.35, 0.42);
  }

  timeUp() {
    this.tone(400, 100, 0.6, 'sawtooth', 0.3);
  }
}
