import type { Vec2 } from '../types';

export class InputManager {
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private justReleased = new Set<string>();
  mouse: Vec2 = { x: 0, y: 0 };
  mouseDown = false;
  mouseJustReleased = false;

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  destroy() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (!this.keys.has(code)) this.justPressed.add(code);
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (this.keys.has(e.code)) this.justReleased.add(e.code);
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = e.clientX - rect.left;
    this.mouse.y = e.clientY - rect.top;
  };

  private onMouseDown = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = true;
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      if (this.mouseDown) this.mouseJustReleased = true;
      this.mouseDown = false;
    }
  };

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  wasJustPressed(code: string): boolean {
    return this.justPressed.has(code);
  }

  wasJustReleased(code: string): boolean {
    return this.justReleased.has(code);
  }

  /** Call once per frame after all systems have read justPressed state. */
  endFrame() {
    this.justPressed.clear();
    this.justReleased.clear();
    this.mouseJustReleased = false;
  }

  /** Movement vector for a given key scheme, normalized. */
  getMovement(scheme: 'wasd-or-arrows' | 'zqsd' | 'arrows'): Vec2 {
    let up = false, down = false, left = false, right = false;

    if (scheme === 'wasd-or-arrows') {
      up = this.isDown('KeyW') || this.isDown('ArrowUp');
      down = this.isDown('KeyS') || this.isDown('ArrowDown');
      left = this.isDown('KeyA') || this.isDown('ArrowLeft');
      right = this.isDown('KeyD') || this.isDown('ArrowRight');
    } else if (scheme === 'zqsd') {
      up = this.isDown('KeyW') || this.isDown('KeyZ');
      down = this.isDown('KeyS');
      left = this.isDown('KeyA') || this.isDown('KeyQ');
      right = this.isDown('KeyD');
    } else {
      up = this.isDown('ArrowUp');
      down = this.isDown('ArrowDown');
      left = this.isDown('ArrowLeft');
      right = this.isDown('ArrowRight');
    }

    let x = 0, y = 0;
    if (left) x -= 1;
    if (right) x += 1;
    if (up) y -= 1;
    if (down) y += 1;

    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.sqrt(2);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }
}
