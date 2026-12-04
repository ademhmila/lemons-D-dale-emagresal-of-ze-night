import type { DoorEffectType } from '../config';
import type { GameMode } from '../types';

export type MechanicSpotlight =
  | 'entry'
  | 'ricochet'
  | 'sequence'
  | 'inverted'
  | 'phase'
  | 'prism'
  | 'echo'
  | 'bots'
  | 'beat'
  | 'final';

export type SectorId = 1 | 2 | 3 | 4;

export interface SectorDef {
  id: SectorId;
  name: string;
}

export const SECTORS: SectorDef[] = [
  { id: 1, name: 'SECTEUR 01 · CORE & RICOCHET' },
  { id: 2, name: 'SECTEUR 02 · DIMENSIONS & ECHOES' },
  { id: 3, name: 'SECTEUR 03 · BOTS, BEAT & FINAL CORE' },
  { id: 4, name: 'SECTEUR 04 · HORIZON INFINI 2046' },
];

export interface LevelDef {
  id: number;
  sector: SectorId;
  name: string;
  mechanic: MechanicSpotlight;
  mechanicLabel: string;
  mode: GameMode;
  isMilestone: boolean;
  seed: string;
  cols: number;
  rows: number;
  timer: number;
  destructibleChance: number;
  doorKindWeights: { mystery: number; pact: number; mimic: number };
  sequenceDoors: boolean;
  phaseShift: boolean;
  prismSensor: boolean;
  botCount: number;
  botSpeedMult: number;
  beatBpmMult: number;
  /** Optional Laser-Tag darkness mode for spotlight challenge levels. */
  blackout?: boolean;
  effectWeightOverrides?: Partial<Record<DoorEffectType, number>>;
  /** Ascending score cutoffs for 1/2/3 stars on a win. */
  starThresholds: [number, number, number];
}

