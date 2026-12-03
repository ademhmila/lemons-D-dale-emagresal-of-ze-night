import { THEME } from '../config';
import type { MazeResult } from './Maze';
import type { Player, PlayerEffects } from './Player';
import type { Bot } from './Bot';

const EFFECT_LABELS: Record<string, string> = {
  invertedControls: 'INVERTED CONTROLS',
  invertedPoints: 'INVERTED POINTS',
  tripleLaser: 'TRIPLE LASER',
  megaBeam: 'MEGA BEAM',
  rapidFire: 'RAPID FIRE',
  shield: 'SHIELD',
  speedBoost: 'SPEED BOOST',
  minimapRadar: 'RADAR ONLINE',
  scoreMultiplier: '2x SCORE',
  chargeShot: 'CHARGE SHOT',
};

const EFFECT_MAX: Record<string, number> = {
  invertedControls: 6,
  invertedPoints: 10,
  tripleLaser: 12,
  megaBeam: 10,
  rapidFire: 12,
  shield: 14,
  speedBoost: 10,
  minimapRadar: 20,
  scoreMultiplier: 15,
  chargeShot: 14,
};

export interface HudState {
  score: number;
  doorsEntered: number;
  shots: number;
  wallsDestroyed: number;
  timeRemaining: number;
  effects: PlayerEffects;
  sequenceProgress: number; // 0..3
  twoPlayer: boolean;
  score2?: number;
  phase: 'cyan' | 'magenta';
  chargeLevel: number;
}

export class HUD {
  root: HTMLDivElement;
  private statScore: HTMLElement;
  private statScore2: HTMLElement | null = null;
  private statTimer: HTMLElement;
  private statDoors: HTMLElement;
  private statShots: HTMLElement;
  private statWalls: HTMLElement;
  private effectsBox: HTMLElement;
  private warningBox: HTMLElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private sequenceBox: HTMLElement;
  private phaseBadge: HTMLElement;
  private seedBadge: HTMLElement;
  private flashBox: HTMLElement;
  private flashTimeout: ReturnType<typeof setTimeout> | null = null;
  onMuteToggle: (() => void) | null = null;

  constructor(private container: HTMLElement, twoPlayer: boolean, seed: string) {
    this.root = document.createElement('div');
    this.root.id = 'hud';

    const top = document.createElement('div');
    top.className = 'hud-top';

    const left = document.createElement('div');
    left.style.display = 'flex';
    left.style.gap = '10px';

    this.statScore = this.makeStat('SCORE', '0');
    this.statTimer = this.makeStat('TIME', '90');
    this.statDoors = this.makeStat('DOORS', '0');
    this.statShots = this.makeStat('SHOTS', '0');
    this.statWalls = this.makeStat('WALLS', '0');
    left.append(this.statScore, this.statTimer, this.statDoors, this.statShots, this.statWalls);

    if (twoPlayer) {
      this.statScore2 = this.makeStat('P2 SCORE', '0');
      this.statScore2.style.borderColor = THEME.colors.player2;
    }

    top.appendChild(left);
    if (this.statScore2) top.appendChild(this.statScore2);

    this.effectsBox = document.createElement('div');
    this.effectsBox.className = 'hud-effects';

    this.sequenceBox = document.createElement('div');
    this.sequenceBox.className = 'hud-effects';
    this.sequenceBox.style.top = 'auto';
    this.sequenceBox.style.bottom = '16px';
    this.sequenceBox.style.left = '16px';
    this.sequenceBox.style.flexDirection = 'row';

    this.warningBox = document.createElement('div');
    this.warningBox.className = 'hud-warning';
    this.warningBox.style.display = 'none';

    const muteBtn = document.createElement('button');
    muteBtn.className = 'mute-btn';
    muteBtn.textContent = '🔊';
    muteBtn.onclick = () => {
      muteBtn.textContent = muteBtn.textContent === '🔊' ? '🔇' : '🔊';
      this.onMuteToggle?.();
    };

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'minimap';
    this.minimapCanvas.width = 140;
    this.minimapCanvas.height = 140;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.phaseBadge = document.createElement('div');
    this.phaseBadge.className = 'hud-stat';
    this.phaseBadge.style.position = 'absolute';
    this.phaseBadge.style.top = '0';
    this.phaseBadge.style.right = twoPlayer ? '150px' : '0';
    this.phaseBadge.innerHTML = `<div class="label">PHASE</div><div class="value">CYAN</div>`;

    this.seedBadge = document.createElement('div');
    this.seedBadge.className = 'small-note';
    this.seedBadge.style.position = 'absolute';
    this.seedBadge.style.bottom = '16px';
    this.seedBadge.style.left = '50%';
    this.seedBadge.style.transform = 'translateX(-50%)';
    this.seedBadge.textContent = `SEED: ${seed}`;

    this.flashBox = document.createElement('div');
    this.flashBox.className = 'hud-warning';
    this.flashBox.style.display = 'none';
    this.flashBox.style.top = '38%';

    this.root.append(
      top, this.effectsBox, this.sequenceBox, this.warningBox, this.flashBox,
      muteBtn, this.minimapCanvas, this.phaseBadge, this.seedBadge,
    );
    container.appendChild(this.root);
  }

