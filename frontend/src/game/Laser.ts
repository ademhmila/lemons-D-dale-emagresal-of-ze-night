import { GAME, type BeamColor } from '../config';
import type { Vec2, WallSegment } from '../types';
import { circleIntersectsRect, nextId } from './utils';
import { wallRect } from './Maze';

export type LaserOwner = string; // 'bot' or player id ('p1'..'p10')

export interface LaserOptions {
  /** Walls this laser can punch through before dying (Infinity = unlimited). */
  pierce?: number;
  /** Bigger visual radius/glow (mega beam, full charge shot). */
  big?: boolean;
  /** Set for prism-split beams — must match a Sensor's color to light it. */
  beamColor?: BeamColor;
  /** Fired exactly on the beat — bonus damage/score, special fx. */
  perfect?: boolean;
}

export class Laser {
  id: string;
  pos: Vec2;
  vel: Vec2;
  owner: LaserOwner;
  color: string;
  radius: number;
  life: number;
  big: boolean;
  pierce: number;
  beamColor: BeamColor | null;
  perfect: boolean;
  dead = false;
  trail: Vec2[] = [];

  constructor(pos: Vec2, vel: Vec2, owner: LaserOwner, color: string, opts: LaserOptions = {}) {
    this.id = nextId('laser');
    this.pos = { ...pos };
    this.vel = vel;
    this.owner = owner;
    this.color = color;
    this.big = opts.big ?? false;
    this.radius = this.big ? GAME.laserRadius * 2.2 : GAME.laserRadius;
    this.life = GAME.laserLifetime;
    this.pierce = opts.pierce ?? 0;
    this.beamColor = opts.beamColor ?? null;
    this.perfect = opts.perfect ?? false;
  }

  /**
   * Moves the laser, substepping so fast bullets don't tunnel through thin
   * walls, and resolves collisions against wall segments.
   * Returns events for the caller (Game) to react to (sfx/particles/score).
   */
  step(dt: number, walls: WallSegment[]): { brokeWall?: WallSegment; ricocheted?: boolean } {
    this.life -= dt;
    this.trail.push({ ...this.pos });
    if (this.trail.length > 6) this.trail.shift();

    const substeps = 4;
    const stepDt = dt / substeps;
    let result: { brokeWall?: WallSegment; ricocheted?: boolean } = {};

    for (let s = 0; s < substeps; s++) {
      if (this.dead) break;
      this.pos.x += this.vel.x * stepDt;
      this.pos.y += this.vel.y * stepDt;

      for (const wall of walls) {
        if (wall.destroyed) continue;
        if (!circleIntersectsRect(this.pos.x, this.pos.y, this.radius, wallRect(wall))) continue;

        if (wall.kind === 'destructible') {
          const piercing = this.pierce > 0;
          wall.hp -= piercing || this.perfect ? 999 : 1;
          if (wall.hp <= 0) {
            wall.destroyed = true;
            result.brokeWall = wall;
          }
          if (piercing) this.pierce -= 1;
          else this.dead = true;
          break;
        } else {
          // Indestructible / gate: reflect off the wall's dominant axis.
          if (wall.orientation === 'h') this.vel.y *= -1;
          else this.vel.x *= -1;
          result.ricocheted = true;
          // nudge out of the wall to avoid double-triggering next substep
          this.pos.x += this.vel.x * stepDt * 0.6;
          this.pos.y += this.vel.y * stepDt * 0.6;
          break;
        }
      }
    }

    if (this.life <= 0) this.dead = true;
    return result;
  }
}
