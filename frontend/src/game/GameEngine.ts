import * as THREE from 'three';
import { BEAM_COLORS, CHARACTERS, GAME, PLAYER_COLORS, THEME, type BeamColor, type CharacterId, type PhaseTag } from '../config';
import { clampPlayerCount, enforceChallengeSettings, validateChallengeCompliance } from '../challengeRules';
import type { GameMode, MatchSettings, ScoreSubmission, Vec2 } from '../types';
import { AudioEngine } from './AudioEngine';
import { unlockRandomArtifact } from './artifactProgress';
import { BeatClock } from './BeatClock';
import { Bot } from './Bot';
import { Camera } from './Camera';
import { Ghost, type EchoFrame } from './Ghost';
import { HUD, type HudState } from './HUD';
import { SpectatorHud } from './SpectatorHud';
import { InputManager } from './Input';
import { Laser } from './Laser';
import { activeWalls, generateMaze, pickMutatedKind, rollDoorEffect, wallRect, type Door, type MazeOptions, type MazeResult } from './Maze';
import { getLevel, type LevelDef } from './levels';
import { getSkipIntro, Intro, setSkipIntro } from './Intro';
import { ParticleSystem } from './Particles';
import { Player } from './Player';
import { loadPrefs, savePrefs, type GamePrefs } from './preferences';
import { loadProgress, recordLevelResult, saveProgress, type ProgressState } from './progress';
import { circleRectPush, dist, generateSeed, normalize, randRange } from './utils';
import { Overlay } from '../ui/Overlay';
import { TouchControls } from '../ui/TouchControls';

export type GameState = 'intro' | 'menu' | 'playing' | 'paused' | 'finishing' | 'losing' | 'gameover' | 'spectating';

export interface PlayerStats {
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

/**
 * Pure game simulation — state machine, physics/collision step, match
 * lifecycle, scoring. No Canvas/ctx/rendering code lives here; the R3F
 * scene reads the public fields below each frame and draws them. Call
 * tick(dt) once per frame from whatever owns the render loop — this class
 * does not schedule its own requestAnimationFrame.
 */
export class GameEngine {
  private canvas: HTMLCanvasElement;
  overlay: Overlay;
  input: InputManager;
  audio = new AudioEngine();
  camera = new Camera();
  particles = new ParticleSystem();
  hud: HUD | null = null;
  beatClock = new BeatClock();
  /** Updated every frame by CameraRig's Three.js Raycaster against the y=0 arena plane. */
  worldMouse: Vec2 | null = null;

  // --- Touch controls (mobile) — set by TouchControls, consumed by updatePlayer() for 'p1' only.
  // All null/false by default, so desktop keyboard/mouse play is completely unaffected. ---
  touchControls: TouchControls;
  touchMoveDir: Vec2 | null = null;
  touchAimDir: Vec2 | null = null;
  touchFiring = false;
  touchFireJustReleased = false;
  private touchDashRequested = false;
  /** The live Three.js renderer (set once by App's onCreated), used to scale pixel ratio by Graphics Quality. */
  renderer: THREE.WebGLRenderer | null = null;

  state: GameState = 'menu';
  intro: Intro | null = null;
  maze!: MazeResult;
  players: Player[] = [];
  bots: Bot[] = [];
  lasers: Laser[] = [];
  ghosts: Ghost[] = [];
  private echoRecording = new Map<string, EchoRecording>();
  private stats = new Map<string, PlayerStats>();
  sequenceProgress = new Map<string, number>();
  currentPhase: 'cyan' | 'magenta' = 'cyan';
  exitIndicatorTimeLeft = 0;

  /** 'tactical' = top-down overview, 'action' = tilted 3rd-person follow — toggled with [V]. */
  cameraMode: 'tactical' | 'action' = 'tactical';
  /** Set every frame by CameraRig (the live R3F camera) so mouse-aim raycasting stays accurate in either view. */
  activeCamera: THREE.Camera | null = null;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private lastMazeOpts: Partial<MazeOptions> = {};

  // --- Live Spectator View (host side: hosting a watchable room) ---
  spectatorRoomCode: string | null = null;
  spectatorCount = 0;
  private spectatorSocket: WebSocket | null = null;
  private spectatorSnapshotAccum = 0;

  // --- Live Spectator View (client side: ?watch=CODE, this tab IS the spectator) ---
  spectatorHud: SpectatorHud | null = null;
  private watchSocket: WebSocket | null = null;
  private watchRoster: { id: string; character: CharacterId; color: string; nickname: string; isHuman: boolean }[] = [];
  private watchPlayers = new Map<string, Player>();
  private watchBotPool: Bot[] = [];
  private watchScore = 0;

  settings: MatchSettings = {
    mode: 'classic',
    playerCount: 1,
    twoPlayer: false,
    nickname: 'PLAYER1',
    seed: '',
    character: 'explorateur',
    timerSeconds: GAME.defaultTimer,
    modifiers: { noBots: false, noMalus: false, blackout: false },
    strictChallenge: true,
  };
  matchCompliant = true;
  currentLevel: LevelDef | null = null;
  progress: ProgressState = loadProgress();
  prefs: GamePrefs = loadPrefs();
  effectiveBpm = GAME.beatBpm;
  timeRemaining = GAME.defaultTimer;
  matchDuration = GAME.defaultTimer;
  private chaosTimer = 0;
  private survivalElapsed = 0;
  private nextSurvivalWave = 20;
  private finishTimer = 0;
  finishWinnerId: string | null = null;
  private finishSparkCooldown = 0;
  private hitstopTime = 0;

  // --- Defeat sequence (symmetric to the 'finishing' win state above) ---
  private defeatGlitchTimer = 0;
  private readonly defeatGlitchDuration = 1.35;

  // --- Attract Mode (idle title-screen background) ---
  attractMaze: MazeResult | null = null;
  attractBots: Bot[] = [];
  attractLasers: Laser[] = [];
  attractParticles = new ParticleSystem();
  attractCamera = new Camera();

