/**
 * Single source of truth for branding/theme. Swap these values to retheme the
 * whole game (e.g. for a national challenge) without touching game logic.
 */
export const THEME = {
  title: 'NEON LASER MAZE',
  subtitle: 'National Challenge Edition',
  colors: {
    background: '#05040a',
    grid: 'rgba(255,255,255,0.035)',
    accentPrimary: '#00f0ff', // cyan
    accentSecondary: '#ff2bd6', // rose/pink
    accentTertiary: '#ffe600', // yellow
    danger: '#ff3860',
    success: '#39ff88',
    wallIndestructible: '#4d5bff',
    wallDestructible: '#ff8a00',
    exit: '#39ff88',
    player1: '#00f0ff',
    player2: '#ff2bd6',
    bot: '#ff3860',
    textPrimary: '#eafcff',
    textDim: 'rgba(234,252,255,0.6)',
  },
};

export const GAME = {
  cellSize: 56,
  mazeCols: 15,
  mazeRows: 11,
  defaultTimer: 90,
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
};

export type DoorEffectType =
  | 'score_plus'
  | 'score_minus'
  | 'invert_points'
  | 'invert_controls'
  | 'triple_laser'
  | 'mega_beam'
  | 'rapid_fire'
  | 'teleport'
  | 'shield'
  | 'speed_boost'
  | 'minimap_radar';

export const DOOR_EFFECTS: { type: DoorEffectType; label: string; duration: number; weight: number }[] = [
  { type: 'score_plus', label: '+250 PTS', duration: 0, weight: 3 },
  { type: 'score_minus', label: '-150 PTS', duration: 0, weight: 2 },
  { type: 'invert_points', label: 'INVERTED PTS', duration: 10, weight: 1 },
  { type: 'invert_controls', label: 'INVERTED CONTROLS', duration: 6, weight: 2 },
  { type: 'triple_laser', label: 'TRIPLE LASER', duration: 12, weight: 2 },
  { type: 'mega_beam', label: 'MEGA BEAM', duration: 10, weight: 1 },
  { type: 'rapid_fire', label: 'RAPID FIRE', duration: 12, weight: 2 },
  { type: 'teleport', label: 'TELEPORT', duration: 0, weight: 2 },
  { type: 'shield', label: 'SHIELD', duration: 14, weight: 1 },
  { type: 'speed_boost', label: 'SPEED BOOST', duration: 10, weight: 2 },
  { type: 'minimap_radar', label: 'RADAR', duration: 20, weight: 1 },
];

export const SEQUENCE_COLORS = ['cyan', 'rose', 'yellow'] as const;
export type SequenceColor = typeof SEQUENCE_COLORS[number];
