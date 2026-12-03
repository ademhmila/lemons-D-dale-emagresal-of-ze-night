import { GAME, THEME } from '../config';
import type { Vec2 } from '../types';
import { nextId } from './utils';

export interface EchoFrame {
  t: number;
  move: Vec2;
  aim: number;
  fire: boolean;
}

/**
 * Time-Echo clone: replays a player's recorded movement/aim/fire from the
 * door's position, a few seconds after the recording ends.
 */
export class Ghost {
  id: string;
  ownerId: 'p1' | 'p2';
  pos: Vec2;
  radius = GAME.playerRadius;
  color = THEME.colors.ghost;
  aimAngle = 0;
  elapsed = 0;
  duration: number;
  fireCooldownLeft = 0;
  dead = false;

  private frames: EchoFrame[];

  constructor(origin: Vec2, ownerId: 'p1' | 'p2', frames: EchoFrame[], duration: number) {
    this.id = nextId('ghost');
    this.ownerId = ownerId;
    this.pos = { ...origin };
    this.frames = frames;
    this.duration = duration;
  }

  private sampleAt(t: number): EchoFrame | null {
    if (this.frames.length === 0) return null;
    let best = this.frames[0];
    for (const f of this.frames) {
      if (f.t <= t) best = f;
      else break;
    }
    return best;
  }

  /** Returns a laser spawn request this frame, or null. */
  update(dt: number, worldW: number, worldH: number): { aim: number } | null {
    this.elapsed += dt;
    if (this.elapsed >= this.duration) {
      this.dead = true;
      return null;
    }
    const frame = this.sampleAt(this.elapsed);
    if (!frame) return null;

    this.pos.x += frame.move.x * GAME.playerSpeed * dt;
    this.pos.y += frame.move.y * GAME.playerSpeed * dt;
    this.pos.x = Math.max(this.radius, Math.min(worldW - this.radius, this.pos.x));
    this.pos.y = Math.max(this.radius, Math.min(worldH - this.radius, this.pos.y));
    this.aimAngle = frame.aim;

    this.fireCooldownLeft -= dt;
    if (frame.fire && this.fireCooldownLeft <= 0) {
      this.fireCooldownLeft = GAME.fireCooldown;
      return { aim: frame.aim };
    }
    return null;
  }
}