  constructor(canvasRoot: HTMLElement, overlayRoot: HTMLElement) {
    this.canvas = canvasRoot as HTMLCanvasElement;
    this.overlay = new Overlay(overlayRoot);
    this.input = new InputManager(this.canvas);
    this.touchControls = new TouchControls(overlayRoot, this);

    // Web Audio needs a real user gesture to start — unlock on the very first
    // touch/click/key anywhere, so SFX never stay silently suspended on mobile.
    const unlockAudio = () => this.audio.warmUp();
    window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
    window.addEventListener('touchstart', unlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();
    this.applyPrefs();

    const watchCode = new URLSearchParams(location.search).get('watch');
    if (watchCode) {
      this.startSpectating(watchCode.toUpperCase());
    } else if (getSkipIntro()) {
      this.showMenu();
    } else {
      this.state = 'intro';
      this.intro = new Intro(this.audio, () => this.showMenu());
    }
  }

  private startLevel(level: LevelDef) {
    const nickname = localStorage.getItem('neon-laser-maze:nickname') ?? 'PLAYER1';
    const savedChar = (localStorage.getItem('neon-laser-maze:character') as CharacterId | null) ?? 'explorateur';
    const character = CHARACTERS.some((c) => c.id === savedChar) ? savedChar : 'explorateur';
    const savedCount = clampPlayerCount(Number(localStorage.getItem('neon-laser-maze:playerCount') ?? 1)).value;
    this.startMatch({
      mode: level.mode,
      playerCount: savedCount,
      twoPlayer: savedCount >= 2,
      nickname,
      seed: level.seed,
      character,
      timerSeconds: level.timer,
      modifiers: { noBots: false, noMalus: false, blackout: level.blackout ?? false },
      strictChallenge: true,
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

  private showArtifacts() {
    this.overlay.showArtifactsGallery(() => this.showMenu());
  }

  private applyPrefs() {
    this.camera.shakeEnabled = this.prefs.cameraShake;
    const scale = this.prefs.graphicsQuality === 'low' ? 0.45 : this.prefs.graphicsQuality === 'medium' ? 0.75 : 1;
    this.particles.qualityScale = scale;
    this.particles.glowEnabled = this.prefs.graphicsQuality !== 'low';

    if (this.renderer) {
      const deviceCap = Math.min(window.devicePixelRatio || 1, 2);
      const qualityCap = this.prefs.graphicsQuality === 'low' ? 1 : this.prefs.graphicsQuality === 'medium' ? 1.5 : 2;
      this.renderer.setPixelRatio(Math.min(deviceCap, qualityCap));
    }
  }

  /** Called once by App's onCreated with the live WebGLRenderer, so quality changes can live-adjust pixel ratio. */
  setRenderer(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.applyPrefs();
  }

  /** A Dash press from the on-screen touch button — consumed (and cleared) on the next updatePlayer() for 'p1'. */
  requestTouchDash() {
    this.touchDashRequested = true;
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
      { ...this.prefs },
      (nextPrefs) => {
        this.prefs = nextPrefs;
        savePrefs(this.prefs);
        this.applyPrefs();
      },
      () => this.showMenu(),
    );
  }

  /**
   * CSS-pixel viewport size, used for camera.fit()'s world<->screen mapping
   * (still needed for mouse-aim world coordinates) and for the 3D camera
   * rig's frustum. Deliberately NOT written to canvas.width/height here:
   * the canvas is now R3F's own WebGL surface, and it owns its backing-store
   * resolution (device-pixel-ratio scaled) — stomping it here would fight
   * R3F's resize handling. InputManager's mouse coords are already
   * CSS-pixel-space (getBoundingClientRect-based), so this is consistent.
   */
  private viewportWidth = 0;
  private viewportHeight = 0;

  private handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    this.viewportWidth = rect.width;
    this.viewportHeight = rect.height;
    if (this.maze) this.camera.fit(this.viewportWidth, this.viewportHeight, this.maze.width, this.maze.height);
    if (this.attractMaze) this.attractCamera.fit(this.viewportWidth, this.viewportHeight, this.attractMaze.width, this.attractMaze.height);
  }

  // ---------------------------------------------------------------- Menu --
  private showMenu() {
    this.closeSpectatorSockets();
    this.state = 'menu';
    this.intro = null;
    this.hud?.destroy();
    this.hud = null;
    this.spectatorHud?.destroy();
    this.spectatorHud = null;
    this.audio.stopMusic();
    this.startAttractMode();
    this.overlay.showMainMenu(
      (settings) => this.startMatch(settings),
      () => this.overlay.showLeaderboard(() => this.showMenu()),
      () => this.showLevelMap(),
      () => this.showSettings(),
      () => this.showArtifacts(),
    );
  }

  private startAttractMode() {
    this.attractMaze = generateMaze(generateSeed(), 10, 8, GAME.cellSize);
    this.handleResize();
    this.attractCamera.fit(this.viewportWidth, this.viewportHeight, this.attractMaze.width, this.attractMaze.height);
    this.attractBots = this.attractMaze.botSpawns.slice(0, GAME.attractBotCount).map((pos) => new Bot(pos));
    this.attractLasers = [];
    this.attractParticles.clear();
  }

  // --------------------------------------------------------------- Match --
  private startMatch(rawSettings: MatchSettings) {
    const level = rawSettings.levelId !== undefined ? getLevel(rawSettings.levelId) ?? null : null;
    this.currentLevel = level;

    const clampedCount = clampPlayerCount(rawSettings.playerCount ?? (rawSettings.twoPlayer ? 2 : 1)).value;
    let effective: MatchSettings = {
      ...rawSettings,
      playerCount: clampedCount,
      twoPlayer: clampedCount >= 2,
      timerSeconds: rawSettings.timerSeconds ?? (rawSettings.mode === 'survival' ? 120 : GAME.defaultTimer),
      modifiers: rawSettings.modifiers ?? { noBots: false, noMalus: false, blackout: false },
    };

    if (effective.strictChallenge) {
      effective = enforceChallengeSettings(effective);
    }

    const compliance = validateChallengeCompliance(effective);
    this.matchCompliant = compliance.compliant;

    const seed = effective.seed.trim() || generateSeed();
    this.settings = { ...effective, seed };
    const mazeOpts: Partial<MazeOptions> = level
      ? {
          destructibleChance: level.destructibleChance,
          doorKindWeights: level.doorKindWeights,
          sequenceDoors: level.sequenceDoors,
          phaseShift: level.phaseShift,
          prismSensor: level.prismSensor,
          botCount: effective.modifiers?.noBots ? 0 : level.botCount,
        }
      : effective.modifiers?.noBots
        ? { botCount: 0 }
        : {};
    this.lastMazeOpts = mazeOpts;
    this.lastMazeOpts = mazeOpts;
    this.maze = generateMaze(
      seed,
      level?.cols ?? GAME.mazeCols,
      level?.rows ?? GAME.mazeRows,
      GAME.cellSize,
      mazeOpts,
    );
    this.handleResize();
    this.camera.fit(this.viewportWidth, this.viewportHeight, this.maze.width, this.maze.height);

    const charDef = CHARACTERS.find((c) => c.id === effective.character) ?? CHARACTERS[0];
    this.players = [];
    this.stats.clear();
    this.sequenceProgress.clear();

    const playerCount = effective.playerCount;
    const flatCells = this.maze.cellCenters.flat();
    for (let i = 0; i < playerCount; i++) {
      const id = `p${i + 1}`;
      const slotNick =
        effective.nicknames?.[i]?.trim() ||
        (i === 0 ? effective.nickname : i === 1 ? effective.nickname2 : undefined) ||
        `PLAYER${i + 1}`;
      const scheme =
        i === 0
          ? (playerCount >= 2 ? 'zqsd' : 'wasd-or-arrows')
          : i === 1
            ? 'arrows'
            : 'ai-squad';
      const spawnBase = i === 0 ? this.maze.spawn : i === 1 ? this.maze.spawn2 : flatCells[i % flatCells.length] ?? this.maze.spawn;
      const offsetAngle = (i / Math.max(1, playerCount)) * Math.PI * 2;
      const pos = i < 2 ? { ...spawnBase } : {
        x: spawnBase.x + Math.cos(offsetAngle) * 8,
        y: spawnBase.y + Math.sin(offsetAngle) * 8,
      };
      const charId = i === 0 ? charDef.id : CHARACTERS[i % CHARACTERS.length].id;
      const color = i === 0 ? charDef.color : PLAYER_COLORS[i % PLAYER_COLORS.length];
      const player = new Player(id, pos, color, scheme, i === 0, charId, slotNick);
      this.players.push(player);
      this.stats.set(id, freshStats());
      this.sequenceProgress.set(id, 0);
    }

    this.bots = effective.modifiers?.noBots ? [] : this.maze.botSpawns.map((pos) => new Bot(pos, level?.botSpeedMult ?? 1));
    this.lasers = [];
    this.ghosts = [];
    this.echoRecording.clear();
    this.particles.clear();
    this.currentPhase = 'cyan';
    this.exitIndicatorTimeLeft = 0;
    this.cameraMode = 'tactical';
    this.effectiveBpm = GAME.beatBpm * (level?.beatBpmMult ?? 1);
    this.beatClock = new BeatClock(this.effectiveBpm);

    this.matchDuration = level ? level.timer : (effective.timerSeconds ?? (effective.mode === 'survival' ? 120 : GAME.defaultTimer));
    this.timeRemaining = this.matchDuration;
    this.chaosTimer = GAME.chaosEffectInterval;
    this.survivalElapsed = 0;
    this.nextSurvivalWave = 20;

    this.overlay.hide();
    const levelLabel = level ? `NIVEAU ${level.id} · ${level.name.toUpperCase()}` : undefined;
    this.hud = new HUD(document.getElementById('overlay-root')!, playerCount, seed, levelLabel, this.matchCompliant);
    this.hud.onMuteToggle = () => {
      const muted = !this.audio.muted;
      this.audio.setMuted(muted);
    };
    this.hud.onPauseClick = () => this.togglePause();
    this.hud.onCameraToggle = () => this.toggleCameraMode();
    this.hud.onShareClick = () => this.shareSpectatorLink();
    this.hud.setSequenceDisplay([...SEQUENCE_ORDER], 0);
    this.audio.startMusic(this.effectiveBpm);

    this.state = 'playing';
    this.sendSpectatorMeta();
  }

  toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'tactical' ? 'action' : 'tactical';
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.audio.stopMusic();
      this.overlay.showPause(
        () => this.togglePause(),
        () => this.startMatch(this.settings),
        () => this.showMenu(),
        () => this.shareSpectatorLink(),
      );
    } else if (this.state === 'paused') {
      this.overlay.hide();
      this.audio.startMusic(this.effectiveBpm);
      this.state = 'playing';
    }
  }

