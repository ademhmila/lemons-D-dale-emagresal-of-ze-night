import { CHARACTERS, GAME, PLAYER_BOUNDS, PLAYER_COLORS, THEME, type CharacterId } from '../config';
import { CHALLENGE_RULES, clampPlayerCount, enforceChallengeSettings, validateChallengeCompliance } from '../challengeRules';
import { fetchLeaderboard, submitScore } from '../net/api';
import { generateSeed } from '../game/utils';
import { getLevel, LEVELS, SECTORS, type LevelDef, type SectorId } from '../game/levels';
import { LEVEL_MAP_NODES, MAP_WORLD_HEIGHT, MAP_WORLD_WIDTH, levelMapConnections } from '../game/levelMapLayout';
import type { GamePrefs, GraphicsQuality, TouchControlsMode } from '../game/preferences';
import { highestEndlessLevelId, isLevelUnlocked, type ProgressState } from '../game/progress';
import type { PowerDef } from '../game/powers';
import { ARTIFACTS } from '../game/artifacts';
import { loadDiscoveredIds } from '../game/artifactProgress';
import type { GameMode, LeaderboardCategory, MatchModifiers, MatchSettings, ScoreSubmission } from '../types';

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

  showArtifactsGallery(onBack: () => void) {
    const panel = this.newPanel();
    const discovered = new Set(loadDiscoveredIds());

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '32px';
    title.textContent = `GALERIE ARTEFACTS (${discovered.size}/${ARTIFACTS.length})`;

    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent = "Musée des Réussites de l'Humanité · 2006–2046";

    const grid = document.createElement('div');
    grid.className = 'artifact-grid';
    for (const artifact of ARTIFACTS) {
      const card = document.createElement('div');
      const found = discovered.has(artifact.id);
      card.className = found ? 'artifact-card' : 'artifact-card locked';
      card.innerHTML = found
        ? `<div class="artifact-year">${artifact.year}</div><div class="artifact-title">${artifact.title}</div><div class="artifact-lore">${artifact.lore}</div>`
        : `<div class="artifact-year">???</div><div class="artifact-title">VERROUILLÉ</div>`;
      grid.appendChild(card);
    }

    const backBtn = document.createElement('button');
    backBtn.className = 'neon-btn secondary';
    backBtn.style.minWidth = '160px';
    backBtn.textContent = 'RETOUR';
    backBtn.onclick = onBack;

    panel.append(title, subtitle, grid, backBtn);
  }

  showMainMenu(
    onStart: (settings: MatchSettings) => void,
    onLeaderboard: () => void,
    onLevelMap: () => void,
    onSettings: () => void,
    onArtifacts: () => void,
  ) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.textContent = THEME.title;
    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent = THEME.subtitle;

    const savedNick1 = localStorage.getItem('neon-laser-maze:nickname') ?? '';
    const savedCount = clampPlayerCount(Number(localStorage.getItem('neon-laser-maze:playerCount') ?? 1)).value;
    let playerCount = savedCount;
    let strictChallenge = localStorage.getItem('neon-laser-maze:strictChallenge') !== 'false';
    let selectedMode: GameMode = 'classic';
    let timerSeconds: number = CHALLENGE_RULES.defaultTimerSeconds;
    const modifiers: MatchModifiers = { noBots: false, noMalus: false, blackout: false };
    const nicknames: string[] = Array.from({ length: PLAYER_BOUNDS.max }, (_, i) =>
      i === 0 ? savedNick1 : `PLAYER${i + 1}`,
    );

    const modeRow = document.createElement('div');
    modeRow.className = 'mode-row';
    const cards: { mode: GameMode; el: HTMLElement }[] = [];
    for (const info of MODE_INFO) {
      const card = document.createElement('div');
      card.className = 'mode-card' + (info.mode === selectedMode ? ' selected' : '');
      card.innerHTML = `<h3>${info.title}</h3><p>${info.desc}</p>`;
      card.onclick = () => {
        selectedMode = info.mode;
        if (selectedMode === 'survival' && timerSeconds === 90) timerSeconds = 120;
        else if (selectedMode !== 'survival' && timerSeconds === 120) timerSeconds = 90;
        timerInput.value = String(timerSeconds);
        // Picking a non-Classic mode is an explicit choice — it must stick, not get
        // silently reverted back to Classic by syncComplianceUI()'s official-mode lock.
        if (selectedMode !== 'classic' && strictChallenge) {
          strictChallenge = false;
          strictCheck.checked = false;
          localStorage.setItem('neon-laser-maze:strictChallenge', 'false');
        }
        cards.forEach((c) => c.el.classList.toggle('selected', c.mode === selectedMode));
        syncComplianceUI();
      };
      cards.push({ mode: info.mode, el: card });
      modeRow.appendChild(card);
    }

    // --- Lobby Box: 1..10 Players + Challenge Rules ---
    const lobbyBox = document.createElement('div');
    lobbyBox.className = 'lobby-box';

    const stepperRow = document.createElement('div');
    stepperRow.className = 'player-stepper';
    const countLabel = document.createElement('div');
    countLabel.style.fontSize = '12px';
    countLabel.style.letterSpacing = '1px';
    countLabel.innerHTML = `<b>JOUEURS (${PLAYER_BOUNDS.min}–${PLAYER_BOUNDS.max})</b> <span style="opacity:.6">· P1 Clavier+Souris, P2 Flèches, P3–P10 Escouade IA</span>`;

    const controls = document.createElement('div');
    controls.className = 'stepper-controls';
    const minusBtn = document.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'step-btn';
    minusBtn.textContent = '−';
    const countInput = document.createElement('input');
    countInput.type = 'number';
    countInput.className = 'neon-input';
    countInput.min = String(PLAYER_BOUNDS.min);
    countInput.max = String(PLAYER_BOUNDS.max);
    countInput.value = String(playerCount);
    countInput.style.minWidth = '64px';
    countInput.style.width = '64px';
    countInput.style.padding = '6px 8px';
    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'step-btn';
    plusBtn.textContent = '+';
    const countSlider = document.createElement('input');
    countSlider.type = 'range';
    countSlider.min = String(PLAYER_BOUNDS.min);
    countSlider.max = String(PLAYER_BOUNDS.max);
    countSlider.value = String(playerCount);
    countSlider.style.width = '110px';
    controls.append(minusBtn, countInput, plusBtn, countSlider);
    stepperRow.append(countLabel, controls);

    const boundsNote = document.createElement('div');
    boundsNote.className = 'small-note';
    boundsNote.style.color = THEME.colors.wallDestructible;
    boundsNote.style.display = 'none';

    const rosterGrid = document.createElement('div');
    rosterGrid.className = 'roster-grid';

    const renderRoster = () => {
      rosterGrid.innerHTML = '';
      for (let i = 0; i < playerCount; i++) {
        const slot = document.createElement('div');
        slot.className = 'roster-slot';
        slot.style.borderColor = PLAYER_COLORS[i % PLAYER_COLORS.length];
        const tag = document.createElement('span');
        tag.style.color = PLAYER_COLORS[i % PLAYER_COLORS.length];
        tag.style.fontWeight = '700';
        tag.textContent = i < 2 ? `P${i + 1}` : `P${i + 1}·IA`;
        const inp = document.createElement('input');
        inp.maxLength = 20;
        inp.placeholder = `PLAYER${i + 1}`;
        inp.value = nicknames[i];
        inp.oninput = () => {
          nicknames[i] = inp.value;
        };
        slot.append(tag, inp);
        rosterGrid.appendChild(slot);
      }
    };

    const setPlayerCount = (raw: number, explicitAttempt?: string) => {
      const res = clampPlayerCount(raw);
      playerCount = res.value;
      countInput.value = String(playerCount);
      countSlider.value = String(playerCount);
      if (res.clamped) {
        boundsNote.textContent = explicitAttempt ?? res.message ?? `Limité à [${PLAYER_BOUNDS.min}, ${PLAYER_BOUNDS.max}].`;
        boundsNote.style.display = 'block';
      } else {
        boundsNote.style.display = 'none';
      }
      renderRoster();
      syncComplianceUI();
    };

    minusBtn.onclick = () => {
      if (playerCount <= PLAYER_BOUNDS.min) {
        setPlayerCount(playerCount - 1, `Minimum ${PLAYER_BOUNDS.min} joueur requis.`);
      } else {
        setPlayerCount(playerCount - 1);
      }
    };
    plusBtn.onclick = () => {
      if (playerCount >= PLAYER_BOUNDS.max) {
        setPlayerCount(playerCount + 1, `Maximum ${PLAYER_BOUNDS.max} joueurs autorisé.`);
      } else {
        setPlayerCount(playerCount + 1);
      }
    };
    countInput.onchange = () => setPlayerCount(Number(countInput.value));
    countSlider.oninput = () => setPlayerCount(Number(countSlider.value));

    // --- Challenge Rules & Modifiers ---
    const rulesRow = document.createElement('div');
    rulesRow.className = 'rules-row';

    const strictLabel = document.createElement('label');
    strictLabel.className = 'toggle-row';
    const strictCheck = document.createElement('input');
    strictCheck.type = 'checkbox';
    strictCheck.checked = strictChallenge;
    strictLabel.append(strictCheck, document.createTextNode('🔒 MODE DÉFI OFFICIEL (auto-conforme)'));

    const timerWrap = document.createElement('label');
    timerWrap.className = 'toggle-row';
    const timerInput = document.createElement('input');
    timerInput.type = 'number';
    timerInput.className = 'neon-input';
    timerInput.min = '30';
    timerInput.max = '300';
    timerInput.value = String(timerSeconds);
    timerInput.style.minWidth = '66px';
    timerInput.style.width = '66px';
    timerInput.style.padding = '4px 6px';
    timerWrap.append(document.createTextNode('CHRONO (s):'), timerInput);

    const noBotsLabel = document.createElement('label');
    noBotsLabel.className = 'toggle-row';
    const noBotsCheck = document.createElement('input');
    noBotsCheck.type = 'checkbox';
    noBotsLabel.append(noBotsCheck, document.createTextNode('Sans Bots'));

    const noMalusLabel = document.createElement('label');
    noMalusLabel.className = 'toggle-row';
    const noMalusCheck = document.createElement('input');
    noMalusCheck.type = 'checkbox';
    noMalusLabel.append(noMalusCheck, document.createTextNode('Sans Malus'));

    // Purely a visual/lighting variant — never forbidden, never read by validateChallengeCompliance,
    // so it stays available even when "MODE DÉFI OFFICIEL" is on and doesn't affect the compliance box.
    const blackoutLabel = document.createElement('label');
    blackoutLabel.className = 'toggle-row';
    const blackoutCheck = document.createElement('input');
    blackoutCheck.type = 'checkbox';
    blackoutLabel.append(blackoutCheck, document.createTextNode('🔦 BLACKOUT (laser-tag)'));
    blackoutCheck.onchange = () => {
      modifiers.blackout = blackoutCheck.checked;
    };

    rulesRow.append(strictLabel, timerWrap, noBotsLabel, noMalusLabel, blackoutLabel);

    const complianceBox = document.createElement('div');
    complianceBox.className = 'compliance-box ok';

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

    const buildCurrentSettings = (): MatchSettings => {
      const p1Nick = nicknames[0]?.trim() || 'PLAYER1';
      return {
        mode: selectedMode,
        playerCount,
        twoPlayer: playerCount >= 2,
        nickname: p1Nick,
        nickname2: playerCount >= 2 ? (nicknames[1]?.trim() || 'PLAYER2') : undefined,
        nicknames: nicknames.slice(0, playerCount).map((n, i) => n.trim() || `PLAYER${i + 1}`),
        seed: seedInput.value.trim(),
        character: selectedCharacter,
        timerSeconds,
        modifiers: { ...modifiers },
        strictChallenge,
      };
    };

    const startBtn = document.createElement('button');
    startBtn.className = 'neon-btn';
    startBtn.textContent = 'START RUN';

    const applyChallengeFix = () => {
      const fixed = enforceChallengeSettings(buildCurrentSettings());
      selectedMode = fixed.mode;
      timerSeconds = fixed.timerSeconds ?? CHALLENGE_RULES.defaultTimerSeconds;
      modifiers.noBots = false;
      modifiers.noMalus = false;
      playerCount = fixed.playerCount;
      strictChallenge = true;
      strictCheck.checked = true;
      countInput.value = String(playerCount);
      countSlider.value = String(playerCount);
      timerInput.value = String(timerSeconds);
      noBotsCheck.checked = false;
      noMalusCheck.checked = false;
      cards.forEach((c) => c.el.classList.toggle('selected', c.mode === selectedMode));
      renderRoster();
      syncComplianceUI();
    };

    const syncComplianceUI = () => {
      if (strictChallenge) {
        // Lock mandatory challenge controls when Strict Official Challenge Mode is on.
        selectedMode = 'classic';
        cards.forEach((c) => {
          c.el.classList.toggle('selected', c.mode === 'classic');
          c.el.style.opacity = c.mode === 'classic' ? '1' : '0.4';
        });
        modifiers.noBots = false;
        modifiers.noMalus = false;
        noBotsCheck.checked = false;
        noMalusCheck.checked = false;
        noBotsCheck.disabled = true;
        noMalusCheck.disabled = true;
        if (timerSeconds < CHALLENGE_RULES.minTimerSeconds || timerSeconds > CHALLENGE_RULES.maxTimerSeconds) {
          timerSeconds = CHALLENGE_RULES.defaultTimerSeconds;
          timerInput.value = String(timerSeconds);
        }
      } else {
        cards.forEach((c) => {
          c.el.style.opacity = '1';
        });
        noBotsCheck.disabled = false;
        noMalusCheck.disabled = false;
      }

      const report = validateChallengeCompliance(buildCurrentSettings());
      if (report.compliant) {
        complianceBox.className = 'compliance-box ok';
        complianceBox.innerHTML = `<b>✓ CONFORME AU DÉFI</b> — ${CHALLENGE_RULES.title} (${report.normalizedPlayerCount}/${PLAYER_BOUNDS.max} joueurs · Classic · ${timerSeconds}s · Bots & Malus actifs)`;
        startBtn.disabled = false;
        startBtn.textContent = 'START RUN (DÉFI)';
      } else {
        complianceBox.className = 'compliance-box warn';
        complianceBox.innerHTML = `<b>⚠ NON-CONFORME (CUSTOM)</b><br>${report.violations.map((v) => `• ${v}`).join('<br>')}`;
        const fixBtn = document.createElement('button');
        fixBtn.type = 'button';
        fixBtn.className = 'neon-btn secondary';
        fixBtn.style.minWidth = '0';
        fixBtn.style.padding = '4px 10px';
        fixBtn.style.fontSize = '11px';
        fixBtn.style.marginTop = '6px';
        fixBtn.textContent = 'Appliquer Règles Défi';
        fixBtn.onclick = applyChallengeFix;
        complianceBox.appendChild(document.createElement('br'));
        complianceBox.appendChild(fixBtn);
        startBtn.disabled = strictChallenge;
        startBtn.textContent = strictChallenge ? 'BLOQUÉ (NON-CONFORME)' : 'START CUSTOM RUN';
      }
    };

    strictCheck.onchange = () => {
      strictChallenge = strictCheck.checked;
      localStorage.setItem('neon-laser-maze:strictChallenge', String(strictChallenge));
      syncComplianceUI();
    };
    timerInput.onchange = () => {
      const v = Math.max(30, Math.min(300, Math.round(Number(timerInput.value) || GAME.defaultTimer)));
      timerSeconds = v;
      timerInput.value = String(v);
      syncComplianceUI();
    };
    noBotsCheck.onchange = () => {
      modifiers.noBots = noBotsCheck.checked;
      syncComplianceUI();
    };
    noMalusCheck.onchange = () => {
      modifiers.noMalus = noMalusCheck.checked;
      syncComplianceUI();
    };

    lobbyBox.append(stepperRow, boundsNote, rosterGrid, rulesRow, complianceBox);

    startBtn.onclick = () => {
      const current = buildCurrentSettings();
      const report = validateChallengeCompliance(current);
      if (strictChallenge && !report.compliant) {
        syncComplianceUI();
        return;
      }
      localStorage.setItem('neon-laser-maze:nickname', current.nickname);
      localStorage.setItem('neon-laser-maze:character', selectedCharacter);
      localStorage.setItem('neon-laser-maze:playerCount', String(current.playerCount));
      onStart(current);
    };

    renderRoster();
    syncComplianceUI();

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

    const artifactsBtn = document.createElement('button');
    artifactsBtn.className = 'neon-btn secondary';
    artifactsBtn.style.minWidth = '160px';
    artifactsBtn.textContent = `GALERIE ARTEFACTS (${loadDiscoveredIds().length}/${ARTIFACTS.length})`;
    artifactsBtn.onclick = onArtifacts;

    navRow.append(mapBtn, lbBtn, settingsBtn, artifactsBtn);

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

    panel.append(title, subtitle, charRow, modeRow, lobbyBox, seedRow, startBtn, navRow, legend, note);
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
        const pCount = row.playerCount ?? 1;
        const badge = row.compliant === false ? '⚠ CUSTOM' : '✓ DÉFI';
        const line = document.createElement('div');
        line.className = 'lb-row';
        line.innerHTML = `<div>#${i + 1}</div><div>${row.nickname} <span style="opacity:.55;font-size:11px">[${pCount}P · ${badge}]</span></div><div>${info.unit(Number(value) || 0)}</div>`;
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

  /** Prepended before showLevelResult whenever a level clear grants a new power or a character-tier upgrade. */
  showLevelReward(
    reward: { powers: PowerDef[]; tierUp: boolean; character: CharacterId; tier: number },
    onContinue: () => void,
  ) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '36px';
    title.style.color = THEME.colors.accentTertiary;
    title.textContent = 'ÉVOLUTION !';

    const charDef = CHARACTERS.find((c) => c.id === reward.character);

    const card = document.createElement('div');
    card.className = 'winners-card';
    card.style.borderColor = THEME.colors.accentTertiary;
    const powerLines = reward.powers
      .map((p) => `<div style="margin-top:4px"><div style="color:${THEME.colors.success};font-weight:700">🆕 ${p.name}</div><div class="small-note" style="margin-top:2px">${p.description}</div></div>`)
      .join('');
    const tierLine = reward.tierUp
      ? `<div style="margin-top:10px;color:${THEME.colors.accentPrimary};font-weight:700">⬆ ${charDef?.name ?? reward.character} — PALIER ${reward.tier}/3</div>`
      : '';
    card.innerHTML = `${powerLines}${tierLine}`;

    const continueBtn = document.createElement('button');
    continueBtn.className = 'neon-btn';
    continueBtn.style.minWidth = '180px';
    continueBtn.textContent = 'CONTINUER';
    continueBtn.onclick = onContinue;

    panel.append(title, card, continueBtn);
  }

  showLevelMap(progress: ProgressState, onSelect: (level: LevelDef) => void, onBack: () => void) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = 'title';
    title.style.fontSize = '36px';
    title.textContent = 'CARTE DES NIVEAUX';

    const sectorTabs = document.createElement('div');
    sectorTabs.className = 'lb-tabs';

    const viewport = document.createElement('div');
    viewport.className = 'level-map-viewport';

    const world = document.createElement('div');
    world.className = 'level-map-world';
    world.style.width = `${MAP_WORLD_WIDTH}px`;
    world.style.height = `${MAP_WORLD_HEIGHT}px`;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'level-map-lines');
    svg.setAttribute('width', String(MAP_WORLD_WIDTH));
    svg.setAttribute('height', String(MAP_WORLD_HEIGHT));

    const lineEls = new Map<number, SVGLineElement>(); // keyed by the *destination* level id
    for (const [from, to] of levelMapConnections()) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(from.x));
      line.setAttribute('y1', String(from.y));
      line.setAttribute('x2', String(to.x));
      line.setAttribute('y2', String(to.y));
      const unlocked = isLevelUnlocked(progress, to.level.id);
      line.setAttribute('class', 'level-map-line' + (unlocked ? ' unlocked' : ''));
      svg.appendChild(line);
      lineEls.set(to.level.id, line);
    }
    world.appendChild(svg);

    const nodeEls = new Map<number, HTMLElement>();
    for (const { level, x, y } of LEVEL_MAP_NODES) {
      const unlocked = isLevelUnlocked(progress, level.id);
      const lp = progress.levels[level.id];
      const stars = lp?.stars ?? 0;
      const node = document.createElement('div');
      node.className = 'level-node level-map-node' + (level.isMilestone ? ' milestone' : '') + (unlocked ? '' : ' locked');
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.innerHTML = `
        <div class="level-node-num">${unlocked ? level.id : '🔒'}</div>
        <div class="level-node-name">${level.name}</div>
        <div class="level-node-mech">${level.mechanicLabel}</div>
        <div class="level-node-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      `;
      if (unlocked) node.onclick = () => onSelect(level);
      world.appendChild(node);
      nodeEls.set(level.id, node);
    }

    viewport.appendChild(world);

    // --- Pan & zoom ---
    const MIN_SCALE = 0.42;
    const MAX_SCALE = 1.6;
    let scale = 0.75;
    let panX = 0;
    let panY = 0;

    const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const clampPan = () => {
      const vw = viewport.clientWidth || 1;
      const vh = viewport.clientHeight || 1;
      const margin = 160 * scale;
      panX = clampNum(panX, Math.min(0, vw - MAP_WORLD_WIDTH * scale - margin), margin);
      panY = clampNum(panY, Math.min(0, vh - MAP_WORLD_HEIGHT * scale - margin), margin);
    };
    const applyTransform = () => {
      world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    };
    const zoomBy = (factor: number, originX: number, originY: number) => {
      const prevScale = scale;
      scale = clampNum(scale * factor, MIN_SCALE, MAX_SCALE);
      panX = originX - ((originX - panX) / prevScale) * scale;
      panY = originY - ((originY - panY) / prevScale) * scale;
      clampPan();
      applyTransform();
    };

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    viewport.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      viewport.setPointerCapture(e.pointerId);
      viewport.classList.add('dragging');
    });
    viewport.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      panX += e.clientX - lastX;
      panY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      clampPan();
      applyTransform();
    });
    const endDrag = () => {
      dragging = false;
      viewport.classList.remove('dragging');
    };
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointerleave', endDrag);
    viewport.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = viewport.getBoundingClientRect();
        zoomBy(e.deltaY < 0 ? 1.12 : 0.89, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false },
    );

    const zoomControls = document.createElement('div');
    zoomControls.className = 'level-map-zoom';
    const zoomInBtn = document.createElement('button');
    zoomInBtn.className = 'step-btn';
    zoomInBtn.textContent = '+';
    zoomInBtn.onclick = () => zoomBy(1.25, viewport.clientWidth / 2, viewport.clientHeight / 2);
    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.className = 'step-btn';
    zoomOutBtn.textContent = '−';
    zoomOutBtn.onclick = () => zoomBy(0.8, viewport.clientWidth / 2, viewport.clientHeight / 2);
    zoomControls.append(zoomInBtn, zoomOutBtn);

    // --- Sector filter: dims non-matching nodes/lines instead of swapping the view ---
    const tabEls: HTMLElement[] = [];
    let activeSector: SectorId | null = null;
    const applySectorFilter = () => {
      for (const { level } of LEVEL_MAP_NODES) {
        const dim = activeSector !== null && level.sector !== activeSector;
        nodeEls.get(level.id)?.classList.toggle('dimmed', dim);
        lineEls.get(level.id)?.classList.toggle('dimmed', dim);
      }
      tabEls.forEach((t) => t.classList.toggle('active', activeSector !== null && t.dataset.sector === String(activeSector)));
    };
    for (const sector of SECTORS) {
      const tab = document.createElement('div');
      tab.className = 'lb-tab';
      tab.dataset.sector = String(sector.id);
      tab.textContent = sector.name;
      tab.onclick = () => {
        activeSector = activeSector === sector.id ? null : sector.id;
        applySectorFilter();
      };
      tabEls.push(tab);
      sectorTabs.appendChild(tab);
    }

    // --- Endless Mode bar (Niveau 16+ → ∞) ---
    const endlessStart = LEVELS.length + 1;
    const endlessUnlocked = isLevelUnlocked(progress, endlessStart);
    const maxUnlockedEndless = highestEndlessLevelId(progress);
    let selectedEndless = maxUnlockedEndless;

    const endlessRow = document.createElement('div');
    endlessRow.className = 'player-stepper';
    endlessRow.style.justifyContent = 'center';
    endlessRow.style.flexWrap = 'wrap';
    endlessRow.style.gap = '10px';
    endlessRow.style.marginTop = '8px';

    if (endlessUnlocked) {
      const prevInf = document.createElement('button');
      prevInf.className = 'step-btn';
      prevInf.textContent = '−';
      const nextInf = document.createElement('button');
      nextInf.className = 'step-btn';
      nextInf.textContent = '+';
      const playInf = document.createElement('button');
      playInf.className = 'neon-btn';
      playInf.style.padding = '8px 16px';
      playInf.style.fontSize = '13px';

      const syncEndlessLabel = () => {
        const def = getLevel(selectedEndless);
        const stars = progress.levels[selectedEndless]?.stars ?? 0;
        const starsTxt = stars > 0 ? ` ${'★'.repeat(stars)}` : '';
        playInf.textContent = `∞ JOUER NIVEAU ${selectedEndless} · ${def?.name ?? 'INFINI'}${starsTxt}`;
        prevInf.disabled = selectedEndless <= endlessStart;
        nextInf.disabled = !progress.unlockAll && selectedEndless >= maxUnlockedEndless;
      };
      prevInf.onclick = () => {
        if (selectedEndless > endlessStart) {
          selectedEndless--;
          syncEndlessLabel();
        }
      };
      nextInf.onclick = () => {
        const cap = progress.unlockAll ? 9999 : maxUnlockedEndless;
        if (selectedEndless < cap) {
          selectedEndless++;
          syncEndlessLabel();
        }
      };
      playInf.onclick = () => {
        const lvl = getLevel(selectedEndless);
        if (lvl) onSelect(lvl);
      };
      syncEndlessLabel();
      endlessRow.append(prevInf, playInf, nextInf);
    } else {
      const lockBadge = document.createElement('div');
      lockBadge.className = 'small-note';
      lockBadge.style.color = THEME.colors.accentTertiary;
      lockBadge.textContent = `🔒 MODE INFINI (Niv. ${endlessStart}+) — Termine le Niveau ${LEVELS.length} ou active "Débloquer tout" dans Réglages.`;
      endlessRow.appendChild(lockBadge);
    }

    const unlockedCount = LEVELS.filter((l) => isLevelUnlocked(progress, l.id)).length;
    const note = document.createElement('div');
    note.className = 'small-note';
    note.textContent = `${unlockedCount}/${LEVELS.length} niveaux campagne débloqués${progress.unlockAll ? ' · Mode DÉBLOQUÉ TOUT actif' : ''} · Glisser pour déplacer · Molette pour zoomer`;

    const backBtn = document.createElement('button');
    backBtn.className = 'neon-btn secondary';
    backBtn.textContent = 'MENU PRINCIPAL';
    backBtn.onclick = onBack;

    viewport.appendChild(zoomControls);
    panel.append(title, sectorTabs, viewport, endlessRow, note, backBtn);

    // Initial view: fit the world's height to the viewport, centered on the furthest unlocked node.
    requestAnimationFrame(() => {
      const vh = viewport.clientHeight || MAP_WORLD_HEIGHT;
      scale = clampNum(vh / (MAP_WORLD_HEIGHT + 160), MIN_SCALE, MAX_SCALE);
      const furthest = [...LEVEL_MAP_NODES].reverse().find((n) => isLevelUnlocked(progress, n.level.id)) ?? LEVEL_MAP_NODES[0];
      const vw = viewport.clientWidth || MAP_WORLD_WIDTH;
      panX = vw / 2 - furthest.x * scale;
      panY = vh / 2 - furthest.y * scale;
      clampPan();
      applyTransform();
    });
  }

  showSettings(
    unlockAll: boolean,
    onToggleUnlockAll: (value: boolean) => void,
    skipIntro: boolean,
    onToggleSkipIntro: (value: boolean) => void,
    prefs: GamePrefs,
    onUpdatePrefs: (prefs: GamePrefs) => void,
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

    const shakeRow = document.createElement('label');
    shakeRow.className = 'toggle-row';
    const shakeCheck = document.createElement('input');
    shakeCheck.type = 'checkbox';
    shakeCheck.checked = prefs.cameraShake;
    shakeCheck.onchange = () => {
      prefs.cameraShake = shakeCheck.checked;
      onUpdatePrefs({ ...prefs });
    };
    shakeRow.append(shakeCheck, document.createTextNode('VIBRATIONS CAMÉRA (CAMERA SHAKE)'));

    const qualityRow = document.createElement('label');
    qualityRow.className = 'toggle-row';
    const qualitySelect = document.createElement('select');
    qualitySelect.className = 'neon-input';
    qualitySelect.style.minWidth = '170px';
    qualitySelect.style.padding = '6px 10px';
    for (const opt of [
      { value: 'high', label: 'HAUTE (Glow + Shockwaves)' },
      { value: 'medium', label: 'MOYENNE' },
      { value: 'low', label: 'BASSE (Max FPS)' },
    ]) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      if (prefs.graphicsQuality === opt.value) el.selected = true;
      qualitySelect.appendChild(el);
    }
    qualitySelect.onchange = () => {
      prefs.graphicsQuality = qualitySelect.value as GraphicsQuality;
      onUpdatePrefs({ ...prefs });
    };
    qualityRow.append(document.createTextNode('QUALITÉ GRAPHIQUE :'), qualitySelect);

    const touchRow = document.createElement('label');
    touchRow.className = 'toggle-row';
    const touchSelect = document.createElement('select');
    touchSelect.className = 'neon-input';
    touchSelect.style.minWidth = '170px';
    touchSelect.style.padding = '6px 10px';
    for (const opt of [
      { value: 'auto', label: 'AUTO (détection tactile)' },
      { value: 'always', label: 'TOUJOURS AFFICHÉS' },
      { value: 'off', label: 'DÉSACTIVÉS' },
    ]) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      if (prefs.touchControls === opt.value) el.selected = true;
      touchSelect.appendChild(el);
    }
    touchSelect.onchange = () => {
      prefs.touchControls = touchSelect.value as TouchControlsMode;
      onUpdatePrefs({ ...prefs });
    };
    touchRow.append(document.createTextNode('COMMANDES TACTILES :'), touchSelect);

    const note = document.createElement('div');
    note.className = 'small-note';
    note.textContent = 'Les étoiles, réglages et meilleurs scores restent sauvegardés sur cet appareil.';

    const backBtn = document.createElement('button');
    backBtn.className = 'neon-btn secondary';
    backBtn.textContent = 'MENU PRINCIPAL';
    backBtn.onclick = onBack;

    panel.append(title, toggleRow, introRow, shakeRow, qualityRow, touchRow, note, backBtn);
  }

  private rankForRun(won: boolean, score: number, stars?: number): { label: string; color: string } {
    if (!won) return { label: '⏱️ TEMPS ÉCOULÉ', color: THEME.colors.danger };
    if (stars === 3 || score >= 1400) return { label: '🏆 RANG S · LÉGENDE 2046', color: THEME.colors.accentTertiary };
    if (stars === 2 || score >= 850) return { label: '🥇 RANG A · AGENT ÉLITE', color: THEME.colors.success };
    if (stars === 1 || score >= 400) return { label: '🥈 RANG B · EXPLORATEUR', color: THEME.colors.accentPrimary };
    return { label: '🥉 RANG C · SURVIVANT', color: THEME.colors.textDim };
  }

  showGameOver(
    result: {
      won: boolean;
      stats: ScoreSubmission;
      stats2?: ScoreSubmission;
      squad?: { id: string; nickname: string; color: string; score: number; isHuman: boolean }[];
      compliant?: boolean;
    },
    onPlayAgain: () => void,
    onLeaderboard: () => void,
    onMenu: () => void,
    onArtifacts: () => void,
  ) {
    const panel = this.newPanel();

    const title = document.createElement('h1');
    title.className = result.won ? 'title' : 'title flicker-in';
    title.style.fontSize = '38px';
    title.style.color = result.won ? THEME.colors.success : THEME.colors.danger;
    title.textContent = result.won ? 'VICTOIRE !' : "TEMPS ÉCOULÉ";

    const compliantFlag = result.compliant ?? result.stats.compliant ?? true;
    const pCount = result.stats.playerCount ?? result.squad?.length ?? 1;
    const rank = this.rankForRun(result.won, result.stats.score);

    const card = document.createElement('div');
    card.className = result.won ? 'winners-card' : 'winners-card defeat-card flicker-in';
    card.style.borderColor = result.won ? THEME.colors.accentPrimary : THEME.colors.danger;
    const squadLine =
      result.squad && result.squad.length > 1
        ? `<div class="small-note" style="margin-top:4px">${result.squad.map((m) => `<span style="color:${m.color}">${m.nickname}: ${Math.round(m.score)}</span>`).join(' · ')}</div>`
        : '';

    card.innerHTML = `
      <div class="rank-badge" style="color:${rank.color}">${rank.label}</div>
      <div style="font-size:34px;font-weight:800;color:${THEME.colors.accentPrimary}">${Math.round(result.stats.score)} PTS</div>
      <div class="small-note">${pCount}P · ${compliantFlag ? '<span style="color:#39ff88">✓ CONFORME DÉFI</span>' : '<span style="color:#ff8a00">⚠ CUSTOM</span>'} · Seed: ${result.stats.seed ?? '—'}</div>
      <div class="stats-grid">
        <div class="stat-pill"><div class="sp-lbl">TEMPS</div><div class="sp-val">${result.stats.timeRemaining.toFixed(1)}s</div></div>
        <div class="stat-pill"><div class="sp-lbl">PORTES</div><div class="sp-val">${result.stats.doorsEntered}</div></div>
        <div class="stat-pill"><div class="sp-lbl">CLICS/TIRS</div><div class="sp-val">${result.stats.shots}</div></div>
        <div class="stat-pill"><div class="sp-lbl">MURS</div><div class="sp-val">${result.stats.wallsDestroyed}</div></div>
      </div>
      ${squadLine}
    `;

    const statusNote = document.createElement('div');
    statusNote.className = 'small-note';
    statusNote.textContent = 'Sauvegarde du score…';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'neon-btn secondary';
    copyBtn.style.minWidth = '160px';
    copyBtn.textContent = 'COPIER RÉSUMÉ';
    copyBtn.onclick = async () => {
      const lines = [
        `${THEME.title} — ${result.stats.mode.toUpperCase()} (${rank.label}) — Seed ${result.stats.seed ?? '—'}`,
        `Score: ${Math.round(result.stats.score)} | Doors: ${result.stats.doorsEntered} | Shots: ${result.stats.shots} | Walls: ${result.stats.wallsDestroyed} | Time left: ${result.stats.timeRemaining.toFixed(1)}s`,
      ];
      const text = lines.join('\n');
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = 'COPIÉ !';
      } catch {
        copyBtn.textContent = 'ÉCHEC COPIE';
      }
      setTimeout(() => {
        copyBtn.textContent = 'COPIER RÉSUMÉ';
      }, 1500);
    };

    const actions = document.createElement('div');
    actions.className = 'quick-actions';

    const playAgainBtn = document.createElement('button');
    playAgainBtn.className = 'neon-btn';
    playAgainBtn.style.minWidth = '180px';
    playAgainBtn.textContent = 'REJOUER';
    playAgainBtn.onclick = onPlayAgain;

    const lbBtn = document.createElement('button');
    lbBtn.className = 'neon-btn secondary';
    lbBtn.style.minWidth = '160px';
    lbBtn.textContent = 'LEADERBOARDS';
    lbBtn.onclick = onLeaderboard;

    const menuBtn = document.createElement('button');
    menuBtn.className = 'neon-btn secondary';
    menuBtn.style.minWidth = '160px';
    menuBtn.textContent = 'MENU PRINCIPAL';
    menuBtn.onclick = onMenu;

    const artifactsBtn = document.createElement('button');
    artifactsBtn.className = 'neon-btn secondary';
    artifactsBtn.style.minWidth = '160px';
    artifactsBtn.textContent = `GALERIE (${loadDiscoveredIds().length}/${ARTIFACTS.length})`;
    artifactsBtn.onclick = onArtifacts;

    actions.append(playAgainBtn, lbBtn, copyBtn, artifactsBtn, menuBtn);
    panel.append(title, card, statusNote, actions);

    submitScore(result.stats).then(({ usedServer }) => {
      statusNote.textContent = usedServer ? 'Score sauvegardé sur le serveur !' : 'Score sauvegardé localement (serveur hors-ligne).';
    });
    if (result.stats2) submitScore(result.stats2);
  }

  showLevelResult(
    result: { won: boolean; stats: ScoreSubmission; level: LevelDef; stars: number; justUnlocked: number | null; nextLevel: LevelDef | null },
    onNextLevel: (() => void) | null,
    onRetry: () => void,
    onMap: () => void,
    onLeaderboard: () => void,
    onMenu: () => void,
  ) {
    const panel = this.newPanel();
    const { level, stars, won, stats } = result;
    const rank = this.rankForRun(won, stats.score, stars);

    const title = document.createElement('h1');
    title.className = won ? 'title' : 'title flicker-in';
    title.style.fontSize = '34px';
    title.style.color = won ? THEME.colors.success : THEME.colors.danger;
    title.textContent = won ? `NIVEAU ${level.id} RÉUSSI !` : 'ÉCHEC DE LA MISSION';

    const card = document.createElement('div');
    card.className = won ? 'winners-card' : 'winners-card defeat-card flicker-in';
    card.style.borderColor = won ? THEME.colors.accentTertiary : THEME.colors.danger;
    const starsStr = won ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆';
    card.innerHTML = `
      <div class="rank-badge" style="color:${rank.color}">${rank.label}</div>
      <div style="font-size:32px;letter-spacing:8px;color:${THEME.colors.accentTertiary};text-shadow:0 0 12px ${THEME.colors.accentTertiary}">${starsStr}</div>
      <div style="font-size:28px;font-weight:800;color:${THEME.colors.accentPrimary}">${Math.round(stats.score)} PTS</div>
      <div class="small-note">${level.name} · ${level.mechanicLabel}</div>
      ${result.justUnlocked ? `<div class="small-note" style="color:${THEME.colors.success}">🔓 NIVEAU ${result.justUnlocked} DÉBLOQUÉ !</div>` : ''}
      <div class="stats-grid">
        <div class="stat-pill"><div class="sp-lbl">TEMPS</div><div class="sp-val">${stats.timeRemaining.toFixed(1)}s</div></div>
        <div class="stat-pill"><div class="sp-lbl">PORTES</div><div class="sp-val">${stats.doorsEntered}</div></div>
        <div class="stat-pill"><div class="sp-lbl">CLICS/TIRS</div><div class="sp-val">${stats.shots}</div></div>
        <div class="stat-pill"><div class="sp-lbl">MURS</div><div class="sp-val">${stats.wallsDestroyed}</div></div>
      </div>
    `;

    const statusNote = document.createElement('div');
    statusNote.className = 'small-note';
    statusNote.textContent = 'Sauvegarde du score…';

    const actions = document.createElement('div');
    actions.className = 'quick-actions';

    if (won && onNextLevel && result.nextLevel) {
      const nextBtn = document.createElement('button');
      nextBtn.className = 'neon-btn';
      nextBtn.style.minWidth = '200px';
      nextBtn.textContent = `NIVEAU SUIVANT (${result.nextLevel.id}) →`;
      nextBtn.onclick = onNextLevel;
      actions.appendChild(nextBtn);
    }

    const retryBtn = document.createElement('button');
    retryBtn.className = won && onNextLevel ? 'neon-btn secondary' : 'neon-btn';
    retryBtn.style.minWidth = '160px';
    retryBtn.textContent = 'REJOUER';
    retryBtn.onclick = onRetry;

    const mapBtn = document.createElement('button');
    mapBtn.className = 'neon-btn secondary';
    mapBtn.style.minWidth = '160px';
    mapBtn.textContent = 'CARTE NIVEAUX';
    mapBtn.onclick = onMap;

    const lbBtn = document.createElement('button');
    lbBtn.className = 'neon-btn secondary';
    lbBtn.style.minWidth = '160px';
    lbBtn.textContent = 'LEADERBOARDS';
    lbBtn.onclick = onLeaderboard;

    const menuBtn = document.createElement('button');
    menuBtn.className = 'neon-btn secondary';
    menuBtn.style.minWidth = '160px';
    menuBtn.textContent = 'MENU PRINCIPAL';
    menuBtn.onclick = onMenu;

    actions.append(retryBtn, mapBtn, lbBtn, menuBtn);
    panel.append(title, card, statusNote, actions);

    submitScore(stats).then(({ usedServer }) => {
      statusNote.textContent = usedServer ? 'Score sauvegardé sur le serveur !' : 'Score sauvegardé localement (serveur hors-ligne).';
    });
  }

  showPause(onResume: () => void, onRestart: () => void, onMenu: () => void, onShareSpectator?: () => void) {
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

    if (onShareSpectator) {
      const shareBtn = document.createElement('button');
      shareBtn.className = 'neon-btn secondary';
      shareBtn.textContent = '👁️ PARTAGER VUE VISITEUR';
      shareBtn.onclick = () => {
        onShareSpectator();
        shareBtn.textContent = '✓ LIEN COPIÉ !';
        setTimeout(() => {
          shareBtn.textContent = '👁️ PARTAGER VUE VISITEUR';
        }, 1600);
      };
      panel.append(title, guide, resumeBtn, shareBtn, restartBtn, menuBtn);
    } else {
      panel.append(title, guide, resumeBtn, restartBtn, menuBtn);
    }
  }
}
