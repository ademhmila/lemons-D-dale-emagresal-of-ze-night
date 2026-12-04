import type { GameEngine } from '../game/GameEngine';
import { isLikelyMobileDevice } from '../game/preferences';

const DEADZONE = 0.12;

/**
 * On-screen touch controls: a left movement thumbstick and a right floating
 * aim-and-fire stick, plus Dash/Pause action buttons. Mounted once for the
 * lifetime of the app (like HUD's container) and polls engine.state each
 * frame to show itself only while actually playing. All state it produces
 * (touchMoveDir/touchAimDir/touchFiring/touchFireJustReleased) is read by
 * GameEngine.updatePlayer() for player 'p1' only — desktop keyboard/mouse
 * input is completely untouched when these fields stay null/false.
 */
export class TouchControls {
  private root: HTMLDivElement;
  private moveBase: HTMLDivElement;
  private moveThumb: HTMLDivElement;
  private aimBase: HTMLDivElement;
  private aimThumb: HTMLDivElement;
  private dashBtn: HTMLButtonElement;
  private rafId: number | null = null;

  private moveActive = false;
  private movePointerId: number | null = null;
  private moveOrigin = { x: 0, y: 0 };

  private aimActive = false;
  private aimPointerId: number | null = null;
  private aimOrigin = { x: 0, y: 0 };
  private lastAimAngle = 0;

  constructor(private container: HTMLElement, private engine: GameEngine) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.style.display = 'none';

    this.moveBase = document.createElement('div');
    this.moveBase.className = 'touch-stick-base touch-stick-move';
    this.moveThumb = document.createElement('div');
    this.moveThumb.className = 'touch-stick-thumb';
    this.moveBase.appendChild(this.moveThumb);

    this.aimBase = document.createElement('div');
    this.aimBase.className = 'touch-stick-base touch-stick-aim';
    this.aimThumb = document.createElement('div');
    this.aimThumb.className = 'touch-stick-thumb touch-stick-thumb-aim';
    this.aimBase.appendChild(this.aimThumb);

    const actions = document.createElement('div');
    actions.className = 'touch-actions';

    this.dashBtn = document.createElement('button');
    this.dashBtn.className = 'touch-action-btn';
    this.dashBtn.textContent = '⚡';
    this.dashBtn.title = 'Dash';

    // Pause reuses HUD's own pause button (already enlarged to a comfortable tap target on
    // touch devices by the (hover:none) and (pointer:coarse) media query) — no duplicate button here.
    actions.append(this.dashBtn);
    this.root.append(this.moveBase, this.aimBase, actions);
    container.appendChild(this.root);

    this.bindMoveStick();
    this.bindAimStick();
    this.bindButtons();

