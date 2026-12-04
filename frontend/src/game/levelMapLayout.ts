import { LEVELS, type LevelDef } from './levels';

/** Hand-placed node positions (world-space px) forming one connected, winding path across all 4 sectors. */
const POSITIONS: Record<number, [number, number]> = {
  1: [110, 460],
  2: [300, 300],
  3: [490, 460],
  4: [680, 300],
  5: [860, 460],
  6: [1040, 300],
  7: [1220, 460],
  8: [1400, 300],
  9: [1580, 460],
  10: [1740, 280],
  11: [1920, 460],
  12: [2100, 300],
  13: [2280, 460],
  14: [2440, 300],
  15: [2600, 400],
};

export const MAP_WORLD_WIDTH = 2760;
export const MAP_WORLD_HEIGHT = 620;

export interface LevelMapNode {
  level: LevelDef;
  x: number;
  y: number;
}

export const LEVEL_MAP_NODES: LevelMapNode[] = LEVELS.map((level) => {
  const [x, y] = POSITIONS[level.id] ?? [100 + level.id * 150, 380];
  return { level, x, y };
});

export function levelMapNode(id: number): LevelMapNode {
  return LEVEL_MAP_NODES.find((n) => n.level.id === id) ?? LEVEL_MAP_NODES[0];
}

/** Consecutive-id pairs — the map's progression is strictly linear, so the path is just id→id+1. */
export function levelMapConnections(): [LevelMapNode, LevelMapNode][] {
  const pairs: [LevelMapNode, LevelMapNode][] = [];
  for (let i = 0; i < LEVEL_MAP_NODES.length - 1; i++) {
    pairs.push([LEVEL_MAP_NODES[i], LEVEL_MAP_NODES[i + 1]]);
  }
  return pairs;
}
