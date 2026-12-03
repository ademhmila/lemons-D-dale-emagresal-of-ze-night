import { THEME } from '../config';
import { fetchLeaderboard, submitScore } from '../net/api';
import { generateSeed } from '../game/utils';
import type { GameMode, LeaderboardCategory, MatchSettings, ScoreSubmission } from '../types';

const MODE_INFO: { mode: GameMode; title: string; desc: string }[] = [
  { mode: 'classic', title: 'CLASSIC', desc: '90s run. Reach the Exit before time runs out.' },
  { mode: 'chaos', title: 'CHAOS', desc: 'Door effects & weapons shuffle every ~10s.' },
  { mode: 'survival', title: 'SURVIVAL', desc: 'No fixed exit goal — survive & score vs escalating bots.' },
];

const CATEGORY_LABELS: { key: LeaderboardCategory; label: string; unit: (n: number) => string }[] = [
  { key: 'score', label: 'Best Score', unit: (n) => Math.round(n).toString() },
  { key: 'doors', label: 'Doors Entered', unit: (n) => Math.round(n).toString() },
  { key: 'shots', label: 'Shots Fired', unit: (n) => Math.round(n).toString() },
  { key: 'time', label: 'Best Time Left', unit: (n) => `${n.toFixed(1)}s` },
  { key: 'walls', label: 'Walls Destroyed', unit: (n) => Math.round(n).toString() },
];

