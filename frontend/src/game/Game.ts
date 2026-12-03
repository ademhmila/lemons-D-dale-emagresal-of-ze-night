import { BEAM_COLORS, CHARACTERS, GAME, THEME, type BeamColor, type CharacterId, type PhaseTag } from '../config';
import type { GameMode, MatchSettings, ScoreSubmission, Vec2 } from '../types';
import { AudioEngine } from './AudioEngine';
import { BeatClock } from './BeatClock';
import { Bot } from './Bot';
import { Camera } from './Camera';
import { Ghost, type EchoFrame } from './Ghost';
import { HUD, type HudState } from './HUD';
import { InputManager } from './Input';
import { Laser } from './Laser';
import { activeWalls, generateMaze, rollDoorEffect, wallRect, type Door, type MazeOptions, type MazeResult } from './Maze';
import { getLevel, type LevelDef } from './levels';
import { getSkipIntro, Intro, setSkipIntro } from './Intro';
import { ParticleSystem } from './Particles';
import { Player } from './Player';
import { loadProgress, recordLevelResult, saveProgress, type ProgressState } from './progress';
import { renderGuardianBot, renderPlayerCharacter } from './renderCharacters';
import { circleRectPush, dist, generateSeed, normalize, randRange } from './utils';
import { Overlay } from '../ui/Overlay';

type GameState = 'intro' | 'menu' | 'playing' | 'paused' | 'gameover';

interface PlayerStats {
  score: number;
  doorsEntered: number;
  shots: number;
  wallsDestroyed: number;
}

function freshStats(): PlayerStats {
  return { score: 0, doorsEntered: 0, shots: 0, wallsDestroyed: 0 };
}

interface EchoRecording {
  timeLeft: number;
  elapsed: number;
  frames: EchoFrame[];
  originPos: Vec2;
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
  private beatClock = new BeatClock();

  private state: GameState = 'menu';
  private intro: Intro | null = null;
  private maze!: MazeResult;
  private players: Player[] = [];
  private bots: Bot[] = [];
  private lasers: Laser[] = [];
  private ghosts: Ghost[] = [];
  private echoRecording = new Map<string, EchoRecording>();
  private stats = new Map<string, PlayerStats>();
  private sequenceProgress = new Map<string, number>();
  private currentPhase: 'cyan' | 'magenta' = 'cyan';
  private exitIndicatorTimeLeft = 0;

  private settings: MatchSettings = { mode: 'classic', twoPlayer: false, nickname: 'PLAYER1', seed: '', character: 'explorateur' };
  private currentLevel: LevelDef | null = null;
  private progress: ProgressState = loadProgress();
  private effectiveBpm = GAME.beatBpm;
  private timeRemaining = GAME.defaultTimer;
  private matchDuration = GAME.defaultTimer;
  private chaosTimer = 0;
  private survivalElapsed = 0;
  private nextSurvivalWave = 20;
  private lastFrame = 0;
  private rafId = 0;

  // --- Attract Mode (idle title-screen background) ---
  private attractMaze: MazeResult | null = null;
  private attractBots: Bot[] = [];
  private attractLasers: Laser[] = [];
  private attractParticles = new ParticleSystem();
  private attractCamera = new Camera();

  constructor(canvasRoot: HTMLElement, overlayRoot: HTMLElement) {
    this.canvas = canvasRoot as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.overlay = new Overlay(overlayRoot);
    this.input = new InputManager(this.canvas);

    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();

    if (getSkipIntro()) {
      this.showMenu();
    } else {
      this.state = 'intro';
      this.intro = new Intro(this.audio, () => this.showMenu());
    }
    this.loop(performance.now());
  }

  private startLevel(level: LevelDef) {
    const nickname = localStorage.getItem('neon-laser-maze:nickname') ?? 'PLAYER1';
    const savedChar = (localStorage.getItem('neon-laser-maze:character') as CharacterId | null) ?? 'explorateur';
    const character = CHARACTERS.some((c) => c.id === savedChar) ? savedChar : 'explorateur';
    this.startMatch({
      mode: level.mode,
      twoPlayer: false,
      nickname,
      seed: level.seed,
      character,
      levelId: level.id,
    });
  }

  private showLevelMap() {
    this.overlay.showLevelMap(
      this.progress,
      (level) => this.startLevel(level),
      () => this.showMenu(),
    );
  }

