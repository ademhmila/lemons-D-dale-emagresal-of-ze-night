import { THEME } from '../config';
import type { MazeResult } from './Maze';
import type { Player, PlayerEffects } from './Player';
import type { Bot } from './Bot';

const CHEER_EMOJIS = ['🔥', '⚡', '👏'] as const;
type CheerEmoji = typeof CHEER_EMOJIS[number];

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

export interface SquadMemberHud {
  id: string;
  nickname: string;
  color: string;
  score: number;
  isHuman: boolean;
}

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
  squad?: SquadMemberHud[];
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
  private squadStrip: HTMLElement | null = null;
  private squadChips = new Map<string, HTMLElement>();
  private warningBox: HTMLElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private sequenceBox: HTMLElement;
  private phaseBadge: HTMLElement;
  private complianceBadge: HTMLElement;
  private shareBtn: HTMLButtonElement | null = null;
  private seedBadge: HTMLElement;
  private flashBox: HTMLElement;
  private flashTimeout: ReturnType<typeof setTimeout> | null = null;
  onMuteToggle: (() => void) | null = null;
  onPauseClick: (() => void) | null = null;
  onCameraToggle: (() => void) | null = null;
  onShareClick: (() => void) | null = null;

  constructor(
    private container: HTMLElement,
    playerCount: number,
    seed: string,
    levelLabel?: string,
    compliant = true,
    spectatorOpts?: { code: string; onCheer: (emoji: CheerEmoji) => void; onExit: () => void },
  ) {
    this.root = document.createElement('div');
    this.root.id = 'hud';

    const top = document.createElement('div');
    top.className = 'hud-top';

    const left = document.createElement('div');
    left.className = 'hud-group';

    this.statScore = this.makeStat('SCORE', '0');
    this.statTimer = this.makeStat('TIME', '90');
    this.statDoors = this.makeStat('DOORS', '0');
    this.statShots = this.makeStat('SHOTS', '0');
    this.statWalls = this.makeStat('WALLS', '0');
    left.append(this.statScore, this.statTimer, this.statDoors, this.statShots, this.statWalls);

    const right = document.createElement('div');
    right.className = 'hud-group';

    if (playerCount >= 2) {
      this.statScore2 = this.makeStat('SQUAD', `${playerCount}P`);
      this.statScore2.style.borderColor = THEME.colors.player2;
      right.appendChild(this.statScore2);
    }

    this.effectsBox = document.createElement('div');
    this.effectsBox.className = 'hud-effects';

    if (playerCount >= 2) {
      this.squadStrip = document.createElement('div');
      this.squadStrip.className = 'hud-squad';
      this.effectsBox.style.top = '114px';
    }

    this.sequenceBox = document.createElement('div');
    this.sequenceBox.className = 'hud-effects';
    this.sequenceBox.style.top = 'auto';
    this.sequenceBox.style.bottom = '16px';
    this.sequenceBox.style.left = '16px';
    this.sequenceBox.style.flexDirection = 'row';

    this.warningBox = document.createElement('div');
    this.warningBox.className = 'hud-flash';
    this.warningBox.style.top = '112px';
    this.warningBox.style.color = THEME.colors.danger;
    this.warningBox.style.display = 'none';

    const muteBtn = document.createElement('button');
    muteBtn.className = 'mute-btn';
    muteBtn.title = 'Son ON/OFF';
    muteBtn.textContent = '🔊';
    muteBtn.onclick = () => {
      muteBtn.textContent = muteBtn.textContent === '🔊' ? '🔇' : '🔊';
      this.onMuteToggle?.();
    };

    const pauseBtn = document.createElement('button');
    pauseBtn.className = 'mute-btn';
    pauseBtn.title = 'Pause & Guide (ESC)';
    pauseBtn.textContent = '⏸';
    pauseBtn.onclick = () => this.onPauseClick?.();

    const cameraBtn = document.createElement('button');
    cameraBtn.className = 'mute-btn';
    cameraBtn.title = 'Changer de caméra (V)';
    cameraBtn.textContent = '🎥';
    cameraBtn.onclick = () => this.onCameraToggle?.();

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'minimap';
    this.minimapCanvas.width = 140;
    this.minimapCanvas.height = 140;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.complianceBadge = document.createElement('div');
    this.complianceBadge.className = 'hud-stat';
    if (spectatorOpts) {
      this.complianceBadge.style.borderColor = THEME.colors.accentPrimary;
      this.complianceBadge.innerHTML = `<div class="label">SPECTATEUR</div><div class="value" style="font-size:13px;color:${THEME.colors.accentPrimary}">👁️ ${spectatorOpts.code}</div>`;
    } else {
      this.complianceBadge.style.borderColor = compliant ? THEME.colors.success : THEME.colors.wallDestructible;
      this.complianceBadge.innerHTML = `<div class="label">RÈGLES</div><div class="value" style="font-size:13px;color:${compliant ? THEME.colors.success : THEME.colors.wallDestructible}">${compliant ? '✓ DÉFI' : '⚠ CUSTOM'}</div>`;
    }

    this.phaseBadge = document.createElement('div');
    this.phaseBadge.className = 'hud-stat';
    this.phaseBadge.innerHTML = `<div class="label">PHASE</div><div class="value">CYAN</div>`;

    if (spectatorOpts) {
      for (const emoji of CHEER_EMOJIS) {
        const cheerBtn = document.createElement('button');
        cheerBtn.className = 'mute-btn';
        cheerBtn.title = `Encourager (${emoji})`;
        cheerBtn.textContent = emoji;
        cheerBtn.onclick = () => spectatorOpts.onCheer(emoji);
        right.appendChild(cheerBtn);
      }
      const exitBtn = document.createElement('button');
      exitBtn.className = 'mute-btn';
      exitBtn.title = 'Quitter vue spectateur';
      exitBtn.textContent = '✖';
      exitBtn.onclick = spectatorOpts.onExit;
      right.append(this.complianceBadge, this.phaseBadge, cameraBtn, exitBtn);
    } else {
      this.shareBtn = document.createElement('button');
      this.shareBtn.className = 'mute-btn';
      this.shareBtn.title = 'Copier lien Vue Visiteur';
      this.shareBtn.textContent = '👁️';
      this.shareBtn.style.display = 'none';
      this.shareBtn.onclick = () => this.onShareClick?.();
      right.append(this.complianceBadge, this.phaseBadge, this.shareBtn, cameraBtn, muteBtn, pauseBtn);
    }
    top.append(left, right);

    this.seedBadge = document.createElement('div');
    this.seedBadge.className = 'hud-bottom';
    const context = levelLabel ? levelLabel : `SEED ${seed}`;
    this.seedBadge.textContent = spectatorOpts
      ? `Mode Spectateur (lecture seule) · Salle ${spectatorOpts.code} · [V] Caméra`
      : `Objectif: Rejoins EXIT · Casse les murs orange · [V] Caméra · [ESC] Pause · ${context}`;

    this.flashBox = document.createElement('div');
    this.flashBox.className = 'hud-flash';
    this.flashBox.style.display = 'none';

    this.root.append(
      top,
      ...(this.squadStrip ? [this.squadStrip] : []),
      this.effectsBox, this.sequenceBox, this.warningBox, this.flashBox,
      this.minimapCanvas, this.seedBadge,
    );
    container.appendChild(this.root);
  }

  setShareInfo(code: string | null, viewerCount = 0) {
    if (!this.shareBtn) return;
    if (!code) {
      this.shareBtn.style.display = 'none';
      return;
    }
    this.shareBtn.style.display = 'inline-block';
    this.shareBtn.textContent = viewerCount > 0 ? `👁️ ${viewerCount}` : `👁️ ${code}`;
    this.shareBtn.title = `Partager Vue Visiteur (?watch=${code}) — ${viewerCount} spectateur(s)`;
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
    const eraLabels: Record<string, string> = {
      cyan: '2006',
      rose: '2026',
      yellow: '2046',
    };
    order.forEach((c, i) => {
      const chip = document.createElement('div');
      chip.className = 'hud-effect-chip';
      chip.style.borderColor = colorMap[c];
      chip.style.opacity = i < progress ? '1' : '0.35';
      chip.textContent = `${i + 1}. ${eraLabels[c] ?? c.toUpperCase()}`;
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
    if (this.statScore2 && state.squad && state.squad.length >= 2) {
      const total = state.squad.reduce((s, m) => s + m.score, 0);
      this.setValue(this.statScore2, `${state.squad.length}P · ${Math.round(total)}`);
    } else if (this.statScore2 && state.score2 !== undefined) {
      this.setValue(this.statScore2, Math.round(state.score2).toString());
    }

    if (this.squadStrip && state.squad) {
      for (const m of state.squad) {
        let chip = this.squadChips.get(m.id);
        if (!chip) {
          chip = document.createElement('div');
          chip.className = 'hud-squad-chip';
          chip.style.borderColor = m.color;
          this.squadStrip.appendChild(chip);
          this.squadChips.set(m.id, chip);
        }
        const label = `${m.id.toUpperCase()}${m.isHuman ? '' : '·IA'} ${Math.round(m.score)}`;
        if (chip.textContent !== label) chip.textContent = label;
      }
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

    if (state.effects.invertedControls > 0) {
      this.warningBox.style.display = 'block';
      this.warningBox.textContent = '⇄ COMMANDES INVERSÉES !';
    } else if (state.timeRemaining > 0 && state.timeRemaining <= 10) {
      this.warningBox.style.display = 'block';
      this.warningBox.textContent = `⚡ FIN DE CHRONO : ${Math.ceil(state.timeRemaining)}s !`;
    } else {
      this.warningBox.style.display = 'none';
    }

    const phaseColor = state.phase === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta;
    this.phaseBadge.style.borderColor = phaseColor;
    this.setValue(this.phaseBadge, state.phase.toUpperCase());
  }

  renderMinimap(maze: MazeResult, players: Player[], bots: Bot[], radarActive: boolean, currentPhase: 'cyan' | 'magenta' = 'cyan') {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const sx = w / maze.width;
    const sy = h / maze.height;

    ctx.fillStyle = 'rgba(0,240,255,0.06)';
    ctx.fillRect(0, 0, w, h);

    // Draw maze walls so players can actually navigate using the minimap.
    for (const wall of maze.walls) {
      if (wall.destroyed) continue;
      if (wall.phaseTag && wall.phaseTag !== currentPhase) continue;
      ctx.fillStyle =
        wall.kind === 'destructible'
          ? 'rgba(255,138,0,0.7)'
          : wall.kind === 'gate'
            ? 'rgba(255,255,255,0.85)'
            : 'rgba(77,91,255,0.55)';
      ctx.fillRect(wall.x * sx, wall.y * sy, Math.max(1.2, wall.w * sx), Math.max(1.2, wall.h * sy));
    }

    // Exit
    ctx.fillStyle = THEME.colors.exit;
    ctx.beginPath();
    ctx.arc(maze.exit.x * sx, maze.exit.y * sy, 4.5, 0, Math.PI * 2);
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
