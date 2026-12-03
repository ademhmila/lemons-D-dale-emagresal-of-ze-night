import { GAME, THEME } from '../config';
import type { GameMode, MatchSettings, ScoreSubmission, Vec2 } from '../types';
import { AudioEngine } from './AudioEngine';
import { Bot } from './Bot';
import { Camera } from './Camera';
import { HUD, type HudState } from './HUD';
import { InputManager } from './Input';
import { Laser } from './Laser';
import { generateMaze, rollDoorEffect, wallRect, type Door, type MazeResult } from './Maze';
import { ParticleSystem } from './Particles';
import { Player, type KeyScheme } from './Player';
import { circleRectPush, dist, normalize } from './utils';
import { Overlay } from '../ui/Overlay';

type GameState = 'menu' | 'playing' | 'gameover';

interface PlayerStats {
  score: number;
  doorsEntered: number;
  shots: number;
  wallsDestroyed: number;
}

function freshStats(): PlayerStats {
  return { score: 0, doorsEntered: 0, shots: 0, wallsDestroyed: 0 };
}

const SEQUENCE_ORDER = ['cyan', 'rose', 'yellow'] as const;

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private overlay: Overlay;
  private input: InputManager;
  private audio = new AudioEngine();
  private camera = new Camera();
  private particles = new ParticleSystem();
  private hud: HUD | null = null;

  private state: GameState = 'menu';
  private maze!: MazeResult;
  private players: Player[] = [];
  private bots: Bot[] = [];
  private lasers: Laser[] = [];
  private stats = new Map<string, PlayerStats>();
  private sequenceProgress = new Map<string, number>();
  private sequenceResetAt = new Map<string, number>();

  private settings: MatchSettings = { mode: 'classic', twoPlayer: false, nickname: 'PLAYER1' };
  private timeRemaining = GAME.defaultTimer;
  private chaosTimer = 0;
  private survivalElapsed = 0;
  private nextSurvivalWave = 20;
  private lastFrame = 0;
  private rafId = 0;

  constructor(canvasRoot: HTMLElement, overlayRoot: HTMLElement) {
    this.canvas = canvasRoot as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.overlay = new Overlay(overlayRoot);
    this.input = new InputManager(this.canvas);

    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();

    this.showMenu();
    this.loop(performance.now());
  }

  private handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
    if (this.maze) this.camera.fit(this.canvas.width, this.canvas.height, this.maze.width, this.maze.height);
  }

  // ---------------------------------------------------------------- Menu --
  private showMenu() {
    this.state = 'menu';
    this.hud?.destroy();
    this.hud = null;
    this.overlay.showMainMenu(
      (settings) => this.startMatch(settings),
      () => this.overlay.showLeaderboard(() => this.showMenu()),
    );
  }

  // --------------------------------------------------------------- Match --
  private startMatch(settings: MatchSettings) {
    this.settings = settings;
    this.maze = generateMaze();
    this.handleResize();
    this.camera.fit(this.canvas.width, this.canvas.height, this.maze.width, this.maze.height);

    const p1 = new Player('p1', this.maze.spawn, THEME.colors.player1, settings.twoPlayer ? 'zqsd' : 'wasd-or-arrows', true);
    this.players = [p1];
    this.stats.set('p1', freshStats());
    this.sequenceProgress.set('p1', 0);

    if (settings.twoPlayer) {
      const p2 = new Player('p2', this.maze.spawn2, THEME.colors.player2, 'arrows', false);
      this.players.push(p2);
      this.stats.set('p2', freshStats());
      this.sequenceProgress.set('p2', 0);
    }

    this.bots = this.maze.botSpawns.map((pos) => new Bot(pos));
    this.lasers = [];
    this.particles.clear();

    this.timeRemaining = settings.mode === 'survival' ? 120 : GAME.defaultTimer;
    this.chaosTimer = GAME.chaosEffectInterval;
    this.survivalElapsed = 0;
    this.nextSurvivalWave = 20;

    this.overlay.hide();
    this.hud = new HUD(document.getElementById('overlay-root')!, settings.twoPlayer);
    this.hud.onMuteToggle = () => this.audio.setMuted(!this.audio.muted);
    this.hud.setSequenceDisplay([...SEQUENCE_ORDER], 0);

    this.state = 'playing';
  }

  private endMatch(won: boolean) {
    this.state = 'gameover';
    const p1Stats = this.stats.get('p1')!;

    const bonus = won ? Math.max(0, Math.round(this.timeRemaining * GAME.timeBonusPerSecond)) : 0;
    p1Stats.score += bonus;

    const submission: ScoreSubmission = {
      nickname: this.settings.nickname,
      mode: this.settings.mode,
      score: p1Stats.score,
      doorsEntered: p1Stats.doorsEntered,
      shots: p1Stats.shots,
      timeRemaining: this.timeRemaining,
      wallsDestroyed: p1Stats.wallsDestroyed,
    };

    let submission2: ScoreSubmission | undefined;
    if (this.settings.twoPlayer) {
      const p2Stats = this.stats.get('p2')!;
      if (won) p2Stats.score += bonus;
      submission2 = {
        nickname: this.settings.nickname2 ?? 'PLAYER2',
        mode: this.settings.mode,
        score: p2Stats.score,
        doorsEntered: p2Stats.doorsEntered,
        shots: p2Stats.shots,
        timeRemaining: this.timeRemaining,
        wallsDestroyed: p2Stats.wallsDestroyed,
      };
    }

    this.audio[won ? 'victory' : 'timeUp']();
    this.hud?.destroy();
    this.hud = null;

    this.overlay.showGameOver(
      { won, stats: submission, stats2: submission2 },
      () => this.startMatch(this.settings),
      () => this.showMenu(),
    );
  }

  // ---------------------------------------------------------------- Loop --
  private loop = (now: number) => {
    const dt = Math.min(1 / 30, (now - this.lastFrame) / 1000 || 0);
    this.lastFrame = now;

    if (this.state === 'playing') this.update(dt);
    this.render();
    this.input.endFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private screenToWorld(p: Vec2): Vec2 {
    return {
      x: (p.x - this.camera.offset.x) / this.camera.scale,
      y: (p.y - this.camera.offset.y) / this.camera.scale,
    };
  }

  // -------------------------------------------------------------- Update --
  private update(dt: number) {
    this.camera.update(dt);

    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      // Surviving to the end of the clock is the win condition in Survival mode.
      this.endMatch(this.settings.mode === 'survival');
      return;
    }
    if (this.timeRemaining <= 10 && Math.floor(this.timeRemaining) !== Math.floor(this.timeRemaining + dt)) {
      this.audio.countdownTick();
    }

    if (this.settings.mode === 'chaos') {
      this.chaosTimer -= dt;
      if (this.chaosTimer <= 0) {
        this.chaosTimer = GAME.chaosEffectInterval;
        this.applyRandomEffect(this.players[0]);
      }
    }

    if (this.settings.mode === 'survival') {
      this.survivalElapsed += dt;
      if (this.survivalElapsed >= this.nextSurvivalWave && this.bots.filter((b) => b.alive).length < GAME.botCount + 5) {
        this.nextSurvivalWave += 20;
        const rows = this.maze.cellCenters.length;
        const cols = this.maze.cellCenters[0].length;
        const spot = this.maze.cellCenters[Math.floor(Math.random() * rows)][Math.floor(Math.random() * cols)];
        this.bots.push(new Bot(spot));
      }
    }

    for (const player of this.players) this.updatePlayer(player, dt);

    for (const laser of this.lasers) {
      const evt = laser.step(dt, this.maze.walls);
      if (evt.brokeWall) {
        this.particles.burst(laser.pos, THEME.colors.wallDestructible, 18, 200, 0.5);
        this.audio.wallBreak();
        if (laser.owner === 'p1' || laser.owner === 'p2') {
          this.stats.get(laser.owner)!.wallsDestroyed += 1;
        }
      }
      if (evt.ricocheted) {
        this.particles.sparkAt(laser.pos, laser.vel, THEME.colors.wallIndestructible);
        this.audio.wallRicochet();
      }
    }
    this.handleLaserHits();
    this.lasers = this.lasers.filter((l) => !l.dead);

    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const res = bot.update(dt, this.maze, this.players.map((p) => p.pos));
      if (res.shouldFire) {
        const dir = normalize({ x: res.shouldFire.x - bot.pos.x, y: res.shouldFire.y - bot.pos.y });
        this.lasers.push(new Laser(bot.pos, { x: dir.x * GAME.laserSpeed * 0.75, y: dir.y * GAME.laserSpeed * 0.75 }, 'bot', THEME.colors.bot));
        this.audio.laserShot();
      }
    }

    this.updateDoors(dt);
    this.particles.update(dt);
    this.checkWinCondition();
    this.updateHud();
  }

  private updatePlayer(player: Player, dt: number) {
    player.tickTimers(dt);

    let move: Vec2 = { x: 0, y: 0 };
    if (player.id === 'p1') {
      move = this.input.getMovement(player.keyScheme);
    } else {
      move = this.input.getMovement('arrows');
    }

    player.pos = player.applyMovement(move, dt);

    // Resolve against walls (circle vs AABB).
    for (const wall of this.maze.walls) {
      if (wall.destroyed) continue;
      const push = circleRectPush(player.pos.x, player.pos.y, player.radius, wallRect(wall));
      if (push) {
        player.pos.x += push.x;
        player.pos.y += push.y;
      }
    }
    player.clampToWorld(this.maze.width, this.maze.height);

    // Aim.
    if (player.usesMouseAim) {
      const worldMouse = this.screenToWorld(this.input.mouse);
      player.aimAngle = Math.atan2(worldMouse.y - player.pos.y, worldMouse.x - player.pos.x);
    } else {
      player.aimAngle = Math.atan2(player.lastMoveDir.y, player.lastMoveDir.x);
    }

    // Fire.
    const wantsFire = player.usesMouseAim ? this.input.mouseDown : this.input.isDown('Enter');
    if (wantsFire && player.fireCooldownLeft <= 0) {
      player.fireCooldownLeft = player.fireCooldown;
      this.fireLaser(player);
    }
  }

  private fireLaser(player: Player) {
    const mega = player.effects.megaBeam > 0;
    const triple = player.effects.tripleLaser > 0;
    const baseAngle = player.aimAngle;
    const angles = triple ? [baseAngle - 0.26, baseAngle, baseAngle + 0.26] : [baseAngle];

    for (const angle of angles) {
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      const speed = GAME.laserSpeed * (mega ? 1.1 : 1);
      const spawnPos = { x: player.pos.x + dir.x * (player.radius + 6), y: player.pos.y + dir.y * (player.radius + 6) };
      this.lasers.push(new Laser(spawnPos, { x: dir.x * speed, y: dir.y * speed }, player.id, player.color, mega));
    }

    this.stats.get(player.id)!.shots += 1;
    if (mega) this.audio.megaBeam();
    else this.audio.laserShot();
  }

  private handleLaserHits() {
    for (const laser of this.lasers) {
      if (laser.dead) continue;

      if (laser.owner === 'bot') {
        for (const player of this.players) {
          if (dist(laser.pos, player.pos) < laser.radius + player.radius) {
            this.onPlayerHit(player);
            laser.dead = true;
            break;
          }
        }
      } else {
        for (const bot of this.bots) {
          if (!bot.alive) continue;
          if (dist(laser.pos, bot.pos) < laser.radius + bot.radius) {
            bot.hitFlashTime = 0.15;
            this.particles.burst(bot.pos, THEME.colors.bot, 12, 180, 0.4);
            this.audio.hit();
            this.camera.shake(3, 0.12);
            const stats = this.stats.get(laser.owner as 'p1' | 'p2');
            if (stats) stats.score += this.pointsFor(laser.owner as 'p1' | 'p2', 40);
            if (!laser.mega) laser.dead = true;
            break;
          }
        }
      }
    }
  }

  private onPlayerHit(player: Player) {
    if (player.effects.shield > 0) {
      this.particles.ring(player.pos, THEME.colors.accentPrimary, 14, 160);
      return;
    }
    const stats = this.stats.get(player.id)!;
    stats.score = Math.max(0, stats.score - 60);
    this.timeRemaining = Math.max(0, this.timeRemaining - 2);
    player.hitFlashTime = 0.3;
    this.camera.shake(8, 0.25);
    this.particles.burst(player.pos, THEME.colors.danger, 16, 220, 0.5);
    this.audio.hit();
  }

  private pointsFor(playerId: 'p1' | 'p2', base: number): number {
    const player = this.players.find((p) => p.id === playerId);
    const invert = player && player.effects.invertedPoints > 0 ? -1 : 1;
    const mult = player && player.effects.scoreMultiplier > 0 ? 2 : 1;
    return base * invert * mult;
  }

  private updateDoors(dt: number) {
    for (const door of this.maze.doors) {
      door.pulsePhase += dt * 2;
      if (door.cooldownLeft > 0) door.cooldownLeft -= dt;

      for (const player of this.players) {
        if (player.doorCooldownLeft > 0) continue;
        if (dist(player.pos, door.pos) > door.radius) continue;

        player.doorCooldownLeft = GAME.doorCooldown;
        const stats = this.stats.get(player.id)!;
        stats.doorsEntered += 1;
        this.audio.doorOpen();

        if (door.sequenceColor) {
          this.handleSequenceDoor(player, door);
          stats.score += this.pointsFor(player.id, 60);
        } else {
          stats.score += this.pointsFor(player.id, 50);
          this.applyRandomEffect(player);
        }
        this.particles.ring(door.pos, this.doorColor(door), 16, 200);
      }
    }
  }

  private doorColor(door: Door): string {
    if (!door.sequenceColor) return THEME.colors.textDim;
    if (door.sequenceColor === 'cyan') return THEME.colors.accentPrimary;
    if (door.sequenceColor === 'rose') return THEME.colors.accentSecondary;
    return THEME.colors.accentTertiary;
  }

  private handleSequenceDoor(player: Player, door: Door) {
    const idx = door.sequenceIndex!;
    const current = this.sequenceProgress.get(player.id) ?? 0;

    if (idx === current) {
      const next = current + 1;
      if (next >= SEQUENCE_ORDER.length) {
        this.sequenceProgress.set(player.id, 0);
        this.triggerSequenceCombo(player);
      } else {
        this.sequenceProgress.set(player.id, next);
      }
    } else if (idx === 0) {
      this.sequenceProgress.set(player.id, 1);
    } else {
      this.sequenceProgress.set(player.id, 0);
    }

    if (player.id === 'p1') {
      this.hud?.setSequenceDisplay([...SEQUENCE_ORDER], this.sequenceProgress.get('p1') ?? 0);
    }
  }

  private triggerSequenceCombo(player: Player) {
    this.audio.sequenceFanfare();
    this.particles.ring(player.pos, THEME.colors.accentTertiary, 28, 260);
    this.camera.shake(4, 0.2);
    if (Math.random() < 0.5) {
      player.effects.megaBeam = 12;
      player.effects.tripleLaser = 12;
    } else {
      player.effects.scoreMultiplier = 15;
    }
  }

  private applyRandomEffect(player: Player) {
    const effect = rollDoorEffect();
    const stats = this.stats.get(player.id)!;

    switch (effect.type) {
      case 'score_plus':
        stats.score += this.pointsFor(player.id, 250);
        this.audio.doorGood();
        break;
      case 'score_minus':
        stats.score = Math.max(0, stats.score - 150);
        this.audio.doorBad();
        break;
      case 'invert_points':
        player.effects.invertedPoints = effect.duration;
        this.audio.doorBad();
        break;
      case 'invert_controls':
        player.effects.invertedControls = effect.duration;
        this.audio.invertAlert();
        break;
      case 'triple_laser':
        player.effects.tripleLaser = effect.duration;
        this.audio.pickup();
        break;
      case 'mega_beam':
        player.effects.megaBeam = effect.duration;
        this.audio.pickup();
        break;
      case 'rapid_fire':
        player.effects.rapidFire = effect.duration;
        this.audio.pickup();
        break;
      case 'teleport':
        this.teleportPlayer(player);
        break;
      case 'shield':
        player.effects.shield = effect.duration;
        this.audio.pickup();
        break;
      case 'speed_boost':
        player.effects.speedBoost = effect.duration;
        this.audio.pickup();
        break;
      case 'minimap_radar':
        player.effects.minimapRadar = effect.duration;
        this.audio.pickup();
        break;
    }
  }

  private teleportPlayer(player: Player) {
    const rows = this.maze.cellCenters.length;
    const cols = this.maze.cellCenters[0].length;
    const target = this.maze.cellCenters[Math.floor(Math.random() * rows)][Math.floor(Math.random() * cols)];
    this.particles.ring(player.pos, THEME.colors.accentSecondary, 20, 240);
    player.pos = { ...target };
    this.particles.ring(player.pos, THEME.colors.accentSecondary, 20, 240);
    this.audio.teleport();
  }

  private checkWinCondition() {
    if (this.settings.mode === 'survival') return; // survival ends on timer only
    const p1 = this.players[0];
    if (dist(p1.pos, this.maze.exit) < GAME.cellSize * 0.35) {
      this.endMatch(true);
    }
  }

  private updateHud() {
    if (!this.hud) return;
    const p1 = this.players[0];
    const p1Stats = this.stats.get('p1')!;
    const state: HudState = {
      score: p1Stats.score,
      doorsEntered: p1Stats.doorsEntered,
      shots: p1Stats.shots,
      wallsDestroyed: p1Stats.wallsDestroyed,
      timeRemaining: this.timeRemaining,
      effects: p1.effects,
      sequenceProgress: this.sequenceProgress.get('p1') ?? 0,
      twoPlayer: this.settings.twoPlayer,
      score2: this.settings.twoPlayer ? this.stats.get('p2')!.score : undefined,
    };
    this.hud.update(state);
    this.hud.renderMinimap(this.maze, this.players, this.bots, p1.effects.minimapRadar > 0);
  }

  // -------------------------------------------------------------- Render --
  private render() {
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    ctx.fillStyle = THEME.colors.background;
    ctx.fillRect(0, 0, w, h);

    if (this.state === 'menu') return;

    ctx.save();
    ctx.translate(this.camera.offset.x + this.camera.shakeOffset.x, this.camera.offset.y + this.camera.shakeOffset.y);
    ctx.scale(this.camera.scale, this.camera.scale);

    // Arena floor + grid.
    ctx.fillStyle = 'rgba(255,255,255,0.015)';
    ctx.fillRect(0, 0, this.maze.width, this.maze.height);
    ctx.strokeStyle = THEME.colors.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= this.maze.cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * this.maze.cellSize, 0);
      ctx.lineTo(x * this.maze.cellSize, this.maze.height);
      ctx.stroke();
    }
    for (let y = 0; y <= this.maze.rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * this.maze.cellSize);
      ctx.lineTo(this.maze.width, y * this.maze.cellSize);
      ctx.stroke();
    }

    // Exit.
    const exitPulse = 6 + Math.sin(performance.now() / 200) * 4;
    ctx.fillStyle = THEME.colors.exit;
    ctx.shadowColor = THEME.colors.exit;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(this.maze.exit.x, this.maze.exit.y, 16 + exitPulse * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#05140d';
    ctx.font = 'bold 14px Consolas';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', this.maze.exit.x, this.maze.exit.y);

    // Walls.
    for (const wall of this.maze.walls) {
      if (wall.destroyed) continue;
      const color = wall.kind === 'destructible' ? THEME.colors.wallDestructible : THEME.colors.wallIndestructible;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = wall.kind === 'destructible' ? 10 : 14;
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      if (wall.kind === 'destructible' && wall.hp < wall.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      }
    }
    ctx.shadowBlur = 0;

    // Doors.
    for (const door of this.maze.doors) {
      const color = this.doorColor(door);
      const pulse = 1 + Math.sin(door.pulsePhase) * 0.12;
      ctx.beginPath();
      ctx.arc(door.pos.x, door.pos.y, door.radius * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = color;
      ctx.font = 'bold 20px Consolas';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(door.mystery ? '?' : '', door.pos.x, door.pos.y);
    }

    this.particles.render(ctx);

    // Lasers.
    for (const laser of this.lasers) {
      ctx.strokeStyle = laser.color;
      ctx.shadowColor = laser.color;
      ctx.shadowBlur = laser.mega ? 20 : 10;
      ctx.lineWidth = laser.radius * (laser.mega ? 1.6 : 1.2);
      ctx.beginPath();
      if (laser.trail.length > 0) {
        ctx.moveTo(laser.trail[0].x, laser.trail[0].y);
        for (const t of laser.trail) ctx.lineTo(t.x, t.y);
      }
      ctx.lineTo(laser.pos.x, laser.pos.y);
      ctx.stroke();
      ctx.fillStyle = laser.color;
      ctx.beginPath();
      ctx.arc(laser.pos.x, laser.pos.y, laser.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // Bots.
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      ctx.fillStyle = bot.hitFlashTime > 0 ? '#ffffff' : bot.color;
      ctx.shadowColor = bot.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(bot.pos.x, bot.pos.y, bot.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Players.
    for (const player of this.players) {
      ctx.save();
      if (player.effects.shield > 0) {
        ctx.beginPath();
        ctx.arc(player.pos.x, player.pos.y, player.radius + 8, 0, Math.PI * 2);
        ctx.strokeStyle = THEME.colors.accentPrimary;
        ctx.lineWidth = 2;
        ctx.shadowColor = THEME.colors.accentPrimary;
        ctx.shadowBlur = 12;
        ctx.stroke();
      }

      ctx.fillStyle = player.hitFlashTime > 0 ? '#ffffff' : player.color;
      ctx.shadowColor = player.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(player.pos.x, player.pos.y, player.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Aim wedge.
      ctx.strokeStyle = player.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(player.pos.x, player.pos.y);
      ctx.lineTo(player.pos.x + Math.cos(player.aimAngle) * (player.radius + 14), player.pos.y + Math.sin(player.aimAngle) * (player.radius + 14));
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.input.destroy();
    this.hud?.destroy();
  }
}
