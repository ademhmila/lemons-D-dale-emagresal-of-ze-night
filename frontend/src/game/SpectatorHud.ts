/** Minimal read-only HUD for `?watch=CODE` Spectator Mode — score/timer/spectator count, cheer reactions, quit. */
export class SpectatorHud {
  root: HTMLDivElement;
  private scoreEl: HTMLElement;
  private timerEl: HTMLElement;
  private countEl: HTMLElement;
  private statusEl: HTMLElement;
  onCheer: ((emoji: string) => void) | null = null;
  onQuit: (() => void) | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'spectator-hud';
    this.root.className = 'spectator-hud';

    const top = document.createElement('div');
    top.className = 'hud-top';

    const left = document.createElement('div');
    left.className = 'hud-group';
    this.scoreEl = this.makeStat('SCORE', '0');
    this.timerEl = this.makeStat('TIME', '--');
    this.countEl = this.makeStat('👁️ SPECTATEURS', '1');
    left.append(this.scoreEl, this.timerEl, this.countEl);

    const quitBtn = document.createElement('button');
    quitBtn.className = 'mute-btn';
    quitBtn.style.width = 'auto';
    quitBtn.style.fontSize = '12px';
    quitBtn.textContent = 'QUITTER';
    quitBtn.onclick = () => this.onQuit?.();

    const right = document.createElement('div');
    right.className = 'hud-group';
    right.append(quitBtn);

    top.append(left, right);

    const cheerRow = document.createElement('div');
    cheerRow.className = 'spectator-cheer-row';
    for (const emoji of ['🔥', '⚡', '👏']) {
      const btn = document.createElement('button');
      btn.className = 'mute-btn';
      btn.textContent = emoji;
      btn.onclick = () => this.onCheer?.(emoji);
      cheerRow.appendChild(btn);
    }

    this.statusEl = document.createElement('div');
    this.statusEl.className = 'hud-bottom';
    this.statusEl.textContent = 'MODE SPECTATEUR · LECTURE SEULE · Connexion…';

    this.root.append(top, cheerRow, this.statusEl);
    container.appendChild(this.root);
  }

  private makeStat(label: string, value: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'hud-stat';
    el.innerHTML = `<div class="label">${label}</div><div class="value">${value}</div>`;
    return el;
  }

  private setValue(el: HTMLElement, value: string) {
    const v = el.querySelector('.value');
    if (v) v.textContent = value;
  }

  setStatus(text: string) {
    this.statusEl.textContent = text;
  }

  update(state: { score: number; timeRemaining: number; spectatorCount: number }) {
    this.setValue(this.scoreEl, Math.round(state.score).toString());
    this.setValue(this.timerEl, Math.max(0, Math.ceil(state.timeRemaining)).toString());
    this.setValue(this.countEl, state.spectatorCount.toString());
  }

  destroy() {
    this.root.remove();
  }
}