    const loop = () => {
      this.updateVisibility();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private shouldShow(): boolean {
    const mode = this.engine.prefs.touchControls;
    if (mode === 'off') return false;
    if (mode === 'auto' && !isLikelyMobileDevice()) return false;
    return this.engine.state === 'playing';
  }

  private updateVisibility() {
    const show = this.shouldShow();
    this.root.style.display = show ? 'block' : 'none';
    // The minimap (bottom-right) would otherwise sit directly under the aim stick — lift it clear
    // of the touch controls whenever they're shown, by toggling a class HUD's CSS reacts to.
    document.querySelector('.minimap')?.classList.toggle('minimap-raised', show);
    // The bottom objective/keybind hint text sits centered at the same height as both sticks and
    // would otherwise render underneath them — hide it while touch controls are active (its
    // keyboard hints like [V]/[ESC] aren't relevant to a touch player anyway).
    document.querySelector('.hud-bottom')?.classList.toggle('hud-bottom-hidden', show);
    if (!show) return;

    const dashUnlocked = this.engine.progress.unlockedPowerIds.includes('dash');
    this.dashBtn.style.visibility = dashUnlocked ? 'visible' : 'hidden';
    if (dashUnlocked) {
      const p1 = this.engine.players[0];
      const onCooldown = !!p1 && p1.dashCooldownLeft > 0;
      this.dashBtn.style.opacity = onCooldown ? '0.4' : '1';
    }
  }

  private bindMoveStick() {
    const MAX_RADIUS = 46;
    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      this.moveActive = true;
      this.movePointerId = e.pointerId;
      const rect = this.moveBase.getBoundingClientRect();
      this.moveOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      // Capture can throw (e.g. an already-released pointer id) — never let that skip setting
      // move state below, the same way a dropped exception must never silently eat input.
      try {
        this.moveBase.setPointerCapture(e.pointerId);
      } catch {
        /* non-fatal — pointermove still bubbles to this element without capture in practice */
      }
      updateFromEvent(e);
    };
    const updateFromEvent = (e: PointerEvent) => {
      let dx = e.clientX - this.moveOrigin.x;
      let dy = e.clientY - this.moveOrigin.y;
      const len = Math.hypot(dx, dy);
      const clamped = Math.min(len, MAX_RADIUS);
      const nx = len > 0 ? dx / len : 0;
      const ny = len > 0 ? dy / len : 0;
      this.moveThumb.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
      const norm = len > 0 ? Math.min(1, len / MAX_RADIUS) : 0;
      if (norm < DEADZONE) {
        this.engine.touchMoveDir = { x: 0, y: 0 };
      } else {
        this.engine.touchMoveDir = { x: nx * norm, y: ny * norm };
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.moveActive || e.pointerId !== this.movePointerId) return;
      e.preventDefault();
      updateFromEvent(e);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.movePointerId) return;
      this.moveActive = false;
      this.movePointerId = null;
      this.moveThumb.style.transform = 'translate(0, 0)';
      this.engine.touchMoveDir = { x: 0, y: 0 };
    };
    this.moveBase.addEventListener('pointerdown', onDown);
    this.moveBase.addEventListener('pointermove', onMove);
    this.moveBase.addEventListener('pointerup', onUp);
    this.moveBase.addEventListener('pointercancel', onUp);
  }

  private bindAimStick() {
    const MAX_RADIUS = 46;
    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      this.aimActive = true;
      this.aimPointerId = e.pointerId;
      const rect = this.aimBase.getBoundingClientRect();
      this.aimOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      try {
        this.aimBase.setPointerCapture(e.pointerId);
      } catch {
        /* non-fatal — see bindMoveStick's onDown for why this must never block firing */
      }
      this.engine.touchFiring = true;
      updateFromEvent(e);
    };
    const updateFromEvent = (e: PointerEvent) => {
      const dx = e.clientX - this.aimOrigin.x;
      const dy = e.clientY - this.aimOrigin.y;
      const len = Math.hypot(dx, dy);
      const clamped = Math.min(len, MAX_RADIUS);
      const nx = len > 0 ? dx / len : 0;
      const ny = len > 0 ? dy / len : 0;
      this.aimThumb.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
      if (len > 6) {
        this.lastAimAngle = Math.atan2(dy, dx);
      }
      this.engine.touchAimDir = { x: Math.cos(this.lastAimAngle), y: Math.sin(this.lastAimAngle) };
    };
    const onMove = (e: PointerEvent) => {
      if (!this.aimActive || e.pointerId !== this.aimPointerId) return;
      e.preventDefault();
      updateFromEvent(e);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.aimPointerId) return;
      this.aimActive = false;
      this.aimPointerId = null;
      this.aimThumb.style.transform = 'translate(0, 0)';
      this.engine.touchFiring = false;
      this.engine.touchFireJustReleased = true;
      // touchAimDir is left as-is so the character keeps facing its last aim direction, matching
      // how keyboard-only players (P2) keep facing lastMoveDir after releasing movement keys.
    };
    this.aimBase.addEventListener('pointerdown', onDown);
    this.aimBase.addEventListener('pointermove', onMove);
    this.aimBase.addEventListener('pointerup', onUp);
    this.aimBase.addEventListener('pointercancel', onUp);
  }

  private bindButtons() {
    this.dashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.requestTouchDash();
    });
  }

  destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.root.remove();
  }
}
