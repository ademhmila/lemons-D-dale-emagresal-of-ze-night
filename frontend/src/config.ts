/**
 * Single source of truth for branding/theme. Swap these values to retheme the
 * whole game (e.g. for a national challenge) without touching game logic.
 */
export const THEME = {
  title: 'DÉDALE DU MUSÉE 2046',
  subtitle: "Musée des Réussites de l'Humanité · 20e Édition",
  colors: {
    background: '#060814',
    grid: 'rgba(255,255,255,0.035)',
    accentPrimary: '#00f0ff', // cyan futur 2046
    accentSecondary: '#ff2bd6', // magenta temporel
    accentTertiary: '#ffd166', // or du musée (20e édition)
    danger: '#ff3860',
    success: '#39ff88',
    wallIndestructible: '#3e54ff',
    wallDestructible: '#ff8a00',
    gate: '#ffffff',
    exit: '#39ff88',
    player1: '#00f0ff',
    player2: '#ff2bd6',
    bot: '#ff3860',
    ghost: '#c9b6ff',
    pact: '#ffd166',
    mimic: '#b26bff',
    phaseCyan: '#00f0ff',
    phaseMagenta: '#ff2bd6',
    textPrimary: '#eafcff',
    textDim: 'rgba(234,252,255,0.6)',
  },
};

export type CharacterId = 'explorateur' | 'surfeur' | 'dev404' | 'conservateur';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  badge: string;
  tag: string;
  color: string;
  accent: string;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'explorateur',
    name: 'EXPLORATEUR 2046',
    badge: '🧭',
    tag: 'Visière holo · Sujet 2018',
    color: '#00f0ff',
    accent: '#9cfbff',
  },
  {
    id: 'surfeur',
    name: 'SURFEUR SPATIAL',
    badge: '🏄',
    tag: 'Ondes plasma · Sujet 2020',
    color: '#ff2bd6',
    accent: '#ffa6ef',
  },
  {
    id: 'dev404',
    name: 'DEV-404',
    badge: '💻',
    tag: 'Mode Nuit de l’Info · >_',
    color: '#39ff88',
    accent: '#b4ffd3',
  },
  {
    id: 'conservateur',
    name: 'CONSERVATEUR CYBER',
    badge: '🛡️',
    tag: 'Armure Or · Double canon',
    color: '#ffd166',
    accent: '#fff0b8',
  },
];

export const PLAYER_BOUNDS = {
  min: 1,
  max: 10,
} as const;

export const PLAYER_COLORS = [
  '#00f0ff', // P1 cyan
  '#ff2bd6', // P2 magenta
  '#39ff88', // P3 emerald
  '#ffd166', // P4 gold
  '#ff8a00', // P5 orange
  '#a78bfa', // P6 violet
  '#38bdf8', // P7 sky
  '#fb7185', // P8 coral
  '#a3e635', // P9 lime
  '#f472b6', // P10 rose
] as const;

export const GAME = {
  cellSize: 56,
  mazeCols: 15,
  mazeRows: 11,
  defaultTimer: 90,
  minPlayers: PLAYER_BOUNDS.min,
  maxPlayers: PLAYER_BOUNDS.max,
  playerRadius: 14,
  playerSpeed: 220, // px/s
  laserSpeed: 620,
  laserRadius: 4,
  laserLifetime: 2.6, // seconds before despawning
  fireCooldown: 0.16, // seconds between shots (base)
  destructibleWallHp: 2,
  doorRadius: 26,
  doorCooldown: 0.6, // seconds of immunity after triggering a door
  botCount: 3,
  botSpeed: 120,
  botFireCooldown: 1.4,
  botDetectRadius: 260,
  chaosEffectInterval: 10, // seconds, for Chaos mode
  timeBonusPerSecond: 12,

  // --- Signature mechanics ---
  prismRadius: 20,
  sensorRadius: 18,
  sensorLitHoldTime: 999, // effectively permanent once lit, for the run
  beamSpreadAngle: 0.5, // radians between the 3 split beams
  timeEchoRecordSeconds: 4,
  timeEchoPlaybackSeconds: 4,
  beatBpm: 128,
  perfectBeatWindow: 0.1, // seconds either side of the beat tick
  chargeShotMaxTime: 0.9, // seconds held to reach full charge
  chargeShotMinDamage: 1,
  chargeShotMaxDamage: 999,
  pactScoreRange: [120, 320] as [number, number],
  pactTimeRange: [6, 14] as [number, number],
  attractBotCount: 3,

  // --- Dash power (unlocked on clearing level 3, see game/powers.ts) ---
  dashSpeed: 760,
  dashDuration: 0.16,
  dashCooldown: 2.2,
};

export type DoorEffectType =
  | 'score_plus'
  | 'score_minus'
  | 'invert_points'
  | 'invert_controls'
  | 'triple_laser'
  | 'mega_beam'
  | 'rapid_fire'
  | 'charge_shot'
  | 'teleport'
  | 'shield'
  | 'speed_boost'
  | 'minimap_radar'
  | 'time_echo';

export const DOOR_EFFECTS: { type: DoorEffectType; label: string; duration: number; weight: number }[] = [
  { type: 'score_plus', label: 'ARTEFACT +250 PTS', duration: 0, weight: 3 },
  { type: 'score_minus', label: 'ALARME -150 PTS', duration: 0, weight: 2 },
  { type: 'invert_points', label: 'POINTS INVERSÉS', duration: 10, weight: 1 },
  { type: 'invert_controls', label: 'PARADOXE TEMPOREL', duration: 6, weight: 2 },
  { type: 'triple_laser', label: 'TRIPLE RAYON', duration: 12, weight: 2 },
  { type: 'mega_beam', label: 'MÉGA FAISCEAU', duration: 10, weight: 1 },
  { type: 'rapid_fire', label: 'CADENCE TURBO', duration: 12, weight: 2 },
  { type: 'charge_shot', label: 'TIR CHARGÉ', duration: 14, weight: 2 },
  { type: 'teleport', label: 'TÉLÉPORTEUR 2046', duration: 0, weight: 2 },
  { type: 'shield', label: 'CHAMP DE FORCE', duration: 14, weight: 1 },
  { type: 'speed_boost', label: 'PROPULSEUR', duration: 10, weight: 2 },
  { type: 'minimap_radar', label: 'RADAR MUSÉE', duration: 20, weight: 1 },
  { type: 'time_echo', label: 'HOLOGRAMME ECHO', duration: 0, weight: 1 },
];

export const SEQUENCE_COLORS = ['cyan', 'rose', 'yellow'] as const;
export type SequenceColor = typeof SEQUENCE_COLORS[number];

export type DoorKind = 'mystery' | 'sequence' | 'pact' | 'mimic';

export type PhaseTag = 'cyan' | 'magenta' | null;

export const BEAM_COLORS = {
  cyan: THEME.colors.accentPrimary,
  magenta: THEME.colors.accentSecondary,
  yellow: THEME.colors.accentTertiary,
} as const;
export type BeamColor = keyof typeof BEAM_COLORS;