export const LEVELS: LevelDef[] = [
  {
    id: 1, sector: 1, name: 'PREMIERS PAS', mechanic: 'entry', mechanicLabel: 'Entrée & raccourcis',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-01',
    cols: 10, rows: 7, timer: 75,
    destructibleChance: 0.42, doorKindWeights: { mystery: 1, pact: 0, mimic: 0 },
    sequenceDoors: false, phaseShift: false, prismSensor: false,
    botCount: 0, botSpeedMult: 1, beatBpmMult: 1,
    starThresholds: [150, 350, 600],
  },
  {
    id: 2, sector: 1, name: 'MUR DE MIROIRS', mechanic: 'ricochet', mechanicLabel: 'Ricochets & cloisons',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-02',
    cols: 11, rows: 8, timer: 80,
    destructibleChance: 0.14, doorKindWeights: { mystery: 0.8, pact: 0.2, mimic: 0 },
    sequenceDoors: false, phaseShift: false, prismSensor: false,
    botCount: 1, botSpeedMult: 1, beatBpmMult: 1,
    starThresholds: [180, 400, 650],
  },
  {
    id: 3, sector: 1, name: 'TRIPLE PORTAIL', mechanic: 'sequence', mechanicLabel: 'Séquence de couleurs',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-03',
    cols: 12, rows: 8, timer: 85,
    destructibleChance: 0.26, doorKindWeights: { mystery: 0.6, pact: 0.2, mimic: 0.2 },
    sequenceDoors: true, phaseShift: false, prismSensor: false,
    botCount: 1, botSpeedMult: 1, beatBpmMult: 1,
    starThresholds: [220, 450, 720],
  },
  {
    id: 4, sector: 1, name: 'PARADOXE', mechanic: 'inverted', mechanicLabel: 'États inversés',
    mode: 'classic', isMilestone: true, seed: 'LEVEL-04',
    cols: 12, rows: 9, timer: 85,
    destructibleChance: 0.26, doorKindWeights: { mystery: 0.45, pact: 0.2, mimic: 0.35 },
    sequenceDoors: true, phaseShift: false, prismSensor: false,
    botCount: 2, botSpeedMult: 1, beatBpmMult: 1,
    effectWeightOverrides: { invert_controls: 3, invert_points: 3 },
    starThresholds: [260, 500, 780],
  },
  {
    id: 5, sector: 2, name: 'DEUX DIMENSIONS', mechanic: 'phase', mechanicLabel: 'Phase-Shift Cyan/Magenta',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-05',
    cols: 13, rows: 9, timer: 90,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.6, pact: 0.2, mimic: 0.2 },
    sequenceDoors: true, phaseShift: true, prismSensor: false,
    botCount: 2, botSpeedMult: 1, beatBpmMult: 1,
    starThresholds: [280, 520, 800],
  },
  {
    id: 6, sector: 2, name: 'LUMIÈRE BRISÉE', mechanic: 'prism', mechanicLabel: 'Prismes & capteurs',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-06',
    cols: 13, rows: 9, timer: 90,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.6, pact: 0.2, mimic: 0.2 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 2, botSpeedMult: 1, beatBpmMult: 1,
    starThresholds: [300, 540, 820],
  },
  {
    id: 7, sector: 2, name: 'ÉCHO TEMPOREL', mechanic: 'echo', mechanicLabel: 'Clone Time-Echo',
    mode: 'classic', isMilestone: true, seed: 'LEVEL-07',
    cols: 14, rows: 10, timer: 95,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.55, pact: 0.2, mimic: 0.25 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 3, botSpeedMult: 1, beatBpmMult: 1,
    effectWeightOverrides: { time_echo: 4 },
    starThresholds: [320, 560, 850],
  },
  {
    id: 8, sector: 3, name: 'ESSAIM DE DRONES', mechanic: 'bots', mechanicLabel: 'Bots gardiens en nombre',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-08',
    cols: 14, rows: 10, timer: 95,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.55, pact: 0.2, mimic: 0.25 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 5, botSpeedMult: 1.3, beatBpmMult: 1,
    starThresholds: [340, 580, 880],
  },
  {
    id: 9, sector: 3, name: 'PULSATION', mechanic: 'beat', mechanicLabel: 'Pulsation synchronisée',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-09',
    cols: 14, rows: 10, timer: 95,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.55, pact: 0.2, mimic: 0.25 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 4, botSpeedMult: 1.15, beatBpmMult: 1.3,
    starThresholds: [360, 600, 900],
  },
  {
    id: 10, sector: 3, name: 'CŒUR FINAL 2046', mechanic: 'final', mechanicLabel: 'Noyau final · Chaos total',
    mode: 'chaos', isMilestone: true, seed: 'LEVEL-10',
    cols: 15, rows: 11, timer: 100,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.5, pact: 0.2, mimic: 0.3 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 6, botSpeedMult: 1.4, beatBpmMult: 1.35,
    starThresholds: [420, 700, 1050],
  },
  {
    id: 11, sector: 4, name: 'SURCHARGE NÉON', mechanic: 'sequence', mechanicLabel: 'Raccourcis & arsenal turbo',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-11',
    cols: 14, rows: 10, timer: 95,
    destructibleChance: 0.36, doorKindWeights: { mystery: 0.55, pact: 0.25, mimic: 0.2 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 4, botSpeedMult: 1.25, beatBpmMult: 1.15,
    effectWeightOverrides: { triple_laser: 3, rapid_fire: 3, mega_beam: 2 },
    starThresholds: [400, 680, 1000],
  },
  {
    id: 12, sector: 4, name: 'NUIT LASER-TAG', mechanic: 'bots', mechanicLabel: 'Blackout · Projecteur 3D',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-12',
    cols: 14, rows: 10, timer: 95,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.5, pact: 0.2, mimic: 0.3 },
    sequenceDoors: true, phaseShift: true, prismSensor: false,
    botCount: 4, botSpeedMult: 1.2, beatBpmMult: 1.1,
    blackout: true,
    starThresholds: [400, 680, 1020],
  },
  {
    id: 13, sector: 4, name: 'LABYRINTHE MIROIR', mechanic: 'ricochet', mechanicLabel: 'Ricochets & prismes tactiques',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-13',
    cols: 15, rows: 11, timer: 100,
    destructibleChance: 0.12, doorKindWeights: { mystery: 0.5, pact: 0.25, mimic: 0.25 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 5, botSpeedMult: 1.3, beatBpmMult: 1.2,
    starThresholds: [440, 740, 1080],
  },
  {
    id: 14, sector: 4, name: 'SINGULARITÉ', mechanic: 'echo', mechanicLabel: 'Téléport & échos temporels',
    mode: 'classic', isMilestone: false, seed: 'LEVEL-14',
    cols: 15, rows: 11, timer: 105,
    destructibleChance: 0.25, doorKindWeights: { mystery: 0.45, pact: 0.25, mimic: 0.3 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 6, botSpeedMult: 1.35, beatBpmMult: 1.35,
    effectWeightOverrides: { time_echo: 4, teleport: 4, invert_controls: 2 },
    starThresholds: [460, 780, 1140],
  },
  {
    id: 15, sector: 4, name: 'CITADELLE INFINIE', mechanic: 'final', mechanicLabel: 'Maître du Dédale · Chaos 2046',
    mode: 'chaos', isMilestone: true, seed: 'LEVEL-15',
    cols: 16, rows: 12, timer: 110,
    destructibleChance: 0.24, doorKindWeights: { mystery: 0.5, pact: 0.2, mimic: 0.3 },
    sequenceDoors: true, phaseShift: true, prismSensor: true,
    botCount: 6, botSpeedMult: 1.45, beatBpmMult: 1.4,
    starThresholds: [500, 840, 1220],
  },
];

export function isEndlessLevel(id: number): boolean {
  return id > LEVELS.length;
}

const ENDLESS_THEMES: {
  title: string;
  mechanic: MechanicSpotlight;
  label: string;
  destructibleChance: number;
  blackout: boolean;
}[] = [
  { title: 'VORTEX NÉON', mechanic: 'phase', label: 'Infini · Phase-Shift & Prismes', destructibleChance: 0.24, blackout: false },
  { title: 'OMBRE LASER', mechanic: 'bots', label: 'Infini · Blackout Laser-Tag', destructibleChance: 0.22, blackout: true },
  { title: 'PRISME INFINI', mechanic: 'ricochet', label: 'Infini · Ricochets & Séquences', destructibleChance: 0.14, blackout: false },
  { title: 'PARADOXE CHAOS', mechanic: 'final', label: 'Infini · Chaos & Échos Temporels', destructibleChance: 0.28, blackout: false },
];

/** Deterministically generates scaled procedural levels for id >= LEVELS.length + 1 (∞ mode). */
export function generateEndlessLevel(id: number): LevelDef {
  const depth = Math.max(1, id - LEVELS.length);
  const theme = ENDLESS_THEMES[(depth - 1) % ENDLESS_THEMES.length];
  const isChaos = depth % 4 === 0;
  return {
    id,
    sector: 4,
    name: `${theme.title} #${depth}`,
    mechanic: theme.mechanic,
    mechanicLabel: isChaos ? `${theme.label} · Chaos` : theme.label,
    mode: isChaos ? 'chaos' : 'classic',
    isMilestone: false,
    seed: `INF-${String(id).padStart(3, '0')}`,
    cols: Math.min(16, 14 + Math.floor((depth - 1) / 3)),
    rows: Math.min(12, 10 + Math.floor((depth - 1) / 3)),
    timer: Math.min(115, 95 + (depth % 4) * 5),
    destructibleChance: theme.destructibleChance,
    doorKindWeights: { mystery: 0.5, pact: 0.25, mimic: 0.25 },
    sequenceDoors: true,
    phaseShift: true,
    prismSensor: true,
    botCount: Math.min(10, 4 + Math.floor(depth / 2)),
    botSpeedMult: Number(Math.min(1.75, 1.25 + depth * 0.05).toFixed(2)),
    beatBpmMult: Number(Math.min(1.55, 1.15 + depth * 0.03).toFixed(2)),
    blackout: theme.blackout,
    starThresholds: [400 + depth * 30, 680 + depth * 40, 1020 + depth * 50],
  };
}

export function levelsBySector(sector: SectorId): LevelDef[] {
  return LEVELS.filter((l) => l.sector === sector).sort((a, b) => a.id - b.id);
}

export function getLevel(id: number): LevelDef | undefined {
  if (!Number.isInteger(id) || id < 1) return undefined;
  return LEVELS.find((l) => l.id === id) ?? generateEndlessLevel(id);
}