  private endMatch(won: boolean, winnerId = 'p1') {
    if (won && this.state === 'playing') {
      this.state = 'finishing';
      this.finishTimer = 1.35;
      this.finishWinnerId = winnerId;
      this.finishSparkCooldown = 0.15;
      this.audio.stopMusic();
      this.audio.victory();
      const winner = this.players.find((p) => p.id === winnerId) ?? this.players[0];
      if (winner) {
        this.camera.shake(9, 0.45);
        this.particles.shockwave(winner.pos, THEME.colors.exit, 145, 0.85, 4);
        this.particles.shockwave(winner.pos, THEME.colors.accentTertiary, 105, 0.65, 3);
        this.particles.burst(winner.pos, THEME.colors.accentTertiary, 28, 280, 1.0);
        this.particles.burst(winner.pos, THEME.colors.exit, 22, 240, 0.9);
        this.particles.popText(winner.pos, 'VICTOIRE !', THEME.colors.accentTertiary, 1.35);
      }
      return;
    }
    if (!won && this.state === 'playing') {
      this.state = 'losing';
      this.finishTimer = 1.35;
      this.finishWinnerId = null;
      this.finishSparkCooldown = 0.15;
      this.defeatGlitchTimer = this.defeatGlitchDuration;
      this.audio.stopMusic();
      this.audio.defeat();
      const focal = this.players[0];
      if (focal) {
        this.camera.shake(11, 0.5);
        this.particles.shockwave(focal.pos, THEME.colors.danger, 150, 0.85, 4);
        this.particles.shockwave(focal.pos, '#550018', 110, 0.65, 3);
        this.particles.burst(focal.pos, THEME.colors.danger, 26, 260, 1.0);
        this.particles.popText(focal.pos, 'DÉFAITE', THEME.colors.danger, 1.35);
      }
      return;
    }
    this.finalizeMatch(won);
  }

  private finalizeMatch(won: boolean) {
    this.state = 'gameover';
    this.finishWinnerId = null;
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
      playerCount: this.players.length,
      compliant: this.matchCompliant,
    };