  private showSettings() {
    this.overlay.showSettings(
      this.progress.unlockAll,
      (unlockAll) => {
        this.progress.unlockAll = unlockAll;
        saveProgress(this.progress);
      },
      getSkipIntro(),
      (skip) => setSkipIntro(skip),
      () => this.showMenu(),
    );
  }

  private handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
    if (this.maze) this.camera.fit(this.canvas.width, this.canvas.height, this.maze.width, this.maze.height);
    if (this.attractMaze) this.attractCamera.fit(this.canvas.width, this.canvas.height, this.attractMaze.width, this.attractMaze.height);
  }

  // ---------------------------------------------------------------- Menu --
  private showMenu() {
    this.state = 'menu';
    this.intro = null;
    this.hud?.destroy();
    this.hud = null;
    this.audio.stopMusic();
    this.startAttractMode();
    this.overlay.showMainMenu(
      (settings) => this.startMatch(settings),
      () => this.overlay.showLeaderboard(() => this.showMenu()),
      () => this.showLevelMap(),
      () => this.showSettings(),
    );
  }

  private startAttractMode() {
    this.attractMaze = generateMaze(generateSeed(), 10, 8, GAME.cellSize);
    this.handleResize();
    this.attractCamera.fit(this.canvas.width, this.canvas.height, this.attractMaze.width, this.attractMaze.height);
    this.attractBots = this.attractMaze.botSpawns.slice(0, GAME.attractBotCount).map((pos) => new Bot(pos));
    this.attractLasers = [];
    this.attractParticles.clear();
  }

  // --------------------------------------------------------------- Match --
  private startMatch(settings: MatchSettings) {
    const level = settings.levelId !== undefined ? getLevel(settings.levelId) ?? null : null;
    this.currentLevel = level;

    const seed = settings.seed.trim() || generateSeed();
    this.settings = { ...settings, seed };
    const mazeOpts: Partial<MazeOptions> = level
      ? {
          destructibleChance: level.destructibleChance,
          doorKindWeights: level.doorKindWeights,
          sequenceDoors: level.sequenceDoors,
          phaseShift: level.phaseShift,
          prismSensor: level.prismSensor,
          botCount: level.botCount,
        }
      : {};
    this.maze = generateMaze(
      seed,
      level?.cols ?? GAME.mazeCols,
      level?.rows ?? GAME.mazeRows,
      GAME.cellSize,
      mazeOpts,
    );
    this.handleResize();
    this.camera.fit(this.canvas.width, this.canvas.height, this.maze.width, this.maze.height);

    const charDef = CHARACTERS.find((c) => c.id === settings.character) ?? CHARACTERS[0];
    const p1 = new Player(
      'p1',
      this.maze.spawn,
      charDef.color,
      settings.twoPlayer ? 'zqsd' : 'wasd-or-arrows',
      true,
      charDef.id,
    );
    this.players = [p1];
    this.stats.set('p1', freshStats());
    this.sequenceProgress.set('p1', 0);

    if (settings.twoPlayer) {
      const p2Char = charDef.id === 'surfeur' ? 'explorateur' : 'surfeur';
      const p2 = new Player('p2', this.maze.spawn2, THEME.colors.player2, 'arrows', false, p2Char);
      this.players.push(p2);
      this.stats.set('p2', freshStats());
      this.sequenceProgress.set('p2', 0);
    }

    this.bots = this.maze.botSpawns.map((pos) => new Bot(pos, level?.botSpeedMult ?? 1));
    this.lasers = [];
    this.ghosts = [];
    this.echoRecording.clear();
    this.particles.clear();
    this.currentPhase = 'cyan';
    this.exitIndicatorTimeLeft = 0;
    this.effectiveBpm = GAME.beatBpm * (level?.beatBpmMult ?? 1);
    this.beatClock = new BeatClock(this.effectiveBpm);

    this.matchDuration = level ? level.timer : settings.mode === 'survival' ? 120 : GAME.defaultTimer;
    this.timeRemaining = this.matchDuration;
    this.chaosTimer = GAME.chaosEffectInterval;
    this.survivalElapsed = 0;
    this.nextSurvivalWave = 20;

    this.overlay.hide();
    const levelLabel = level ? `NIVEAU ${level.id} · ${level.name.toUpperCase()}` : undefined;
    this.hud = new HUD(document.getElementById('overlay-root')!, settings.twoPlayer, seed, levelLabel);
    this.hud.onMuteToggle = () => {
      const muted = !this.audio.muted;
      this.audio.setMuted(muted);
    };
    this.hud.onPauseClick = () => this.togglePause();
    this.hud.setSequenceDisplay([...SEQUENCE_ORDER], 0);
    this.audio.startMusic(this.effectiveBpm);

    this.state = 'playing';
  }

  private togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.audio.stopMusic();
      this.overlay.showPause(
        () => this.togglePause(),
        () => this.startMatch(this.settings),
        () => this.showMenu(),
      );
    } else if (this.state === 'paused') {
      this.overlay.hide();
      this.audio.startMusic(this.effectiveBpm);
      this.state = 'playing';
    }
  }

  private endMatch(won: boolean) {
    this.state = 'gameover';
    this.audio.stopMusic();
    const p1Stats = this.stats.get('p1')!;
    const elapsedSeconds = Math.max(0, this.matchDuration - this.timeRemaining);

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
      seed: this.settings.seed,
      elapsedSeconds,
      level: this.currentLevel?.id,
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
        seed: this.settings.seed,
        elapsedSeconds,
        level: this.currentLevel?.id,
      };
    }

    this.audio[won ? 'victory' : 'timeUp']();
    this.hud?.destroy();
    this.hud = null;

    if (this.currentLevel) {
      const level = this.currentLevel;
      const { stars, justUnlocked } = recordLevelResult(this.progress, level, {
        won,
        score: p1Stats.score,
        timeRemaining: this.timeRemaining,
      });
      this.overlay.showLevelResult(
        { won, stats: submission, level, stars, justUnlocked },
        () => this.startMatch(this.settings),
        () => this.showLevelMap(),
        () => this.showMenu(),
      );
    } else {
      this.overlay.showGameOver(
        { won, stats: submission, stats2: submission2 },
        () => this.startMatch(this.settings),
        () => this.showMenu(),
      );
    }
  }

  // ---------------------------------------------------------------- Loop --
  private loop = (now: number) => {
    const dt = Math.min(1 / 30, (now - this.lastFrame) / 1000 || 0);
    this.lastFrame = now;

    if ((this.state === 'playing' || this.state === 'paused') && (this.input.wasJustPressed('Escape') || this.input.wasJustPressed('KeyP'))) {
      this.togglePause();
    }

    if (this.state === 'intro') {
      if (this.input.wasJustPressed('Space') || this.input.wasJustPressed('Enter') || this.input.mouseJustReleased) {
        this.intro?.skip();
      }
      this.intro?.update(dt);
    }

    if (this.state === 'playing') this.update(dt);
    else if (this.state === 'menu') this.updateAttract(dt);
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
    if (this.exitIndicatorTimeLeft > 0) this.exitIndicatorTimeLeft -= dt;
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

    const walls = activeWalls(this.maze.walls, this.currentPhase);

    for (const player of this.players) this.updatePlayer(player, dt, walls);
    this.updateEchoRecordings(dt);
    this.updateGhosts(dt);

    for (const laser of this.lasers) {
      const evt = laser.step(dt, walls);
      if (evt.brokeWall) {
        this.particles.burst(laser.pos, THEME.colors.wallDestructible, 18, 200, 0.5);
        this.particles.popText(laser.pos, 'RACCOURCI!', THEME.colors.wallDestructible);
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
    this.handlePrismHits();
    this.handleSensorHits();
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
    this.updatePhaseCrystals();
    this.particles.update(dt);
    this.checkWinCondition();
    this.updateHud();
  }

  private updatePlayer(player: Player, dt: number, walls = this.maze.walls) {
    player.tickTimers(dt);

    let move: Vec2 = { x: 0, y: 0 };
    if (player.id === 'p1') {
      move = this.input.getMovement(player.keyScheme);
    } else {
      move = this.input.getMovement('arrows');
    }

    player.pos = player.applyMovement(move, dt);

    // Resolve against walls (circle vs AABB) — phase-passable walls excluded.
    for (const wall of walls) {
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

    // Fire / Charge Shot (Mouse click, plus Space in 1-player mode).
    const allowSpace = player.usesMouseAim && !this.settings.twoPlayer;
    const fireKeyDown = player.usesMouseAim
      ? this.input.mouseDown || (allowSpace && this.input.isDown('Space'))
      : this.input.isDown('Enter');
    const fireKeyReleased = player.usesMouseAim
      ? this.input.mouseJustReleased || (allowSpace && this.input.wasJustReleased('Space'))
      : this.input.wasJustReleased('Enter');
    const chargingAvailable = player.effects.chargeShot > 0;

    if (chargingAvailable) {
      if (fireKeyDown) {
        player.chargeLevel = Math.min(1, player.chargeLevel + dt / GAME.chargeShotMaxTime);
      } else if (fireKeyReleased && player.chargeLevel > 0) {
        this.fireLaser(player, player.chargeLevel);
        player.chargeLevel = 0;
      }
    } else if (fireKeyDown && player.fireCooldownLeft <= 0) {
      player.fireCooldownLeft = player.fireCooldown;
      this.fireLaser(player, 0);
    }

    // Time-Echo recording capture (if a recording window is active for this player).
    const recording = this.echoRecording.get(player.id);
    if (recording) {
      recording.frames.push({ t: recording.elapsed, move, aim: player.aimAngle, fire: fireKeyDown });
    }
  }

  private fireLaser(player: Player, chargeLevel: number) {
    const mega = player.effects.megaBeam > 0;
    const triple = player.effects.tripleLaser > 0;
    const baseAngle = player.aimAngle;
    const angles = triple ? [baseAngle - 0.26, baseAngle, baseAngle + 0.26] : [baseAngle];

    const perfect = this.beatClock.isPerfectWindow(performance.now() / 1000);
    const charging = chargeLevel > 0;
    const pierce = mega ? Infinity : charging ? Math.round(1 + chargeLevel * 3) : 0;
    const big = mega || (charging && chargeLevel > 0.6);

    for (const angle of angles) {
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      const speed = GAME.laserSpeed * (mega || charging ? 1.1 : 1);
      const spawnPos = { x: player.pos.x + dir.x * (player.radius + 6), y: player.pos.y + dir.y * (player.radius + 6) };
      this.lasers.push(new Laser(spawnPos, { x: dir.x * speed, y: dir.y * speed }, player.id, player.color, { pierce, big, perfect }));
    }

    this.stats.get(player.id)!.shots += 1;

    if (perfect) {
      this.stats.get(player.id)!.score += this.pointsFor(player.id, 25);
      this.audio.perfectBeat();
      this.particles.ring(player.pos, THEME.colors.accentTertiary, 10, 150);
      if (player === this.players[0]) this.hud?.flashMessage('PERFECT BEAT!', THEME.colors.accentTertiary, 500);
    } else if (mega) {
      this.audio.megaBeam();
    } else if (charging) {
      this.audio.megaBeam();
    } else {
      this.audio.laserShot();
    }
  }

  private updateEchoRecordings(dt: number) {
    for (const [playerId, rec] of this.echoRecording) {
      rec.elapsed += dt;
      rec.timeLeft -= dt;
      if (rec.timeLeft <= 0) {
        const ghost = new Ghost(rec.originPos, playerId as 'p1' | 'p2', rec.frames, GAME.timeEchoPlaybackSeconds);
        this.ghosts.push(ghost);
        this.echoRecording.delete(playerId);
        this.particles.ring(rec.originPos, THEME.colors.ghost, 24, 220);
        this.audio.echoSpawn();
      }
    }
  }

  private updateGhosts(dt: number) {
    for (const ghost of this.ghosts) {
      const fireReq = ghost.update(dt, this.maze.width, this.maze.height);
      if (fireReq) {
        const dir = { x: Math.cos(fireReq.aim), y: Math.sin(fireReq.aim) };
        const spawnPos = { x: ghost.pos.x + dir.x * (ghost.radius + 6), y: ghost.pos.y + dir.y * (ghost.radius + 6) };
        this.lasers.push(new Laser(spawnPos, { x: dir.x * GAME.laserSpeed, y: dir.y * GAME.laserSpeed }, ghost.ownerId, ghost.color));
      }
    }
    this.ghosts = this.ghosts.filter((g) => !g.dead);
  }

  private handlePrismHits() {
    if (this.maze.prisms.length === 0) return;
    for (const laser of this.lasers) {
      if (laser.dead || laser.beamColor) continue; // only primary beams split
      for (const prism of this.maze.prisms) {
        if (dist(laser.pos, prism.pos) > laser.radius + prism.radius) continue;
        laser.dead = true;
        const baseAngle = Math.atan2(laser.vel.y, laser.vel.x);
        const speed = Math.hypot(laser.vel.x, laser.vel.y) || GAME.laserSpeed;
        const colors: BeamColor[] = ['cyan', 'magenta', 'yellow'];
        colors.forEach((color, i) => {
          const angle = baseAngle + (i - 1) * GAME.beamSpreadAngle;
          const dir = { x: Math.cos(angle), y: Math.sin(angle) };
          this.lasers.push(
            new Laser(prism.pos, { x: dir.x * speed, y: dir.y * speed }, laser.owner, BEAM_COLORS[color], { beamColor: color }),
          );
        });
        this.particles.ring(prism.pos, THEME.colors.textPrimary, 20, 220);
        this.audio.sensorLit();
        break;
      }
    }
  }

  private handleSensorHits() {
    if (this.maze.sensors.length === 0) return;
    let litSomething = false;
    for (const laser of this.lasers) {
      if (laser.dead || !laser.beamColor) continue;
      for (const sensor of this.maze.sensors) {
        if (sensor.lit || sensor.color !== laser.beamColor) continue;
        if (dist(laser.pos, sensor.pos) > laser.radius + sensor.radius) continue;
        sensor.lit = true;
        laser.dead = true;
        litSomething = true;
        this.particles.burst(sensor.pos, BEAM_COLORS[sensor.color], 16, 180, 0.4);
        this.audio.sensorLit();
        break;
      }
    }
    if (litSomething) this.checkGates();
  }

  private checkGates() {
    const groups = new Set(this.maze.sensors.map((s) => s.gateGroup));
    for (const group of groups) {
      const groupSensors = this.maze.sensors.filter((s) => s.gateGroup === group);
      if (groupSensors.length === 0 || !groupSensors.every((s) => s.lit)) continue;
      for (const wall of this.maze.walls) {
        if (wall.gateGroup === group && !wall.destroyed) {
          wall.destroyed = true;
          this.particles.burst({ x: wall.x + wall.w / 2, y: wall.y + wall.h / 2 }, THEME.colors.gate, 26, 240, 0.6);
          this.audio.gateOpen();
          this.hud?.flashMessage('GATE OPEN!', THEME.colors.gate, 1400);
        }
      }
    }
  }

  private updatePhaseCrystals() {
    for (const player of this.players) {
      for (const crystal of this.maze.phaseCrystals) {
        if (dist(player.pos, crystal.pos) > crystal.radius + player.radius) continue;
        if (this.currentPhase === crystal.phase) continue;
        this.currentPhase = crystal.phase;
        this.particles.ring(crystal.pos, crystal.phase === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta, 30, 260);
        this.camera.shake(3, 0.2);
        this.audio.phaseShift();
        this.hud?.flashMessage(`PHASE: ${crystal.phase.toUpperCase()}`, crystal.phase === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta, 1200);
      }
    }
  }

  private handleLaserHits() {
    for (const laser of this.lasers) {
      if (laser.dead || laser.beamColor) continue; // color beams only interact with prisms/sensors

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
            if (stats) {
              const pts = this.pointsFor(laser.owner as 'p1' | 'p2', 40);
              stats.score += pts;
              this.particles.popText(bot.pos, `${pts >= 0 ? '+' : ''}${pts}`, THEME.colors.accentTertiary);
            }
            if (laser.pierce <= 0) laser.dead = true;
            else laser.pierce -= 1;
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
    this.particles.popText(player.pos, '-60 PTS / -2s', THEME.colors.danger);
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
        this.particles.ring(door.pos, this.doorColor(door), 16, 200);

        switch (door.kind) {
          case 'sequence':
            this.handleSequenceDoor(player, door);
            stats.score += this.pointsFor(player.id, 60);
            break;
          case 'mystery':
            stats.score += this.pointsFor(player.id, 50);
            this.applyRandomEffect(player);
            break;
          case 'pact':
            this.handlePactDoor(player, stats);
            break;
          case 'mimic':
            this.handleMimicDoor(player);
            break;
        }
      }
    }
  }

  private handlePactDoor(player: Player, stats: PlayerStats) {
    const scoreAmt = Math.round(randRange(GAME.pactScoreRange[0], GAME.pactScoreRange[1]));
    const timeAmt = Math.round(randRange(GAME.pactTimeRange[0], GAME.pactTimeRange[1]));
    const favorable = Math.random() < 0.5;

    if (favorable) {
      stats.score += this.pointsFor(player.id, scoreAmt);
      this.timeRemaining = Math.max(0, this.timeRemaining - timeAmt);
      this.hud?.flashMessage(`PACT: +${scoreAmt} PTS / -${timeAmt}s`, THEME.colors.pact);
    } else {
      stats.score = Math.max(0, stats.score - scoreAmt);
      this.timeRemaining += timeAmt;
      this.hud?.flashMessage(`PACT: -${scoreAmt} PTS / +${timeAmt}s`, THEME.colors.pact);
    }
    this.audio.pact();
  }

  private handleMimicDoor(player: Player) {
    if (Math.random() < 0.5) {
      const rows = this.maze.cellCenters.length;
      const cols = this.maze.cellCenters[0].length;
      const spot = this.maze.cellCenters[Math.floor(Math.random() * rows)][Math.floor(Math.random() * cols)];
      this.bots.push(new Bot(spot));
      this.audio.decoyBot();
      this.hud?.flashMessage('DECOY BOT SPAWNED!', THEME.colors.mimic);
    } else {
      const rows = this.maze.cellCenters.length;
      const cols = this.maze.cellCenters[0].length;
      const newExit = this.maze.cellCenters[Math.floor(Math.random() * rows)][Math.floor(Math.random() * cols)];
      this.maze.exit = { ...newExit };
      this.exitIndicatorTimeLeft = 5;
      this.audio.teleport();
      this.hud?.flashMessage('EXIT RELOCATED!', THEME.colors.mimic);
    }
    void player;
  }

  private doorColor(door: Door): string {
    if (door.kind === 'pact') return THEME.colors.pact;
    if (door.kind === 'mimic') return THEME.colors.mimic;
    if (!door.sequenceColor) return THEME.colors.textDim;
    if (door.sequenceColor === 'cyan') return THEME.colors.accentPrimary;
    if (door.sequenceColor === 'rose') return THEME.colors.accentSecondary;
    return THEME.colors.accentTertiary;
  }

  private doorGlyph(door: Door): string {
    switch (door.kind) {
      case 'mystery': return '?';
      case 'pact': return '$';
      case 'mimic': return '!';
      case 'sequence':
        if (door.sequenceColor === 'cyan') return '06';
        if (door.sequenceColor === 'rose') return '26';
        return '46';
      default: return '';
    }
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
      this.hud?.flashMessage('MEGA LASER!', THEME.colors.accentTertiary);
    } else {
      player.effects.scoreMultiplier = 15;
      this.hud?.flashMessage('2x SCORE!', THEME.colors.accentTertiary);
    }
  }

  private applyRandomEffect(player: Player) {
    const effect = rollDoorEffect(this.currentLevel?.effectWeightOverrides);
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
      case 'charge_shot':
        player.effects.chargeShot = effect.duration;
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
      case 'time_echo':
        this.echoRecording.set(player.id, { timeLeft: GAME.timeEchoRecordSeconds, elapsed: 0, frames: [], originPos: { ...player.pos } });
        this.audio.echoSpawn();
        this.hud?.flashMessage(effect.label, THEME.colors.ghost, GAME.timeEchoRecordSeconds * 1000);
        return;
    }

    if (player === this.players[0]) {
      const isBad = effect.type === 'score_minus' || effect.type === 'invert_points' || effect.type === 'invert_controls';
      this.hud?.flashMessage(effect.label, isBad ? THEME.colors.danger : THEME.colors.accentPrimary, 1100);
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
      phase: this.currentPhase,
      chargeLevel: p1.chargeLevel,
    };
    this.hud.update(state);
    this.hud.renderMinimap(this.maze, this.players, this.bots, p1.effects.minimapRadar > 0, this.currentPhase);
  }

  // ------------------------------------------------------- Attract Mode --
  private updateAttract(dt: number) {
    if (!this.attractMaze) this.startAttractMode();
    const maze = this.attractMaze!;

    for (const bot of this.attractBots) {
      if (!bot.alive) continue;
      bot.update(dt, maze, []);
      if (Math.random() < 0.012) {
        const angle = Math.random() * Math.PI * 2;
        this.attractLasers.push(
          new Laser(bot.pos, { x: Math.cos(angle) * GAME.laserSpeed * 0.6, y: Math.sin(angle) * GAME.laserSpeed * 0.6 }, 'bot', THEME.colors.bot),
        );
      }
    }

    for (const laser of this.attractLasers) {
      const evt = laser.step(dt, maze.walls);
      if (evt.brokeWall) this.attractParticles.burst(laser.pos, THEME.colors.wallDestructible, 10, 150, 0.4);
    }
    this.attractLasers = this.attractLasers.filter((l) => !l.dead);
    this.attractParticles.update(dt);
  }

  private renderAttract() {
    if (!this.attractMaze) return;
    const maze = this.attractMaze;
    const ctx = this.ctx;

    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.translate(this.attractCamera.offset.x, this.attractCamera.offset.y);
    ctx.scale(this.attractCamera.scale, this.attractCamera.scale);

    for (const wall of maze.walls) {
      if (wall.destroyed) continue;
      const color = wall.kind === 'destructible' ? THEME.colors.wallDestructible : THEME.colors.wallIndestructible;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    }
    ctx.shadowBlur = 0;

    this.attractParticles.render(ctx);

    for (const laser of this.attractLasers) {
      ctx.strokeStyle = laser.color;
      ctx.shadowColor = laser.color;
      ctx.shadowBlur = 8;
      ctx.lineWidth = laser.radius;
      ctx.beginPath();
      ctx.moveTo(laser.pos.x - laser.vel.x * 0.01, laser.pos.y - laser.vel.y * 0.01);
      ctx.lineTo(laser.pos.x, laser.pos.y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    const nowSec = performance.now() / 1000;
    for (const bot of this.attractBots) {
      if (!bot.alive) continue;
      renderGuardianBot(ctx, bot, nowSec);
    }
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  // -------------------------------------------------------------- Render --
  private render() {
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    ctx.fillStyle = THEME.colors.background;
    ctx.fillRect(0, 0, w, h);

    if (this.state === 'intro') {
      this.intro?.render(ctx, w, h);
      return;
    }

    if (this.state === 'menu') {
      this.renderAttract();
      return;
    }

    const nowSec = performance.now() / 1000;
    const beatGlow = 1 + this.beatClock.pulse(nowSec) * 0.8;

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
    const exitPulse = 6 + Math.sin(nowSec * 5) * 4;
    ctx.fillStyle = THEME.colors.exit;
    ctx.shadowColor = THEME.colors.exit;
    ctx.shadowBlur = 24 * beatGlow;
    ctx.beginPath();
    ctx.arc(this.maze.exit.x, this.maze.exit.y, 16 + exitPulse * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#05140d';
    ctx.font = 'bold 14px Consolas';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', this.maze.exit.x, this.maze.exit.y);

    // Phase crystals.
    for (const crystal of this.maze.phaseCrystals) {
      const color = crystal.phase === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta;
      ctx.save();
      ctx.translate(crystal.pos.x, crystal.pos.y);
      ctx.rotate(nowSec * 1.5);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 18 * beatGlow;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const r = crystal.radius * (i % 2 === 0 ? 1 : 0.55);
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = color;
      ctx.font = 'bold 9px Consolas';
      ctx.textAlign = 'center';
      ctx.fillText('PHASE', crystal.pos.x, crystal.pos.y + crystal.radius + 9);
    }

    // Walls (incl. Phase-Shift + Gate styling).
    for (const wall of this.maze.walls) {
      if (wall.destroyed) continue;

      if (wall.phaseTag) {
        const active = wall.phaseTag === this.currentPhase;
        const color = wall.phaseTag === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta;
        ctx.globalAlpha = active ? 1 : 0.22;
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = (active ? 16 : 4) * beatGlow;
        ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
        ctx.globalAlpha = 1;
        continue;
      }

      if (wall.kind === 'gate') {
        ctx.strokeStyle = THEME.colors.gate;
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.shadowColor = THEME.colors.gate;
        ctx.shadowBlur = 14 * beatGlow;
        ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
        ctx.setLineDash([]);
        continue;
      }

      const color = wall.kind === 'destructible' ? THEME.colors.wallDestructible : THEME.colors.wallIndestructible;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = (wall.kind === 'destructible' ? 10 : 14) * beatGlow;
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      if (wall.kind === 'destructible' && wall.hp < wall.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      }
    }
    ctx.shadowBlur = 0;

    // Prisms.
    for (const prism of this.maze.prisms) {
      ctx.save();
      ctx.translate(prism.pos.x, prism.pos.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = THEME.colors.textPrimary;
      ctx.shadowColor = THEME.colors.textPrimary;
      ctx.shadowBlur = 16 * beatGlow;
      ctx.fillRect(-prism.radius * 0.7, -prism.radius * 0.7, prism.radius * 1.4, prism.radius * 1.4);
      ctx.restore();
      ctx.fillStyle = THEME.colors.textPrimary;
      ctx.font = 'bold 9px Consolas';
      ctx.textAlign = 'center';
      ctx.fillText('PRISME', prism.pos.x, prism.pos.y + prism.radius + 9);
    }

    // Sensors.
    for (const sensor of this.maze.sensors) {
      const color = BEAM_COLORS[sensor.color];
      ctx.beginPath();
      ctx.arc(sensor.pos.x, sensor.pos.y, sensor.radius, 0, Math.PI * 2);
      if (sensor.lit) {
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 18 * beatGlow;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#060814';
        ctx.font = 'bold 12px Consolas';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', sensor.pos.x, sensor.pos.y);
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.stroke();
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
      ctx.shadowBlur = 16 * beatGlow;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = color;
      ctx.font = door.kind === 'sequence' ? 'bold 13px Consolas' : 'bold 20px Consolas';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.doorGlyph(door), door.pos.x, door.pos.y);
    }

    this.particles.render(ctx);

    // Lasers.
    for (const laser of this.lasers) {
      ctx.strokeStyle = laser.color;
      ctx.shadowColor = laser.color;
      ctx.shadowBlur = laser.big ? 20 : 10;
      ctx.lineWidth = laser.radius * (laser.big ? 1.6 : 1.2);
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

    // Bots (Museum Guardian Drones).
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      renderGuardianBot(ctx, bot, nowSec);
    }

    // Ghosts (Time-Echo clones).
    for (const ghost of this.ghosts) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = ghost.color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = ghost.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(ghost.pos.x, ghost.pos.y, ghost.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ghost.pos.x, ghost.pos.y);
      ctx.lineTo(ghost.pos.x + Math.cos(ghost.aimAngle) * (ghost.radius + 12), ghost.pos.y + Math.sin(ghost.aimAngle) * (ghost.radius + 12));
      ctx.stroke();
      ctx.restore();
    }
    ctx.shadowBlur = 0;

    // Players.
    for (const player of this.players) {
      renderPlayerCharacter(ctx, player, nowSec);
    }

    // Exit direction indicator (after a Mimic Door relocates it, or during final 25s).
    const showCompass = this.settings.mode !== 'survival' && (this.exitIndicatorTimeLeft > 0 || this.timeRemaining <= 25);
    if (showCompass && this.players[0]) {
      const p1 = this.players[0];
      const angle = Math.atan2(this.maze.exit.y - p1.pos.y, this.maze.exit.x - p1.pos.x);
      const r = p1.radius + 26;
      const arrowColor = this.exitIndicatorTimeLeft > 0 ? THEME.colors.mimic : THEME.colors.exit;
      ctx.save();
      ctx.translate(p1.pos.x + Math.cos(angle) * r, p1.pos.y + Math.sin(angle) * r);
      ctx.rotate(angle);
      ctx.fillStyle = arrowColor;
      ctx.shadowColor = arrowColor;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.audio.stopMusic();
    this.input.destroy();
    this.hud?.destroy();
  }
}

// Re-exported so Overlay/menu code can offer a fresh random seed suggestion.
export { generateSeed };
export type { GameMode, PhaseTag };
