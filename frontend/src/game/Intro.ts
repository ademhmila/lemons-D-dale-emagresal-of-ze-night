import { CHARACTERS, GAME, THEME, type CharacterId } from '../config';
import { checkLeaderboardClient } from '../net/api';
import { LEVELS } from './levels';
import { generateMaze } from './Maze';
import type { AudioEngine } from './AudioEngine';

const SKIP_INTRO_KEY = 'neon-laser-maze:skip-intro';

export function getSkipIntro(): boolean {
  try {
    return localStorage.getItem(SKIP_INTRO_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSkipIntro(value: boolean) {
  try {
    localStorage.setItem(SKIP_INTRO_KEY, value ? '1' : '0');
  } catch {
    /* ignore quota/privacy errors */
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface Stage {
  label: string;
  weight: number;
}

const STAGES: Stage[] = [
  { label: 'CHARGEMENT DES SPRITES 2D...', weight: 1 },
  { label: 'GÉNÉRATION & VALIDATION DES NIVEAUX...', weight: 2 },
  { label: 'INITIALISATION DU SYNTHÉ AUDIO...', weight: 1 },
  { label: 'CONNEXION AU CLIENT LEADERBOARD...', weight: 1 },
];
const TOTAL_WEIGHT = STAGES.reduce((sum, s) => sum + s.weight, 0);
const MIN_DISPLAY_MS = 2000;
const READY_HOLD_MS = 1100;
/** No single stage (a slow/offline backend, a stuck AudioContext resume, a missing sprite, …) may block longer than this. */
const STAGE_TIMEOUT_MS = 2500;
/** Absolute ceiling across the whole sequence, independent of per-stage timeouts — the last-resort guarantee that the bar always reaches 100%. */
const MAX_TOTAL_LOAD_MS = 9000;

type Phase = 'loading' | 'ready' | 'done';

/**
 * Races a stage's promise against a timeout that *resolves* (never rejects)
 * so a hang (e.g. a never-settling AudioContext.resume(), a stalled fetch)
 * can't block progress — it just gets logged and skipped.
 */
function withTimeout(promise: Promise<void>, ms: number, label: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[Intro] stage "${label}" exceeded ${ms}ms — continuing without waiting for it`);
      resolve();
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Canvas-rendered boot sequence: a neon progress bar driven by real
 * readiness work (sprite/config load, level validation, audio warm-up,
 * leaderboard-client check), floored by a minimum display time so it never
 * feels like a single flickering frame. Space/Enter/click skips instantly.
 */
export class Intro {
  private startTime = performance.now();
  private completedWeight = 0;
  private realProgress = 0;
  private displayProgress = 0;
  private stageLabel = STAGES[0].label;
  private phase: Phase = 'loading';
  private readyAt = 0;
  private onComplete: () => void;
  private finished = false;

  constructor(private audio: AudioEngine, onComplete: () => void) {
    this.onComplete = onComplete;
    this.runStages().catch(() => {
      // Any stage failing is non-fatal — still let the player in.
      this.completedWeight = TOTAL_WEIGHT;
      this.realProgress = 1;
    });
  }

  private async runStages() {
    await this.runStage(0, async () => {
      void CHARACTERS.length; // sprite/config set is static — simulate the read for a readable beat
      await delay(180);
    });

    await this.runStage(1, async () => {
      for (const level of LEVELS) {
        const maze = generateMaze(level.seed, level.cols, level.rows, GAME.cellSize, {
          destructibleChance: level.destructibleChance,
          doorKindWeights: level.doorKindWeights,
          sequenceDoors: level.sequenceDoors,
          phaseShift: level.phaseShift,
          prismSensor: level.prismSensor,
          botCount: level.botCount,
        });
        if (!maze.exit || !maze.spawn) throw new Error(`level ${level.id} failed validation`);
        await delay(10); // yield between levels so the bar advances smoothly, not in one jump
      }
    });

    await this.runStage(2, async () => {
      await this.audio.warmUp();
      await delay(120);
    });

    await this.runStage(3, async () => {
      await checkLeaderboardClient();
    });
  }

  private async runStage(index: number, fn: () => Promise<void>) {
    if (this.finished) return;
    this.stageLabel = STAGES[index].label;
    const startedAt = performance.now();
    const startPct = Math.round((this.completedWeight / TOTAL_WEIGHT) * 100);
    console.log(`[Intro] stage ${index + 1}/${STAGES.length} start at ${startPct}% — ${this.stageLabel}`);
    try {
      await withTimeout(fn(), STAGE_TIMEOUT_MS, this.stageLabel);
    } catch (err) {
      // A stage rejecting (missing sprite, failed level validation, a thrown
      // error anywhere in it) is non-fatal — log it and keep moving forward.
      console.warn(`[Intro] stage "${this.stageLabel}" failed, continuing:`, err);
    }
    this.completedWeight += STAGES[index].weight;
    this.realProgress = this.completedWeight / TOTAL_WEIGHT;
    console.log(
      `[Intro] stage ${index + 1}/${STAGES.length} done in ${Math.round(performance.now() - startedAt)}ms — progress now ${Math.round(this.realProgress * 100)}%`,
    );
  }

  /** Space / Enter / click — jump straight to the main menu. */
  skip() {
    if (this.phase === 'done') return;
    this.finished = true;
    this.phase = 'done';
    this.onComplete();
  }

  update(dt: number) {
    if (this.phase === 'done') return;

    const elapsed = performance.now() - this.startTime;

    // Last-resort safety net: even if every per-stage timeout somehow failed
    // to unblock a hang, never let the player stare at a frozen bar forever.
    if (elapsed >= MAX_TOTAL_LOAD_MS && this.realProgress < 1) {
      console.warn('[Intro] max load time exceeded — forcing progress to 100%');
      this.realProgress = 1;
    }

    const target = this.phase === 'ready' ? 1 : this.realProgress;
    this.displayProgress += (target - this.displayProgress) * Math.min(1, dt * 5);
    if (Math.abs(target - this.displayProgress) < 0.003) this.displayProgress = target;

    if (this.phase === 'loading' && this.realProgress >= 1 && elapsed >= MIN_DISPLAY_MS) {
      this.phase = 'ready';
      this.readyAt = performance.now();
    }

    if (this.phase === 'ready' && performance.now() - this.readyAt >= READY_HOLD_MS) {
      this.skip();
    }
  }

  private characterColor(): string {
    try {
      const saved = localStorage.getItem('neon-laser-maze:character') as CharacterId | null;
      const def = CHARACTERS.find((c) => c.id === saved);
      return def?.color ?? THEME.colors.accentPrimary;
    } catch {
      return THEME.colors.accentPrimary;
    }
  }

  /** Read-only snapshot for the React IntroOverlay to render each frame — no logic lives here. */
  getSnapshot(): IntroSnapshot {
    return {
      pct: Math.max(0, Math.min(1, this.displayProgress)),
      stageLabel: this.stageLabel,
      ready: this.phase === 'ready',
      characterColor: this.characterColor(),
    };
  }
}

export interface IntroSnapshot {
  pct: number;
  stageLabel: string;
  ready: boolean;
  characterColor: string;
}
