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

interface FloatingText {
  pos: Vec2;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export class ParticleSystem {
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];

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

  /** Spawns a short rising world-space label (e.g. "+250", "MUR CASSÉ!"). */
  popText(pos: Vec2, text: string, color: string, life = 0.95) {
    this.texts.push({ pos: { x: pos.x, y: pos.y - 10 }, text, color, life, maxLife: life });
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

    for (const t of this.texts) {
      t.life -= dt;
      t.pos.y -= 26 * dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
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
    for (const t of this.texts) {
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.fillStyle = t.color;
      ctx.shadowColor = t.color;
      ctx.shadowBlur = 8;
      ctx.font = 'bold 12px Consolas';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.text, t.pos.x, t.pos.y);
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  clear() {
    this.particles = [];
    this.texts = [];
  }
}
