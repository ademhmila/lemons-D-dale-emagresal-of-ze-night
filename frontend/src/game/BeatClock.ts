import { GAME } from '../config';

/**
 * Drives the arena's beat-synced visual pulse and the "Perfect Beat" firing
 * bonus — shooting within a small window of the beat tick is rewarded.
 */
export class BeatClock {
  private startTime = performance.now() / 1000;
  readonly beatDuration: number;

  constructor(bpm: number = GAME.beatBpm) {
    this.beatDuration = 60 / bpm;
  }

  private phaseAt(nowSec: number): number {
    const t = (nowSec - this.startTime) % this.beatDuration;
    return t / this.beatDuration;
  }

  /** 1 right on the beat, decaying toward 0 — for glow/scale pulsing. */
  pulse(nowSec: number): number {
    const phase = this.phaseAt(nowSec);
    return Math.pow(1 - phase, 3);
  }

  isPerfectWindow(nowSec: number): boolean {
    const phase = this.phaseAt(nowSec);
    const t = phase * this.beatDuration;
    return t < GAME.perfectBeatWindow || this.beatDuration - t < GAME.perfectBeatWindow;
  }
}
