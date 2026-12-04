import { GAME, type CharacterId } from '../config';
import type { Vec2 } from '../types';
import { clamp } from './utils';

export interface PlayerEffects {
  invertedControls: number;
  invertedPoints: number;
  tripleLaser: number;
  megaBeam: number;
  rapidFire: number;
  shield: number;
  speedBoost: number;
  minimapRadar: number;
  scoreMultiplier: number;
  chargeShot: number;
}

export function freshEffects(): PlayerEffects {
  return {
    invertedControls: 0,
    invertedPoints: 0,
    tripleLaser: 0,
    megaBeam: 0,
    rapidFire: 0,
    shield: 0,
    speedBoost: 0,
    minimapRadar: 0,
    scoreMultiplier: 0,
    chargeShot: 0,
  };
}

export type KeyScheme = 'wasd-or-arrows' | 'zqsd' | 'arrows' | 'ai-squad';

export class Player {
  id: string;
  nickname: string;
  pos: Vec2;
  radius = GAME.playerRadius;
  color: string;
  character: CharacterId;
  keyScheme: KeyScheme;
  usesMouseAim: boolean;
  isHuman: boolean;

  lastMoveDir: Vec2 = { x: 1, y: 0 };
  aimAngle = 0;
  fireCooldownLeft = 0;
  doorCooldownLeft = 0;
  hitFlashTime = 0;
  effects: PlayerEffects = freshEffects();
  alive = true;
  aiTarget: Vec2 | null = null;

  /** 0..1 progress while charging a Charge Shot (holding fire). */
  chargeLevel = 0;

  // --- Dash power (unlocked via game/powers.ts) — a player-triggered active ability,
  // kept structurally separate from the door-granted PlayerEffects timers above. ---
  dashTimeLeft = 0;
  dashCooldownLeft = 0;
  dashDir: Vec2 = { x: 1, y: 0 };

  constructor(
    id: string,
    pos: Vec2,
    color: string,
    keyScheme: KeyScheme,
    usesMouseAim: boolean,
    character: CharacterId = 'explorateur',
    nickname = id.toUpperCase(),
  ) {
    this.id = id;
    this.nickname = nickname;
    this.pos = { ...pos };
    this.color = color;
    this.character = character;
    this.keyScheme = keyScheme;
    this.usesMouseAim = usesMouseAim;
    this.isHuman = keyScheme !== 'ai-squad';
  }

  get speed(): number {
    return GAME.playerSpeed * (this.effects.speedBoost > 0 ? 1.6 : 1);
  }

  get fireCooldown(): number {
    return GAME.fireCooldown * (this.effects.rapidFire > 0 ? 0.35 : 1);
  }

  applyMovement(move: Vec2, dt: number): Vec2 {
    let dx = move.x;
    let dy = move.y;
    if (this.effects.invertedControls > 0) {
      dx = -dx;
      dy = -dy;
    }
    if (dx !== 0 || dy !== 0) {
      this.lastMoveDir = { x: dx, y: dy };
    }
    return { x: this.pos.x + dx * this.speed * dt, y: this.pos.y + dy * this.speed * dt };
  }

  tickTimers(dt: number) {
    for (const key of Object.keys(this.effects) as (keyof PlayerEffects)[]) {
      if (this.effects[key] > 0) this.effects[key] = Math.max(0, this.effects[key] - dt);
    }
    if (this.fireCooldownLeft > 0) this.fireCooldownLeft -= dt;
    if (this.doorCooldownLeft > 0) this.doorCooldownLeft -= dt;
    if (this.hitFlashTime > 0) this.hitFlashTime = Math.max(0, this.hitFlashTime - dt);
  }

  clampToWorld(width: number, height: number) {
    this.pos.x = clamp(this.pos.x, this.radius + 2, width - this.radius - 2);
    this.pos.y = clamp(this.pos.y, this.radius + 2, height - this.radius - 2);
  }
}