  flashMessage(text: string, color: string, durationMs = 1300) {
    this.flashBox.textContent = text;
    this.flashBox.style.color = color;
    this.flashBox.style.textShadow = `0 0 16px ${color}`;
    this.flashBox.style.display = 'block';
    if (this.flashTimeout) clearTimeout(this.flashTimeout);
    this.flashTimeout = setTimeout(() => {
      this.flashBox.style.display = 'none';
    }, durationMs);
  }

  private makeStat(label: string, value: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'hud-stat';
    el.innerHTML = `<div class="label">${label}</div><div class="value">${value}</div>`;
    return el;
  }

  private setValue(el: HTMLElement, value: string) {
    const v = el.querySelector('.value');
    if (v) v.textContent = value;
  }

  setSequenceDisplay(order: ('cyan' | 'rose' | 'yellow')[], progress: number) {
    this.sequenceBox.innerHTML = '';
    const colorMap: Record<string, string> = {
      cyan: THEME.colors.accentPrimary,
      rose: THEME.colors.accentSecondary,
      yellow: THEME.colors.accentTertiary,
    };
    order.forEach((c, i) => {
      const chip = document.createElement('div');
      chip.className = 'hud-effect-chip';
      chip.style.borderColor = colorMap[c];
      chip.style.opacity = i < progress ? '1' : '0.35';
      chip.textContent = `${i + 1}. ${c.toUpperCase()}`;
      this.sequenceBox.appendChild(chip);
    });
  }

  update(state: HudState) {
    this.setValue(this.statScore, Math.round(state.score).toString());
    const warn = state.timeRemaining <= 10;
    this.statTimer.querySelector('.value')!.className = `value${warn ? ' warn' : ''}`;
    this.setValue(this.statTimer, Math.max(0, Math.ceil(state.timeRemaining)).toString());
    this.setValue(this.statDoors, state.doorsEntered.toString());
    this.setValue(this.statShots, state.shots.toString());
    this.setValue(this.statWalls, state.wallsDestroyed.toString());
    if (this.statScore2 && state.score2 !== undefined) {
      this.setValue(this.statScore2, Math.round(state.score2).toString());
    }

    this.effectsBox.innerHTML = '';
    for (const key of Object.keys(state.effects) as (keyof PlayerEffects)[]) {
      const timeLeft = state.effects[key];
      if (timeLeft <= 0) continue;
      const max = EFFECT_MAX[key] ?? 10;
      const chip = document.createElement('div');
      chip.className = 'hud-effect-chip';
      chip.textContent = EFFECT_LABELS[key] ?? key;
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.style.width = `${Math.max(0, (timeLeft / max) * 100)}%`;
      chip.appendChild(bar);
      this.effectsBox.appendChild(chip);
    }

    this.warningBox.style.display = state.effects.invertedControls > 0 ? 'block' : 'none';
    this.warningBox.textContent = 'CONTROLS INVERTED!';

    const phaseColor = state.phase === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta;
    this.phaseBadge.style.borderColor = phaseColor;
    this.setValue(this.phaseBadge, state.phase.toUpperCase());
  }

  renderMinimap(maze: MazeResult, players: Player[], bots: Bot[], radarActive: boolean) {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const sx = w / maze.width;
    const sy = h / maze.height;

    ctx.fillStyle = 'rgba(0,240,255,0.08)';
    ctx.fillRect(0, 0, w, h);

    // Exit
    ctx.fillStyle = THEME.colors.exit;
    ctx.beginPath();
    ctx.arc(maze.exit.x * sx, maze.exit.y * sy, 4, 0, Math.PI * 2);
    ctx.fill();

    if (radarActive) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (const door of maze.doors) {
        ctx.beginPath();
        ctx.arc(door.pos.x * sx, door.pos.y * sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = THEME.colors.bot;
      for (const bot of bots) {
        if (!bot.alive) continue;
        ctx.beginPath();
        ctx.arc(bot.pos.x * sx, bot.pos.y * sy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const p of players) {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.pos.x * sx, p.pos.y * sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  destroy() {
    this.root.remove();
  }
}
