export type PowerId = 'dash';

export interface PowerDef {
  id: PowerId;
  name: string;
  description: string;
  /** The level whose clear grants this power. */
  unlocksAtLevelId: number;
}

export const POWERS: PowerDef[] = [
  {
    id: 'dash',
    name: 'DASH TEMPOREL',
    description: 'Propulsion instantanée dans la direction de déplacement (MAJ).',
    unlocksAtLevelId: 3,
  },
];

export function powersUnlockedByLevel(levelId: number): PowerDef[] {
  return POWERS.filter((p) => p.unlocksAtLevelId === levelId);
}
