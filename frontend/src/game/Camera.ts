import type { Vec2 } from '../types';

/**
 * The whole arena fits on screen (no scrolling/follow), so Camera only
 * owns screen-shake and the world->screen scale/offset used to center
 * and fit the maze inside the canvas.
 */
export class Camera {
  offset: Vec2 = { x: 0, y: 0 };
  scale = 1;
  shakeEnabled = true;

  private shakeTime = 0;
  private shakeIntensity = 0;
  shakeOffset: Vec2 = { x: 0, y: 0 };

  fit(canvasW: number, canvasH: number, worldW: number, worldH: number, margin = 40) {
    const availW = canvasW - margin * 2;
    const availH = canvasH - margin * 2;
    this.scale = Math.min(availW / worldW, availH / worldH, 1.4);
    this.offset = {
      x: (canvasW - worldW * this.scale) / 2,
      y: (canvasH - worldH * this.scale) / 2,
    };
  }

  shake(intensity: number, duration: number) {
    if (!this.shakeEnabled) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  update(dt: number) {
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const falloff = Math.max(0, this.shakeTime);
      this.shakeOffset = {
        x: (Math.random() * 2 - 1) * this.shakeIntensity * falloff,
        y: (Math.random() * 2 - 1) * this.shakeIntensity * falloff,
      };
    } else {
      this.shakeOffset = { x: 0, y: 0 };
      this.shakeIntensity = 0;
    }
  }

  worldToScreen(p: Vec2): Vec2 {
    return {
      x: p.x * this.scale + this.offset.x + this.shakeOffset.x,
      y: p.y * this.scale + this.offset.y + this.shakeOffset.y,
    };
  }
}