    // CHRONOS 2046 Atari Cabinet bridge: no-ops outside the museum iframe.
    window.ChronosAtari?.submitScore(p1Stats.score);
    window.ChronosAtari?.emitEvent(won ? 'victory' : 'defeat', {
      score: p1Stats.score,
      mode: this.settings.mode,
      level: this.currentLevel?.id ?? null,
    });

    const squadResults = this.players.map((p) => {
      const s = this.stats.get(p.id)!;
      if (won && p.id !== 'p1') s.score += bonus;
      return {
        id: p.id,
        nickname: p.nickname,
        color: p.color,
        score: s.score,
        isHuman: p.isHuman,
      };
    });

    let submission2: ScoreSubmission | undefined;
    if (this.players.length >= 2) {
      const p2 = this.players[1];
      const p2Stats = this.stats.get(p2.id)!;
      submission2 = {
        nickname: p2.nickname,
        mode: this.settings.mode,
        score: p2Stats.score,
        doorsEntered: p2Stats.doorsEntered,
        shots: p2Stats.shots,
        timeRemaining: this.timeRemaining,
        wallsDestroyed: p2Stats.wallsDestroyed,
        seed: this.settings.seed,
        elapsedSeconds,
        level: this.currentLevel?.id,
        playerCount: this.players.length,
        compliant: this.matchCompliant,
      };
    }

    this.hud?.destroy();
    this.hud = null;

    const openLeaderboards = () => this.overlay.showLeaderboard(() => this.showMenu());

    if (this.currentLevel) {
      const level = this.currentLevel;
      const { stars, justUnlocked, justUnlockedPowers, tierUp } = recordLevelResult(this.progress, level, {
        won,
        score: p1Stats.score,
        timeRemaining: this.timeRemaining,
        character: this.settings.character,
      });
      const nextLevel = getLevel(level.id + 1) ?? null;
      const canNext = won && nextLevel !== null;
      const showResult = () =>
        this.overlay.showLevelResult(
          { won, stats: submission, level, stars, justUnlocked, nextLevel },
          canNext ? () => this.startLevel(nextLevel) : null,
          () => this.startMatch(this.settings),
          () => this.showLevelMap(),
          openLeaderboards,
          () => this.showMenu(),
        );
      if (won && (justUnlockedPowers.length > 0 || tierUp)) {
        this.overlay.showLevelReward(
          { powers: justUnlockedPowers, tierUp, character: this.settings.character, tier: this.progress.upgradeTier[this.settings.character] },
          showResult,
        );
      } else {
        showResult();
      }
    } else {
      this.overlay.showGameOver(
        { won, stats: submission, stats2: submission2, squad: squadResults, compliant: this.matchCompliant },
        () => this.startMatch(this.settings),
        openLeaderboards,
        () => this.showMenu(),
        () => this.showArtifacts(),
      );
    }
  }

  // ---------------------------------------------------------------- Tick --
  /**
   * Advance the simulation by one frame. The caller (an R3F useFrame driver)
   * owns the render loop and passes in dt; this method does not schedule
   * requestAnimationFrame itself.
   */
  tick(rawDt: number) {
    const dt = Math.min(1 / 30, rawDt || 0);

    if ((this.state === 'playing' || this.state === 'paused') && (this.input.wasJustPressed('Escape') || this.input.wasJustPressed('KeyP'))) {
      this.togglePause();
    }

    if ((this.state === 'playing' || this.state === 'spectating') && this.input.wasJustPressed('KeyV')) {
      this.toggleCameraMode();
    }

    if (this.state === 'intro') {
      if (this.input.wasJustPressed('Space') || this.input.wasJustPressed('Enter') || this.input.mouseJustReleased) {
        this.intro?.skip();
      }
      this.intro?.update(dt);
    }

    if (this.state === 'playing') this.update(dt);
    else if (this.state === 'finishing') this.updateFinishing(dt);
    else if (this.state === 'losing') this.updateLosing(dt);
    else if (this.state === 'spectating') {
      this.camera.update(dt);
      this.particles.update(dt);
    } else if (this.state === 'menu') this.updateAttract(dt);

    this.input.endFrame();
    this.touchFireJustReleased = false;
  }

  private updateFinishing(dt: number) {
    this.camera.update(dt);
    const slowDt = dt * 0.28;
    this.particles.update(dt * 0.85);
    const walls = activeWalls(this.maze.walls, this.currentPhase);
    for (const laser of this.lasers) laser.step(slowDt, walls);
    this.lasers = this.lasers.filter((l) => !l.dead);

    this.finishSparkCooldown -= dt;
    if (this.finishSparkCooldown <= 0) {
      this.finishSparkCooldown = 0.24;
      const winner = this.players.find((p) => p.id === this.finishWinnerId) ?? this.players[0];
      if (winner) {
        const colors = [THEME.colors.accentPrimary, THEME.colors.accentSecondary, THEME.colors.accentTertiary, THEME.colors.success];
        const col = colors[Math.floor(Math.random() * colors.length)];
        this.particles.burst(winner.pos, col, 14, 210, 0.75);
        this.particles.shockwave(winner.pos, col, 95, 0.55, 2.5);
      }
    }

    this.finishTimer -= dt;
    if (this.finishTimer <= 0) {
      this.finalizeMatch(true);
    }
  }

  private updateLosing(dt: number) {
    this.camera.update(dt);
    const slowDt = dt * 0.28;
    this.particles.update(dt * 0.85);
    const walls = activeWalls(this.maze.walls, this.currentPhase);
    for (const laser of this.lasers) laser.step(slowDt, walls);
    this.lasers = this.lasers.filter((l) => !l.dead);

    this.finishSparkCooldown -= dt;
    if (this.finishSparkCooldown <= 0) {
      this.finishSparkCooldown = 0.22;
      const focal = this.players[0];
      if (focal) {
        const colors = [THEME.colors.danger, '#8a0030', '#450018'];
        const col = colors[Math.floor(Math.random() * colors.length)];
        this.particles.burst(focal.pos, col, 10, 180, 0.6);
      }
    }

    this.defeatGlitchTimer = Math.max(0, this.defeatGlitchTimer - dt);
    this.finishTimer -= dt;
    if (this.finishTimer <= 0) {
      this.finalizeMatch(false);
    }
  }

