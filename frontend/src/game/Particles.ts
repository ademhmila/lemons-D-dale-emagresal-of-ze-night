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

interface Shockwave {
  pos: Vec2;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

export class ParticleSystem {
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private shockwaves: Shockwave[] = [];
  qualityScale = 1;
  glowEnabled = true;

  burst(pos: Vec2, color: string, count = 14, speed = 160, life = 0.5) {
    const scaled = Math.max(2, Math.round(count * this.qualityScale));
    for (let i = 0; i < scaled; i++) {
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

  /** Spawns an expanding neon shockwave ring in world-space. */
  shockwave(pos: Vec2, color: string, maxRadius = 85, life = 0.42, lineWidth = 3) {
    if (this.qualityScale <= 0.4) return;
    this.shockwaves.push({ pos: { ...pos }, maxRadius, color, life, maxLife: life, lineWidth });
  }

  /** Spawns a short rising world-space label (e.g. "+250", "MUR CASSÉ!"). */
  popText(pos: Vec2, text: string, color: string, life = 1.05) {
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

    for (const s of this.shockwaves) {
      s.life -= dt;
    }
    this.shockwaves = this.shockwaves.filter((s) => s.life > 0);

    for (const t of this.texts) {
      t.life -= dt;
      t.pos.y -= 28 * dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }

  /** Draws in world-space; call with the canvas already translated/scaled by the camera. */
  render(ctx: CanvasRenderingContext2D) {
    for (const s of this.shockwaves) {
      const progress = 1 - Math.max(0, s.life / s.maxLife);
      const radius = 8 + (s.maxRadius - 8) * (1 - Math.pow(1 - progress, 2));
      ctx.globalAlpha = Math.max(0, 1 - progress) * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, s.lineWidth * (1 - progress * 0.6));
      if (this.glowEnabled) {
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 14;
      }
      ctx.beginPath();
      ctx.arc(s.pos.x, s.pos.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (this.glowEnabled) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const t of this.texts) {
      const elapsed = t.maxLife - t.life;
      const pop = Math.min(1.15, 0.7 + elapsed * 5);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (t.life / t.maxLife) * 1.4));
      ctx.translate(t.pos.x, t.pos.y);
      ctx.scale(pop, pop);
      ctx.font = 'bold 12px Consolas';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(6,8,20,0.9)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      if (this.glowEnabled) {
        ctx.shadowColor = t.color;
        ctx.shadowBlur = 8;
      }
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  clear() {
    this.particles = [];
    this.shockwaves = [];
    this.texts = [];
  }

  // --- Read accessors for the R3F particle renderer (live references, read each frame) ---
  getParticles(): readonly Particle[] { return this.particles; }
  getShockwaves(): readonly Shockwave[] { return this.shockwaves; }
  getTexts(): readonly FloatingText[] { return this.texts; }
}
