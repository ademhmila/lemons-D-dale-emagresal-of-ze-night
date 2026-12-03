import { CHARACTERS, THEME, type CharacterId } from '../config';
import { fetchLeaderboard, submitScore } from '../net/api';
import { generateSeed } from '../game/utils';
import { LEVELS, SECTORS, levelsBySector, type LevelDef } from '../game/levels';
import { isLevelUnlocked, type ProgressState } from '../game/progress';
import type { GameMode, LeaderboardCategory, MatchSettings, ScoreSubmission } from '../types';

const MODE_INFO: { mode: GameMode; title: string; desc: string }[] = [
  { mode: 'classic', title: 'CLASSIC 2046', desc: '90s chrono. Traverse les galeries vers le Portail.' },
  { mode: 'chaos', title: 'CHAOS TEMPOREL', desc: 'Les inventions & effets changent toutes les 10s.' },
  { mode: 'survival', title: 'GARDE DE NUIT', desc: 'Survis & score face aux drones du musée.' },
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

  showMainMenu(
    onStart: (settings: MatchSettings) => void,
    onLeaderboard: () => void,
    onLevelMap: () => void,
    onSettings: () => void,
  ) {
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

    const charRow = document.createElement('div');
    charRow.className = 'char-row';
    const savedChar = (localStorage.getItem('neon-laser-maze:character') as CharacterId | null) ?? 'explorateur';
    let selectedCharacter: CharacterId = CHARACTERS.some((c) => c.id === savedChar) ? savedChar : 'explorateur';
    const charCards: HTMLElement[] = [];
    for (const char of CHARACTERS) {
      const card = document.createElement('div');
      card.className = 'char-card' + (char.id === selectedCharacter ? ' selected' : '');
      card.style.borderColor = char.id === selectedCharacter ? char.color : '';
      card.innerHTML = `<div class="char-badge">${char.badge}</div><div class="char-name" style="color:${char.color}">${char.name}</div><div class="char-tag">${char.tag}</div>`;
      card.onclick = () => {
        selectedCharacter = char.id;
        charCards.forEach((c) => {
          c.classList.remove('selected');
          c.style.borderColor = '';
        });
        card.classList.add('selected');
        card.style.borderColor = char.color;
      };
      charCards.push(card);
      charRow.appendChild(card);
    }

    const startBtn = document.createElement('button');
    startBtn.className = 'neon-btn';
    startBtn.textContent = 'START RUN';
    startBtn.onclick = () => {
      const nickname = nickRow.value.trim() || 'PLAYER1';
      localStorage.setItem('neon-laser-maze:nickname', nickname);
      localStorage.setItem('neon-laser-maze:character', selectedCharacter);
      onStart({
        mode: selectedMode,
        twoPlayer: checkbox.checked,
        nickname,
        nickname2: checkbox.checked ? (nick2Row.value.trim() || 'PLAYER2') : undefined,
        seed: seedInput.value.trim(),
        character: selectedCharacter,
      });
    };

    const navRow = document.createElement('div');
    navRow.style.display = 'flex';
    navRow.style.gap = '10px';
    navRow.style.flexWrap = 'wrap';
    navRow.style.justifyContent = 'center';

    const mapBtn = document.createElement('button');
    mapBtn.className = 'neon-btn secondary';
    mapBtn.style.minWidth = '160px';
    mapBtn.textContent = 'CARTE DES NIVEAUX';
    mapBtn.onclick = onLevelMap;

    const lbBtn = document.createElement('button');
    lbBtn.className = 'neon-btn secondary';
    lbBtn.style.minWidth = '160px';
    lbBtn.textContent = 'LEADERBOARDS';
    lbBtn.onclick = onLeaderboard;

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'neon-btn secondary';
    settingsBtn.style.minWidth = '160px';
    settingsBtn.textContent = 'RÉGLAGES';
    settingsBtn.onclick = onSettings;

    navRow.append(mapBtn, lbBtn, settingsBtn);

    const legend = document.createElement('div');
    legend.className = 'legend-bar';
    legend.innerHTML = `
      <span class="legend-item"><span class="legend-dot" style="background:#ff8a00"></span>Cloison destructible</span>
      <span class="legend-item"><span class="legend-dot" style="background:#eafcff"></span><b>?</b> Invention</span>
      <span class="legend-item"><span class="legend-dot" style="background:#ffd166"></span><b>$</b> Pacte</span>
      <span class="legend-item"><span class="legend-dot" style="background:#b26bff"></span><b>!</b> Mimic</span>
      <span class="legend-item"><span class="legend-dot" style="background:#00f0ff"></span>2006→2026→2046</span>
      <span class="legend-item"><span class="legend-dot" style="background:#39ff88"></span>Sortie / Prisme</span>
    `;

    const note = document.createElement('div');
    note.className = 'small-note';
    note.textContent = 'WASD/ZQSD/Flèches: bouger · Souris: viser & tirer (maintenir = Tir Chargé)';

    panel.append(title, subtitle, nickRow, nick2Row, charRow, modeRow, toggleRow, seedRow, startBtn, navRow, legend, note);
  }

  showLeaderboard(onBack: () => void) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '32px';
    title.textContent = 'LEADERBOARDS';

    const tabs = document.createElement('div');
    tabs.className = 'lb-tabs';

    const levelSelect = document.createElement('select');
    levelSelect.className = 'neon-input';
    levelSelect.style.minWidth = '220px';
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'TOUS LES NIVEAUX / LIBRE';
    levelSelect.appendChild(allOpt);
    for (const level of LEVELS) {
      const opt = document.createElement('option');
      opt.value = String(level.id);
      opt.textContent = `NIVEAU ${level.id} · ${level.name}`;
      levelSelect.appendChild(opt);
    }

    const table = document.createElement('div');
    table.className = 'lb-table';

    const statusNote = document.createElement('div');
    statusNote.className = 'small-note';

    const tabEls: HTMLElement[] = [];
    let activeKey: LeaderboardCategory = 'score';
    const loadCategory = async (key: LeaderboardCategory) => {
      activeKey = key;
      tabEls.forEach((t) => t.classList.remove('active'));
      const active = tabEls.find((t) => t.dataset.key === key);
      active?.classList.add('active');

      table.innerHTML = '<div class="lb-row empty">Loading…</div>';
      const info = CATEGORY_LABELS.find((c) => c.key === key)!;
      const level = levelSelect.value ? Number(levelSelect.value) : undefined;
      const { rows, usedServer } = await fetchLeaderboard(key, undefined, 10, level);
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

    levelSelect.onchange = () => loadCategory(activeKey);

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

    panel.append(title, levelSelect, tabs, table, statusNote, backBtn);
    loadCategory('score');
  }

  showLevelMap(progress: ProgressState, onSelect: (level: LevelDef) => void, onBack: () => void) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '36px';
    title.textContent = 'CARTE DES NIVEAUX';

    const sectorTabs = document.createElement('div');
    sectorTabs.className = 'lb-tabs';

    const pathContainer = document.createElement('div');
    pathContainer.className = 'level-path';

    const tabEls: HTMLElement[] = [];
    const renderSector = (sectorId: 1 | 2 | 3) => {
      tabEls.forEach((t) => t.classList.remove('active'));
      const active = tabEls.find((t) => t.dataset.sector === String(sectorId));
      active?.classList.add('active');

      pathContainer.innerHTML = '';
      for (const level of levelsBySector(sectorId)) {
        const unlocked = isLevelUnlocked(progress, level.id);
        const lp = progress.levels[level.id];
        const stars = lp?.stars ?? 0;
        const node = document.createElement('div');
        node.className = 'level-node' + (level.isMilestone ? ' milestone' : '') + (unlocked ? '' : ' locked');
        node.innerHTML = `
          <div class="level-node-num">${unlocked ? level.id : '🔒'}</div>
          <div class="level-node-name">${level.name}</div>
          <div class="level-node-mech">${level.mechanicLabel}</div>
          <div class="level-node-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        `;
        if (unlocked) node.onclick = () => onSelect(level);
        pathContainer.appendChild(node);
      }
    };

    for (const sector of SECTORS) {
      const tab = document.createElement('div');
      tab.className = 'lb-tab';
      tab.dataset.sector = String(sector.id);
      tab.textContent = sector.name;
      tab.onclick = () => renderSector(sector.id);
      tabEls.push(tab);
      sectorTabs.appendChild(tab);
    }

    const unlockedCount = LEVELS.filter((l) => isLevelUnlocked(progress, l.id)).length;
    const note = document.createElement('div');
    note.className = 'small-note';
    note.textContent = `${unlockedCount}/${LEVELS.length} niveaux débloqués${progress.unlockAll ? ' · Mode DÉBLOQUÉ TOUT actif' : ''}`;

    const backBtn = document.createElement('button');
    backBtn.className = 'neon-btn secondary';
    backBtn.textContent = 'MENU PRINCIPAL';
    backBtn.onclick = onBack;

    panel.append(title, sectorTabs, pathContainer, note, backBtn);
    renderSector(1);
  }

  showSettings(
    unlockAll: boolean,
    onToggleUnlockAll: (value: boolean) => void,
    skipIntro: boolean,
    onToggleSkipIntro: (value: boolean) => void,
    onBack: () => void,
  ) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '36px';
    title.textContent = 'RÉGLAGES';

    const toggleRow = document.createElement('label');
    toggleRow.className = 'toggle-row';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = unlockAll;
    checkbox.onchange = () => onToggleUnlockAll(checkbox.checked);
    toggleRow.append(checkbox, document.createTextNode('DÉBLOQUER TOUS LES NIVEAUX'));

    const introRow = document.createElement('label');
    introRow.className = 'toggle-row';
    const introCheckbox = document.createElement('input');
    introCheckbox.type = 'checkbox';
    introCheckbox.checked = skipIntro;
    introCheckbox.onchange = () => onToggleSkipIntro(introCheckbox.checked);
    introRow.append(introCheckbox, document.createTextNode('IGNORER L’INTRO AU DÉMARRAGE'));

    const note = document.createElement('div');
    note.className = 'small-note';
    note.textContent = 'Les étoiles et meilleurs scores restent sauvegardés sur cet appareil.';

    const backBtn = document.createElement('button');
    backBtn.className = 'neon-btn secondary';
    backBtn.textContent = 'MENU PRINCIPAL';
    backBtn.onclick = onBack;

    panel.append(title, toggleRow, introRow, note, backBtn);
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

  showLevelResult(
    result: { won: boolean; stats: ScoreSubmission; level: LevelDef; stars: number; justUnlocked: number | null },
    onRetry: () => void,
    onMap: () => void,
    onMenu: () => void,
  ) {
    const panel = this.newPanel();
    const { level, stars, won, stats } = result;

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '34px';
    title.style.color = won ? THEME.colors.success : THEME.colors.danger;
    title.textContent = won ? `NIVEAU ${level.id} RÉUSSI !` : 'ÉCHEC DE LA MISSION';

    const starsRow = document.createElement('div');
    starsRow.style.fontSize = '34px';
    starsRow.style.letterSpacing = '8px';
    starsRow.style.color = THEME.colors.accentTertiary;
    starsRow.style.textShadow = `0 0 12px ${THEME.colors.accentTertiary}`;
    starsRow.textContent = won ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆';

    const summary = document.createElement('div');
    summary.style.textAlign = 'center';
    summary.style.lineHeight = '1.7';
    summary.innerHTML = `
      <div style="font-size:26px;color:${THEME.colors.accentPrimary}">${Math.round(stats.score)} PTS</div>
      <div class="small-note">Portes ${stats.doorsEntered} · Tirs ${stats.shots} · Murs ${stats.wallsDestroyed} · Temps restant ${stats.timeRemaining.toFixed(1)}s</div>
      <div class="small-note">${level.mechanicLabel}</div>
      ${result.justUnlocked ? `<div class="small-note" style="color:${THEME.colors.accentTertiary}">NIVEAU ${result.justUnlocked} DÉBLOQUÉ !</div>` : ''}
    `;

    const statusNote = document.createElement('div');
    statusNote.className = 'small-note';
    statusNote.textContent = 'Saving score…';

    const retryBtn = document.createElement('button');
    retryBtn.className = 'neon-btn';
    retryBtn.textContent = 'REJOUER CE NIVEAU';
    retryBtn.onclick = onRetry;

    const mapBtn = document.createElement('button');
    mapBtn.className = 'neon-btn secondary';
    mapBtn.textContent = 'CARTE DES NIVEAUX';
    mapBtn.onclick = onMap;

    const menuBtn = document.createElement('button');
    menuBtn.className = 'neon-btn secondary';
    menuBtn.textContent = 'MENU PRINCIPAL';
    menuBtn.onclick = onMenu;

    panel.append(title, starsRow, summary, statusNote, retryBtn, mapBtn, menuBtn);

    submitScore(stats).then(({ usedServer }) => {
      statusNote.textContent = usedServer ? 'Score sauvegardé sur le serveur !' : 'Score sauvegardé localement (serveur hors-ligne).';
    });
  }

  showPause(onResume: () => void, onRestart: () => void, onMenu: () => void) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '38px';
    title.textContent = 'PAUSE · GUIDE';

    const guide = document.createElement('div');
    guide.className = 'guide-grid';
    guide.innerHTML = `
      <div class="guide-item"><b style="color:#ff8a00">Murs Orange</b><br>Tire dessus (2 coups, ou 1 sur le Beat) pour créer des raccourcis.</div>
      <div class="guide-item"><b style="color:#00f0ff">Portes 2006 → 2026 → 2046</b><br>Franchis les 3 anneaux dans l'ordre pour déclencher Méga Laser ou Score x2.</div>
      <div class="guide-item"><b style="color:#eafcff">? Invention · $ Pacte · ! Mimic</b><br>? = effet surprise · $ = échange pts/temps · ! = piège ou déplacement de sortie.</div>
      <div class="guide-item"><b style="color:#ffd166">Prisme & Cristaux Phase</b><br>Tire sur le Prisme blanc pour allumer les 3 capteurs et ouvrir la Porte. Les Cristaux changent la phase Cyan/Rose.</div>
    `;

    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'neon-btn';
    resumeBtn.textContent = 'REPRENDRE (ESC)';
    resumeBtn.onclick = onResume;

    const restartBtn = document.createElement('button');
    restartBtn.className = 'neon-btn secondary';
    restartBtn.textContent = 'REJOUER (MÊME SEED)';
    restartBtn.onclick = onRestart;

    const menuBtn = document.createElement('button');
    menuBtn.className = 'neon-btn secondary';
    menuBtn.textContent = 'MENU PRINCIPAL';
    menuBtn.onclick = onMenu;

    panel.append(title, guide, resumeBtn, restartBtn, menuBtn);
  }
}