  /** 0..1 intensity for the Glitch post-processing pulse — only nonzero during the 'losing' defeat sequence. */
  getDefeatGlitchT(): number {
    if (this.state !== 'losing') return 0;
    return this.defeatGlitchTimer / this.defeatGlitchDuration;
  }

  /**
   * Converts a CSS-pixel mouse position into game-space (x,y) by raycasting
   * the live R3F camera (set each frame by CameraRig) against the y=0
   * ground plane. Works identically whether the camera is the top-down
   * 'tactical' view or the tilted 'action' view — unlike the old 2D-affine
   * math, this needs no assumption about the camera being orthographic.
   * Falls back to the legacy affine formula if the R3F camera isn't wired
   * up yet (e.g. the very first frame).
   */
  private screenToWorld(p: Vec2): Vec2 {
    const cam = this.activeCamera;
    if (!cam || this.viewportWidth <= 0 || this.viewportHeight <= 0) {
      return {
        x: (p.x - this.camera.offset.x) / this.camera.scale,
        y: (p.y - this.camera.offset.y) / this.camera.scale,
      };
    }
    const ndc = new THREE.Vector2((p.x / this.viewportWidth) * 2 - 1, -(p.y / this.viewportHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, cam);
    const hit = new THREE.Vector3();
    const didHit = this.raycaster.ray.intersectPlane(this.groundPlane, hit);
    if (!didHit) {
      const fallback = this.players[0]?.pos ?? { x: 0, y: 0 };
      return { x: fallback.x, y: fallback.y };
    }
    // World X,Z maps back to game-space X,Y — the same convention every scene/*.tsx component uses.
    return { x: hit.x, y: hit.z };
  }

  // -------------------------------------------------------------- Update --
  private update(dt: number) {
    this.camera.update(dt);
    if (this.hitstopTime > 0) {
      this.hitstopTime = Math.max(0, this.hitstopTime - dt);
      this.particles.update(dt * 0.25);
      return;
    }

    this.timeRemaining -= dt;
    if (this.exitIndicatorTimeLeft > 0) this.exitIndicatorTimeLeft -= dt;
    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      // Surviving to the end of the clock is the win condition in Survival mode.
      this.endMatch(this.settings.mode === 'survival', this.players[0]?.id ?? 'p1');
      return;
    }
    if (this.timeRemaining <= 10 && Math.floor(this.timeRemaining) !== Math.floor(this.timeRemaining + dt)) {
      this.audio.clutchTick(Math.ceil(this.timeRemaining));
    }

    if (this.settings.mode === 'chaos') {
      this.chaosTimer -= dt;
      if (this.chaosTimer <= 0) {
        this.chaosTimer = GAME.chaosEffectInterval;
        this.applyRandomEffect(this.players[0]);
      }
    }

    if (this.settings.mode === 'survival' && !this.settings.modifiers?.noBots) {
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
        this.particles.shockwave(laser.pos, THEME.colors.wallDestructible, 75, 0.36, 2.8);
        this.particles.popText(laser.pos, 'RACCOURCI!', THEME.colors.wallDestructible);
        if (laser.big || laser.perfect) {
          this.hitstopTime = 0.038;
          this.camera.shake(4, 0.14);
        }
        this.audio.wallBreak();
        if (laser.owner !== 'bot' && this.stats.has(laser.owner)) {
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

    this.spectatorSnapshotAccum += dt;
    if (this.spectatorSnapshotAccum >= 0.065) {
      this.spectatorSnapshotAccum = 0;
      this.sendSpectatorSnapshot();
    }
  }

  private updatePlayer(player: Player, dt: number, walls = this.maze.walls) {
    player.tickTimers(dt);

    if (player.keyScheme === 'ai-squad') {
      this.updateSquadAlly(player, dt, walls);
      return;
    }

    if (player.dashCooldownLeft > 0) player.dashCooldownLeft -= dt;
    if (player.dashTimeLeft > 0) player.dashTimeLeft -= dt;

    let move: Vec2 = { x: 0, y: 0 };
    if (player.id === 'p1') {
      move = this.touchMoveDir ?? this.input.getMovement(player.keyScheme);
    } else {
      move = this.input.getMovement('arrows');
    }

    const dashUnlocked = player.id === 'p1' && this.progress.unlockedPowerIds.includes('dash');
    const dashRequested = player.id === 'p1' && this.touchDashRequested;
    if (dashRequested) this.touchDashRequested = false;
    if (
      dashUnlocked &&
      (this.input.wasJustPressed('ShiftLeft') || this.input.wasJustPressed('ShiftRight') || dashRequested) &&
      player.dashCooldownLeft <= 0 &&
      player.dashTimeLeft <= 0
    ) {
      const dir = move.x !== 0 || move.y !== 0 ? move : player.lastMoveDir;
      player.dashDir = normalize(dir);
      player.dashTimeLeft = GAME.dashDuration;
      player.dashCooldownLeft = GAME.dashCooldown;
      this.audio.dash();
      this.particles.burst(player.pos, player.color, 10, 220, 0.3);
    }

    if (player.dashTimeLeft > 0) {
      player.pos = {
        x: player.pos.x + player.dashDir.x * GAME.dashSpeed * dt,
        y: player.pos.y + player.dashDir.y * GAME.dashSpeed * dt,
      };
      player.lastMoveDir = player.dashDir;
    } else {
      player.pos = player.applyMovement(move, dt);
    }

    // Resolve against walls (circle vs AABB) — phase-passable walls excluded.
    for (const wall of walls) {
      const push = circleRectPush(player.pos.x, player.pos.y, player.radius, wallRect(wall));
      if (push) {
        player.pos.x += push.x;
        player.pos.y += push.y;
      }
    }
    player.clampToWorld(this.maze.width, this.maze.height);

    // Aim: the right touch stick (p1 only) takes priority when active, then mouse/raycast, then last move dir.
    if (player.id === 'p1' && this.touchAimDir) {
      player.aimAngle = Math.atan2(this.touchAimDir.y, this.touchAimDir.x);
    } else if (player.usesMouseAim) {
      const worldMouse = this.worldMouse ?? this.screenToWorld(this.input.mouse);
      player.aimAngle = Math.atan2(worldMouse.y - player.pos.y, worldMouse.x - player.pos.x);
    } else {
      player.aimAngle = Math.atan2(player.lastMoveDir.y, player.lastMoveDir.x);
    }

    // Fire / Charge Shot (Mouse click, touch aim-stick, plus Space in 1-player mode).
    const allowSpace = player.usesMouseAim && !this.settings.twoPlayer;
    const usesTouchFire = player.id === 'p1';
    const fireKeyDown = player.usesMouseAim
      ? this.input.mouseDown || (usesTouchFire && this.touchFiring) || (allowSpace && this.input.isDown('Space'))
      : this.input.isDown('Enter');
    const fireKeyReleased = player.usesMouseAim
      ? this.input.mouseJustReleased ||
        (usesTouchFire && this.touchFireJustReleased) ||
        (allowSpace && this.input.wasJustReleased('Space'))
      : this.input.wasJustReleased('Enter');
    const chargingAvailable = player.effects.chargeShot > 0;

    if (chargingAvailable) {
      if (fireKeyDown) {
        player.chargeLevel = Math.min(1, player.chargeLevel + dt / GAME.chargeShotMaxTime);
      } else if (fireKeyReleased && player.chargeLevel > 0) {
        this.fireLaser(player, player.chargeLevel);
        player.chargeLevel = 0;
      }
    } else if ((fireKeyDown || fireKeyReleased) && player.fireCooldownLeft <= 0) {
      // fireKeyReleased also triggers a shot (not just fireKeyDown): a click fast enough that its
      // mousedown and mouseup both land within one JS tick — before the next frame polls mouseDown —
      // would otherwise never be observed as "down" and silently drop the shot. The cooldown guard
      // below still prevents this from double-firing a normal held-and-released click.
      player.fireCooldownLeft = player.fireCooldown;
      this.fireLaser(player, 0);
    }

    // Time-Echo recording capture (if a recording window is active for this player).
    const recording = this.echoRecording.get(player.id);
    if (recording) {
      recording.frames.push({ t: recording.elapsed, move, aim: player.aimAngle, fire: fireKeyDown });
    }
  }

  /** Lightweight 60fps AI controller for squad slots P3..P10. */
  private updateSquadAlly(player: Player, dt: number, walls: ReturnType<typeof activeWalls>) {
    if (!player.aiTarget || dist(player.pos, player.aiTarget) < 10) {
      const col = Math.max(0, Math.min(this.maze.cols - 1, Math.floor(player.pos.x / this.maze.cellSize)));
      const row = Math.max(0, Math.min(this.maze.rows - 1, Math.floor(player.pos.y / this.maze.cellSize)));
      const opts = this.maze.neighbors[row]?.[col];
      if (opts && opts.length > 0) {
        player.aiTarget = opts[Math.floor(Math.random() * opts.length)];
      }
    }

    const move = player.aiTarget
      ? normalize({ x: player.aiTarget.x - player.pos.x, y: player.aiTarget.y - player.pos.y })
      : { x: 0, y: 0 };

    player.pos = player.applyMovement(move, dt * 0.85);
    for (const wall of walls) {
      const push = circleRectPush(player.pos.x, player.pos.y, player.radius, wallRect(wall));
      if (push) {
        player.pos.x += push.x;
        player.pos.y += push.y;
      }
    }
    player.clampToWorld(this.maze.width, this.maze.height);

    let nearestBot: Bot | null = null;
    let nearestBotDist = 260;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const d = dist(player.pos, bot.pos);
      if (d < nearestBotDist) {
        nearestBotDist = d;
        nearestBot = bot;
      }
    }

    if (nearestBot) {
      player.aimAngle = Math.atan2(nearestBot.pos.y - player.pos.y, nearestBot.pos.x - player.pos.x);
      if (player.fireCooldownLeft <= 0) {
        player.fireCooldownLeft = Math.max(0.55, player.fireCooldown * 3.5);
        this.fireLaser(player, 0);
      }
    } else {
      player.aimAngle = Math.atan2(player.lastMoveDir.y, player.lastMoveDir.x);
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
          const mid = { x: wall.x + wall.w / 2, y: wall.y + wall.h / 2 };
          this.particles.burst(mid, THEME.colors.gate, 26, 240, 0.6);
          this.particles.shockwave(mid, THEME.colors.gate, 115, 0.5, 3);
          this.camera.shake(5, 0.2);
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
            if (laser.big || laser.perfect) {
              this.hitstopTime = 0.042;
              this.particles.shockwave(bot.pos, laser.color, 72, 0.35, 2.5);
              this.camera.shake(5, 0.16);
            } else {
              this.camera.shake(3, 0.12);
            }
            this.audio.hit();
            const stats = this.stats.get(laser.owner);
            if (stats) {
              const pts = this.pointsFor(laser.owner, 40);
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

  private pointsFor(playerId: string, base: number): number {
    const player = this.players.find((p) => p.id === playerId);
    const invert = player && player.effects.invertedPoints > 0 ? -1 : 1;
    const mult = player && player.effects.scoreMultiplier > 0 ? 2 : 1;
    return base * invert * mult;
  }

  private updateDoors(dt: number) {
    for (const door of this.maze.doors) {
      door.pulsePhase += dt * 2;
      if (door.cooldownLeft > 0) door.cooldownLeft -= dt;
      if (door.mutationFlashT > 0) door.mutationFlashT -= dt;

      if (door.mutationTimer !== null) {
        door.mutationTimer -= dt;
        if (door.mutationTimer <= 0) {
          door.kind = pickMutatedKind(door.kind);
          door.mutationTimer = randRange(12, 15);
          door.mutationFlashT = 0.6;
          this.particles.burst(door.pos, this.doorColor(door), 14, 160, 0.4);
          this.audio.doorMutate();
        }
      }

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
            this.maybeUnlockArtifact(player);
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
    if (!this.settings.modifiers?.noMalus && Math.random() < 0.5) {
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

  doorColor(door: Door): string {
    if (door.kind === 'pact') return THEME.colors.pact;
    if (door.kind === 'mimic') return THEME.colors.mimic;
    if (!door.sequenceColor) return THEME.colors.textDim;
    if (door.sequenceColor === 'cyan') return THEME.colors.accentPrimary;
    if (door.sequenceColor === 'rose') return THEME.colors.accentSecondary;
    return THEME.colors.accentTertiary;
  }

  doorGlyph(door: Door): string {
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

  /** Mystery doors and completed Cyan→Rose→Yellow sequences each have a chance to surface a new Musée 2046 lore exhibit — purely cosmetic, never touches score/timer. */
  private maybeUnlockArtifact(player: Player) {
    if (Math.random() >= 0.35) return;
    const artifact = unlockRandomArtifact();
    if (!artifact || player !== this.players[0]) return;
    this.hud?.flashMessage(`🏛️ ${artifact.year} · ${artifact.title}`, THEME.colors.accentTertiary, 2600);
  }

  private triggerSequenceCombo(player: Player) {
    this.maybeUnlockArtifact(player);
    this.audio.sequenceFanfare();
    this.particles.ring(player.pos, THEME.colors.accentTertiary, 28, 260);
    this.particles.shockwave(player.pos, THEME.colors.accentTertiary, 120, 0.55, 3.5);
    this.particles.popText(player.pos, 'SEQUENCE COMPLETE!', THEME.colors.accentTertiary, 1.25);
    this.camera.shake(5, 0.22);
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
    let effect = rollDoorEffect(this.currentLevel?.effectWeightOverrides);
    if (
      this.settings.modifiers?.noMalus &&
      (effect.type === 'score_minus' || effect.type === 'invert_points' || effect.type === 'invert_controls')
    ) {
      effect = { type: 'score_plus', label: 'ARTEFACT +250 PTS', duration: 0 };
    }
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
    this.particles.shockwave(player.pos, THEME.colors.accentSecondary, 85, 0.4, 2.5);
    player.pos = { ...target };
    this.particles.ring(player.pos, THEME.colors.accentSecondary, 20, 240);
    this.particles.shockwave(player.pos, THEME.colors.accentSecondary, 85, 0.4, 2.5);
    this.audio.teleport();
  }

  private checkWinCondition() {
    if (this.settings.mode === 'survival') return; // survival ends on timer only
    for (const p of this.players) {
      if (!p.isHuman) continue;
      if (dist(p.pos, this.maze.exit) < GAME.cellSize * 0.35) {
        this.endMatch(true, p.id);
        return;
      }
    }
  }

  private updateHud() {
    if (!this.hud) return;
    const p1 = this.players[0];
    const p1Stats = this.stats.get('p1')!;
    const squad = this.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      color: p.color,
      score: this.stats.get(p.id)?.score ?? 0,
      isHuman: p.isHuman,
    }));
    const state: HudState = {
      score: p1Stats.score,
      doorsEntered: p1Stats.doorsEntered,
      shots: p1Stats.shots,
      wallsDestroyed: p1Stats.wallsDestroyed,
      timeRemaining: this.timeRemaining,
      effects: p1.effects,
      sequenceProgress: this.sequenceProgress.get('p1') ?? 0,
      twoPlayer: this.players.length >= 2,
      score2: this.players.length >= 2 ? this.stats.get(this.players[1].id)?.score : undefined,
      squad,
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

  // --------------------------------------------------- Live Spectator --
  private wsEndpoint(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private closeSpectatorSockets() {
    try { this.spectatorSocket?.close(); } catch { /* ignore */ }
    try { this.watchSocket?.close(); } catch { /* ignore */ }
    this.spectatorSocket = null;
    this.watchSocket = null;
    this.spectatorRoomCode = null;
    this.spectatorCount = 0;
  }

  private buildMetaPayload() {
    return {
      seed: this.settings.seed,
      cols: this.maze.cols,
      rows: this.maze.rows,
      mazeOpts: this.lastMazeOpts,
      blackout: !!this.settings.modifiers?.blackout,
      roster: this.players.map((p) => ({
        id: p.id,
        character: p.character,
        color: p.color,
        nickname: p.nickname,
        isHuman: p.isHuman,
      })),
    };
  }

  private sendSpectatorMeta() {
    this.closeSpectatorSockets();
    try {
      const ws = new WebSocket(this.wsEndpoint());
      this.spectatorSocket = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join-host' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'host-joined' && typeof msg.code === 'string') {
            this.spectatorRoomCode = msg.code;
            this.hud?.setShareInfo(msg.code, this.spectatorCount);
            ws.send(JSON.stringify({ type: 'meta', meta: this.buildMetaPayload() }));
          } else if (msg.type === 'spectator-count') {
            this.spectatorCount = Number(msg.count) || 0;
            this.hud?.setShareInfo(this.spectatorRoomCode, this.spectatorCount);
          } else if (msg.type === 'cheer' && typeof msg.emoji === 'string') {
            const focal = this.players[0];
            if (focal) this.particles.popText(focal.pos, msg.emoji, THEME.colors.accentTertiary, 1.3);
            this.hud?.flashMessage(`SPECTATEUR ${msg.emoji}`, THEME.colors.accentTertiary, 1000);
          }
        } catch {
          /* ignore */
        }
      };
    } catch {
      this.spectatorSocket = null;
    }
  }

  private sendSpectatorSnapshot() {
    const ws = this.spectatorSocket;
    if (!ws || ws.readyState !== WebSocket.OPEN || !this.spectatorRoomCode) return;
    const snapshot = {
      timeRemaining: this.timeRemaining,
      currentPhase: this.currentPhase,
      exit: this.maze.exit,
      destroyedWallIndices: this.maze.walls.reduce<number[]>((acc, w, idx) => {
        if (w.destroyed) acc.push(idx);
        return acc;
      }, []),
      doors: this.maze.doors.map((d) => ({
        kind: d.kind,
        mutationTimer: d.mutationTimer,
        mutationFlashT: d.mutationFlashT,
      })),
      sensorsLit: this.maze.sensors.map((s) => s.lit),
      players: this.players.map((p) => ({
        id: p.id,
        x: p.pos.x,
        y: p.pos.y,
        aim: p.aimAngle,
        shield: p.effects.shield > 0,
        hit: p.hitFlashTime > 0,
        score: this.stats.get(p.id)?.score ?? 0,
      })),
      bots: this.bots
        .filter((b) => b.alive)
        .map((b) => ({ x: b.pos.x, y: b.pos.y, hit: b.hitFlashTime > 0 })),
      lasers: this.lasers.map((l) => ({
        x: l.pos.x,
        y: l.pos.y,
        vx: l.vel.x,
        vy: l.vel.y,
        color: l.color,
        big: l.big,
      })),
    };
    ws.send(JSON.stringify({ type: 'snapshot', snapshot }));
  }

  shareSpectatorLink() {
    const code = this.spectatorRoomCode;
    if (!code) {
      this.hud?.flashMessage('SALLE SPECTATEUR NON PRÊTE', THEME.colors.danger, 1300);
      return;
    }
    const url = `${window.location.origin}/?watch=${code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    this.hud?.flashMessage(`👁️ LIEN COPIÉ (${code})`, THEME.colors.accentPrimary, 2000);
  }

  private startSpectating(code: string) {
    this.closeSpectatorSockets();
    this.state = 'spectating';
    this.intro = null;
    this.overlay.hide();
    this.hud?.destroy();
    this.hud = null;
    this.spectatorHud?.destroy();
    this.spectatorHud = new SpectatorHud(document.getElementById('overlay-root')!);
    this.spectatorHud.setStatus(`MODE SPECTATEUR · Salle ${code} · [V] Caméra · Connexion…`);

    this.spectatorHud.onQuit = () => {
      window.history.replaceState({}, '', window.location.pathname);
      this.showMenu();
    };

    try {
      const ws = new WebSocket(this.wsEndpoint());
      this.watchSocket = ws;
      this.spectatorHud.onCheer = (emoji) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'cheer', emoji }));
        }
      };
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join-watch', code }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'watch-joined') {
            this.spectatorHud?.setStatus(`MODE SPECTATEUR · Salle ${code} · En direct · [V] Caméra`);
          } else if (msg.type === 'watch-error') {
            this.spectatorHud?.setStatus(`Salle "${code}" introuvable ou terminée.`);
          } else if (msg.type === 'host-left') {
            this.spectatorHud?.setStatus(`Le joueur a quitté la salle ${code}.`);
          } else if (msg.type === 'cheer' && typeof msg.emoji === 'string') {
            const focal = this.players[0];
            if (focal) this.particles.popText(focal.pos, msg.emoji, THEME.colors.accentTertiary, 1.3);
          } else if (msg.type === 'meta' && msg.meta) {
            const m = msg.meta;
            this.maze = generateMaze(m.seed, m.cols, m.rows, GAME.cellSize, m.mazeOpts ?? {});
            this.settings = { ...this.settings, modifiers: { noBots: false, noMalus: false, blackout: !!m.blackout } };
            this.handleResize();
            this.camera.fit(this.viewportWidth, this.viewportHeight, this.maze.width, this.maze.height);
            this.watchRoster = Array.isArray(m.roster) ? m.roster : [];
            this.watchPlayers.clear();
            this.players = this.watchRoster.map((r) => {
              const p = new Player(r.id, this.maze.spawn, r.color, 'ai-squad', false, r.character, r.nickname);
              this.watchPlayers.set(r.id, p);
              return p;
            });
            this.bots = [];
            this.lasers = [];
            this.ghosts = [];
          } else if (msg.type === 'snapshot' && msg.snapshot && this.maze) {
            const s = msg.snapshot;
            this.timeRemaining = Number(s.timeRemaining) || 0;
            this.currentPhase = s.currentPhase === 'magenta' ? 'magenta' : 'cyan';
            if (s.exit) this.maze.exit = { x: s.exit.x, y: s.exit.y };
            const destroyedSet = new Set<number>(s.destroyedWallIndices ?? []);
            this.maze.walls.forEach((w, idx) => {
              w.destroyed = destroyedSet.has(idx);
            });
            if (Array.isArray(s.doors)) {
              s.doors.forEach((d: any, idx: number) => {
                if (!this.maze.doors[idx]) return;
                this.maze.doors[idx].kind = d.kind;
                this.maze.doors[idx].mutationTimer = d.mutationTimer;
                this.maze.doors[idx].mutationFlashT = d.mutationFlashT;
              });
            }
            if (Array.isArray(s.sensorsLit)) {
              s.sensorsLit.forEach((lit: boolean, idx: number) => {
                if (this.maze.sensors[idx]) this.maze.sensors[idx].lit = !!lit;
              });
            }
            if (Array.isArray(s.players)) {
              let p1Score = 0;
              s.players.forEach((ps: any, idx: number) => {
                const p = this.watchPlayers.get(ps.id);
                if (!p) return;
                p.pos.x = ps.x;
                p.pos.y = ps.y;
                p.aimAngle = ps.aim;
                p.effects.shield = ps.shield ? 1 : 0;
                p.hitFlashTime = ps.hit ? 0.15 : 0;
                if (idx === 0) p1Score = Number(ps.score) || 0;
              });
              this.watchScore = p1Score;
            }
            if (Array.isArray(s.bots)) {
              while (this.watchBotPool.length < s.bots.length) {
                this.watchBotPool.push(new Bot({ x: 0, y: 0 }));
              }
              this.bots = s.bots.map((bs: any, idx: number) => {
                const b = this.watchBotPool[idx];
                b.pos.x = bs.x;
                b.pos.y = bs.y;
                b.hitFlashTime = bs.hit ? 0.15 : 0;
                b.alive = true;
                return b;
              });
            }
            if (Array.isArray(s.lasers)) {
              this.lasers = s.lasers.map((ls: any) => new Laser({ x: ls.x, y: ls.y }, { x: ls.vx, y: ls.vy }, 'p1', ls.color, { big: !!ls.big }));
            }
            this.spectatorHud?.update({
              score: this.watchScore,
              timeRemaining: this.timeRemaining,
              spectatorCount: this.spectatorCount || 1,
            });
          }
        } catch {
          /* ignore */
        }
      };
      ws.onerror = () => this.spectatorHud?.setStatus('Serveur WebSocket hors-ligne.');
    } catch {
      this.spectatorHud?.setStatus('Connexion WebSocket impossible.');
    }
  }

  destroy() {
    this.closeSpectatorSockets();
    this.audio.stopMusic();
    this.input.destroy();
    this.hud?.destroy();
    this.spectatorHud?.destroy();
    this.touchControls.destroy();
  }
}

// Re-exported so Overlay/menu code can offer a fresh random seed suggestion.
export { generateSeed };
export type { GameMode, PhaseTag };