export class Overlay {
  private root: HTMLElement;
  private panel: HTMLDivElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    document.documentElement.style.setProperty('--accent-primary', THEME.colors.accentPrimary);
    document.documentElement.style.setProperty('--accent-secondary', THEME.colors.accentSecondary);
    document.documentElement.style.setProperty('--accent-tertiary', THEME.colors.accentTertiary);
  }

  private clear() {
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
    }
  }

  private newPanel(): HTMLDivElement {
    this.clear();
    const panel = document.createElement('div');
    panel.className = 'panel';
    this.root.appendChild(panel);
    this.panel = panel;
    return panel;
  }

  hide() {
    this.clear();
  }

  showMainMenu(onStart: (settings: MatchSettings) => void, onLeaderboard: () => void) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.textContent = THEME.title;
    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent = THEME.subtitle;

    const nickRow = document.createElement('input');
    nickRow.className = 'neon-input';
    nickRow.placeholder = 'ENTER NICKNAME';
    nickRow.maxLength = 20;
    nickRow.value = localStorage.getItem('neon-laser-maze:nickname') ?? '';

    const nick2Row = document.createElement('input');
    nick2Row.className = 'neon-input';
    nick2Row.placeholder = 'P2 NICKNAME';
    nick2Row.maxLength = 20;
    nick2Row.style.display = 'none';

    const modeRow = document.createElement('div');
    modeRow.className = 'mode-row';
    let selectedMode: GameMode = 'classic';
    const cards: HTMLElement[] = [];
    for (const info of MODE_INFO) {
      const card = document.createElement('div');
      card.className = 'mode-card' + (info.mode === selectedMode ? ' selected' : '');
      card.innerHTML = `<h3>${info.title}</h3><p>${info.desc}</p>`;
      card.onclick = () => {
        selectedMode = info.mode;
        cards.forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
      };
      cards.push(card);
      modeRow.appendChild(card);
    }

    const toggleRow = document.createElement('label');
    toggleRow.className = 'toggle-row';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.onchange = () => {
      nick2Row.style.display = checkbox.checked ? 'block' : 'none';
    };
    toggleRow.appendChild(checkbox);
    toggleRow.appendChild(document.createTextNode('LOCAL 2-PLAYER  (P1: ZQSD · P2: ARROW KEYS + ENTER)'));

    const seedRow = document.createElement('div');
    seedRow.style.display = 'flex';
    seedRow.style.gap = '8px';
    const seedInput = document.createElement('input');
    seedInput.className = 'neon-input';
    seedInput.placeholder = 'MATCH SEED (optional)';
    seedInput.maxLength = 24;
    seedInput.style.minWidth = '200px';
    const rollSeedBtn = document.createElement('button');
    rollSeedBtn.className = 'neon-btn secondary';
    rollSeedBtn.style.minWidth = '0';
    rollSeedBtn.style.padding = '0 16px';
    rollSeedBtn.textContent = '🎲';
    rollSeedBtn.title = 'Random seed';
    rollSeedBtn.onclick = () => {
      seedInput.value = generateSeed();
    };
    seedRow.append(seedInput, rollSeedBtn);

    const startBtn = document.createElement('button');
    startBtn.className = 'neon-btn';
    startBtn.textContent = 'START RUN';
    startBtn.onclick = () => {
      const nickname = nickRow.value.trim() || 'PLAYER1';
      localStorage.setItem('neon-laser-maze:nickname', nickname);
      onStart({
        mode: selectedMode,
        twoPlayer: checkbox.checked,
        nickname,
        nickname2: checkbox.checked ? (nick2Row.value.trim() || 'PLAYER2') : undefined,
        seed: seedInput.value.trim(),
      });
    };

    const lbBtn = document.createElement('button');
    lbBtn.className = 'neon-btn secondary';
    lbBtn.textContent = 'LEADERBOARDS';
    lbBtn.onclick = onLeaderboard;

    const note = document.createElement('div');
    note.className = 'small-note';
    note.textContent = 'WASD/ZQSD/ARROWS to move · Mouse to aim & shoot · Shoot orange walls for shortcuts';
    const note2 = document.createElement('div');
    note2.className = 'small-note';
    note2.textContent = 'Watch for Prisms, Phase Crystals, Pact ($) & Mimic (!) doors — same seed replays the same arena';

    panel.append(title, subtitle, nickRow, nick2Row, modeRow, toggleRow, seedRow, startBtn, lbBtn, note, note2);
  }

  showLeaderboard(onBack: () => void) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '32px';
    title.textContent = 'LEADERBOARDS';

    const tabs = document.createElement('div');
    tabs.className = 'lb-tabs';

    const table = document.createElement('div');
    table.className = 'lb-table';

    const statusNote = document.createElement('div');
    statusNote.className = 'small-note';

    const tabEls: HTMLElement[] = [];
    const loadCategory = async (key: LeaderboardCategory) => {
      tabEls.forEach((t) => t.classList.remove('active'));
      const active = tabEls.find((t) => t.dataset.key === key);
      active?.classList.add('active');

      table.innerHTML = '<div class="lb-row empty">Loading…</div>';
      const info = CATEGORY_LABELS.find((c) => c.key === key)!;
      const { rows, usedServer } = await fetchLeaderboard(key, undefined, 10);
      statusNote.textContent = usedServer
        ? 'Live from server'
        : 'Server offline — showing scores saved on this device';

      table.innerHTML = '';
      if (rows.length === 0) {
        table.innerHTML = '<div class="lb-row empty">No runs yet. Be the first!</div>';
        return;
      }
      rows.forEach((row, i) => {
        const value = (row as any)[
          key === 'doors' ? 'doorsEntered' : key === 'time' ? 'timeRemaining' : key === 'walls' ? 'wallsDestroyed' : key
        ];
        const line = document.createElement('div');
        line.className = 'lb-row';
        line.innerHTML = `<div>#${i + 1}</div><div>${row.nickname}</div><div>${info.unit(Number(value) || 0)}</div>`;
        table.appendChild(line);
      });
    };

    for (const info of CATEGORY_LABELS) {
      const tab = document.createElement('div');
      tab.className = 'lb-tab';
      tab.dataset.key = info.key;
      tab.textContent = info.label;
      tab.onclick = () => loadCategory(info.key);
      tabEls.push(tab);
      tabs.appendChild(tab);
    }

    const backBtn = document.createElement('button');
    backBtn.className = 'neon-btn secondary';
    backBtn.textContent = 'BACK';
    backBtn.onclick = onBack;

    panel.append(title, tabs, table, statusNote, backBtn);
    loadCategory('score');
  }

  showGameOver(
    result: { won: boolean; stats: ScoreSubmission; stats2?: ScoreSubmission },
    onPlayAgain: () => void,
    onMenu: () => void,
  ) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '40px';
    title.style.color = result.won ? THEME.colors.success : THEME.colors.danger;
    title.textContent = result.won ? 'RUN COMPLETE!' : "TIME'S UP";

    const summary = document.createElement('div');
    summary.style.textAlign = 'center';
    summary.style.lineHeight = '1.7';
    summary.innerHTML = `
      <div style="font-size:28px;color:${THEME.colors.accentPrimary}">${Math.round(result.stats.score)} PTS</div>
      <div class="small-note">Doors ${result.stats.doorsEntered} · Shots ${result.stats.shots} · Walls ${result.stats.wallsDestroyed} · Time left ${result.stats.timeRemaining.toFixed(1)}s</div>
      <div class="small-note">Seed: ${result.stats.seed ?? '—'}</div>
      ${result.stats2 ? `<div style="margin-top:8px;font-size:20px;color:${THEME.colors.accentSecondary}">P2: ${Math.round(result.stats2.score)} PTS</div>` : ''}
    `;

    const statusNote = document.createElement('div');
    statusNote.className = 'small-note';
    statusNote.textContent = 'Saving score…';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'neon-btn secondary';
    copyBtn.textContent = 'COPY SUMMARY';
    copyBtn.onclick = async () => {
      const lines = [
        `${THEME.title} — ${result.stats.mode.toUpperCase()} — Seed ${result.stats.seed ?? '—'}`,
        `Score: ${Math.round(result.stats.score)} | Doors: ${result.stats.doorsEntered} | Shots: ${result.stats.shots} | Walls: ${result.stats.wallsDestroyed} | Time left: ${result.stats.timeRemaining.toFixed(1)}s`,
      ];
      if (result.stats2) {
        lines.push(`P2 Score: ${Math.round(result.stats2.score)} | Doors: ${result.stats2.doorsEntered} | Shots: ${result.stats2.shots}`);
      }
      const text = lines.join('\n');
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = 'COPIED!';
      } catch {
        copyBtn.textContent = 'COPY FAILED';
      }
      setTimeout(() => {
        copyBtn.textContent = 'COPY SUMMARY';
      }, 1500);
    };

    const playAgainBtn = document.createElement('button');
    playAgainBtn.className = 'neon-btn';
    playAgainBtn.textContent = 'PLAY AGAIN (SAME SEED)';
    playAgainBtn.onclick = onPlayAgain;

    const menuBtn = document.createElement('button');
    menuBtn.className = 'neon-btn secondary';
    menuBtn.textContent = 'MAIN MENU';
    menuBtn.onclick = onMenu;

    panel.append(title, summary, statusNote, copyBtn, playAgainBtn, menuBtn);

    submitScore(result.stats).then(({ usedServer }) => {
      statusNote.textContent = usedServer ? 'Score saved to server leaderboard!' : 'Score saved locally (server offline).';
    });
    if (result.stats2) submitScore(result.stats2);
  }
}
