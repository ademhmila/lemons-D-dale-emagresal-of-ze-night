import type { Vec2 } from '../types';
import { randRange } from './utils';

interface Particle {
  pos: Vec2;
  vel: Vec2;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

export class ParticleSystem {
  private particles: Particle[] = [];

  burst(pos: Vec2, color: string, count = 14, speed = 160, life = 0.5) {
    for (let i = 0; i < count; i++) {
      const angle = randRange(0, Math.PI * 2);
      const spd = randRange(speed * 0.3, speed);
      this.particles.push({
        pos: { ...pos },
        vel: { x: Math.cos(angle) * spd, y: Math.sin(angle) * spd },
        life,
        maxLife: life,
        size: randRange(2, 4.5),
        color,
        gravity: 0,
      });
    }
  }

  sparkAt(pos: Vec2, dir: Vec2, color: string) {
    for (let i = 0; i < 6; i++) {
      const spread = randRange(-0.9, 0.9);
      const speed = randRange(80, 220);
      const angle = Math.atan2(dir.y, dir.x) + Math.PI + spread;
      this.particles.push({
        pos: { ...pos },
        vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
        life: 0.35,
        maxLife: 0.35,
        size: randRange(1.5, 3),
        color,
        gravity: 0,
      });
    }
  }

  ring(pos: Vec2, color: string, count = 18, speed = 220) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.particles.push({
        pos: { ...pos },
        vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
        life: 0.4,
        maxLife: 0.4,
        size: 3,
        color,
        gravity: 0,
      });
    }
  }

  update(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.vel.x *= 0.92;
      p.vel.y *= 0.92;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  /** Draws in world-space; call with the canvas already translated/scaled by the camera. */
  render(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  clear() {
    this.particles = [];
  }
}
