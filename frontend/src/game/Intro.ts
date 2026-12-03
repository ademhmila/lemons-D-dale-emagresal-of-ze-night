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

type Phase = 'loading' | 'ready' | 'done';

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
    await fn();
    this.completedWeight += STAGES[index].weight;
    this.realProgress = this.completedWeight / TOTAL_WEIGHT;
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

  render(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const nowSec = performance.now() / 1000;

    ctx.save();
    ctx.fillStyle = THEME.colors.background;
    ctx.fillRect(0, 0, width, height);

    // Faint scrolling grid for atmosphere, matching the in-game arena floor.
    ctx.strokeStyle = THEME.colors.grid;
    ctx.lineWidth = 1;
    const gridSize = 56;
    const scroll = (nowSec * 14) % gridSize;
    for (let x = -gridSize; x < width + gridSize; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x + scroll, 0);
      ctx.lineTo(x + scroll, height);
      ctx.stroke();
    }

    const cx = width / 2;
    const titleY = height / 2 - 90;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = THEME.colors.accentPrimary;
    ctx.shadowColor = THEME.colors.accentPrimary;
    ctx.shadowBlur = 20 + Math.sin(nowSec * 3) * 6;
    ctx.font = 'bold 40px Consolas';
    ctx.fillText(THEME.title, cx, titleY);
    ctx.shadowBlur = 0;

    ctx.fillStyle = THEME.colors.textDim;
    ctx.font = '13px Consolas';
    ctx.fillText(THEME.subtitle, cx, titleY + 34);

    // --- Progress bar ---
    const barW = Math.min(520, width * 0.72);
    const barH = 18;
    const barX = cx - barW / 2;
    const barY = height / 2 + 10;
    const pct = Math.max(0, Math.min(1, this.displayProgress));

    ctx.strokeStyle = THEME.colors.accentPrimary;
    ctx.lineWidth = 2;
    ctx.shadowColor = THEME.colors.accentPrimary;
    ctx.shadowBlur = 12;
    ctx.strokeRect(barX, barY, barW, barH);
    ctx.shadowBlur = 0;

    ctx.fillStyle = 'rgba(0,240,255,0.08)';
    ctx.fillRect(barX, barY, barW, barH);

    if (pct > 0) {
      const fillW = barW * pct;
      const grad = ctx.createLinearGradient(barX, 0, barX + fillW, 0);
      grad.addColorStop(0, THEME.colors.accentSecondary);
      grad.addColorStop(1, THEME.colors.accentPrimary);
      ctx.fillStyle = grad;
      ctx.shadowColor = THEME.colors.accentPrimary;
      ctx.shadowBlur = 10;
      ctx.fillRect(barX, barY, fillW, barH);
      ctx.shadowBlur = 0;

      // Laser spark tip at the leading edge.
      const tipX = barX + fillW;
      const tipY = barY + barH / 2;
      const flicker = 0.7 + Math.sin(nowSec * 24) * 0.3;
      ctx.fillStyle = THEME.colors.accentTertiary;
      ctx.shadowColor = THEME.colors.accentTertiary;
      ctx.shadowBlur = 18 * flicker;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // A small 2D character riding the fill edge.
      const shipColor = this.characterColor();
      ctx.save();
      ctx.translate(tipX, barY - 14);
      ctx.fillStyle = shipColor;
      ctx.shadowColor = shipColor;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.shadowBlur = 0;
    }

    // Percentage + stage readout.
    ctx.fillStyle = THEME.colors.textPrimary;
    ctx.font = 'bold 15px Consolas';
    ctx.fillText(`${Math.round(pct * 100)}%`, cx, barY + barH + 26);

    ctx.fillStyle = THEME.colors.textDim;
    ctx.font = '11px Consolas';
    ctx.letterSpacing = '1px';
    const statusText = this.phase === 'ready' ? 'PRÊT · ENTRÉE DANS L’ARÈNE' : this.stageLabel;
    ctx.fillText(statusText, cx, barY + barH + 48);
    ctx.letterSpacing = '0px';

    if (this.phase === 'ready') {
      const pulse = 0.6 + Math.sin(nowSec * 6) * 0.4;
      ctx.fillStyle = THEME.colors.success;
      ctx.shadowColor = THEME.colors.success;
      ctx.shadowBlur = 16 * pulse;
      ctx.font = 'bold 20px Consolas';
      ctx.fillText('▶ ENTRER DANS L’ARÈNE', cx, barY + barH + 90);
      ctx.shadowBlur = 0;
    }

    // Skip hint, bottom of screen.
    ctx.fillStyle = 'rgba(234,252,255,0.4)';
    ctx.font = '11px Consolas';
    ctx.fillText('[ESPACE] / [ENTRÉE] / CLIC — PASSER L’INTRO', cx, height - 28);

    ctx.restore();
  }
}
