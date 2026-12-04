import { GAME, DOOR_EFFECTS, DoorEffectType, SequenceColor, DoorKind, PhaseTag, BeamColor } from '../config';
import type { Rect, Vec2, WallSegment } from '../types';
import { chance, nextId, randInt, randRange, resetRandom, setSeed, weightedChoice } from './utils';

interface Cell {
  visited: boolean;
  walls: { N: boolean; E: boolean; S: boolean; W: boolean };
}

export interface Door {
  id: string;
  pos: Vec2;
  radius: number;
  kind: DoorKind;
  sequenceColor: SequenceColor | null;
  sequenceIndex: number | null; // 0,1,2 for cyan->rose->yellow
  cooldownLeft: number;
  pulsePhase: number;
  /** Seconds until this door morphs its kind — only set for mystery/pact/mimic ("Mutant") doors; null for sequence doors. */
  mutationTimer: number | null;
  /** Seconds remaining for the mutation visual/audio burst, set to a short value right after a mutation. */
  mutationFlashT: number;
}

const MUTANT_KINDS: DoorKind[] = ['mystery', 'pact', 'mimic'];

export interface Prism {
  id: string;
  pos: Vec2;
  radius: number;
}

export interface Sensor {
  id: string;
  pos: Vec2;
  radius: number;
  color: BeamColor;
  gateGroup: string;
  lit: boolean;
}

export interface PhaseCrystal {
  id: string;
  pos: Vec2;
  radius: number;
  phase: 'cyan' | 'magenta';
}

export interface MazeResult {
  cols: number;
  rows: number;
  cellSize: number;
  width: number;
  height: number;
  walls: WallSegment[];
  doors: Door[];
  prisms: Prism[];
  sensors: Sensor[];
  phaseCrystals: PhaseCrystal[];
  spawn: Vec2;
  spawn2: Vec2;
  exit: Vec2;
  botSpawns: Vec2[];
  cellCenters: Vec2[][];
  /** Open-passage neighbor cell-centers for each cell, for bot patrol/pathing. */
  neighbors: Vec2[][][];
}

const DIRS: { key: keyof Cell['walls']; dx: number; dy: number; opp: keyof Cell['walls'] }[] = [
  { key: 'N', dx: 0, dy: -1, opp: 'S' },
  { key: 'E', dx: 1, dy: 0, opp: 'W' },
  { key: 'S', dx: 0, dy: 1, opp: 'N' },
  { key: 'W', dx: -1, dy: 0, opp: 'E' },
];

function carve(cols: number, rows: number): Cell[][] {
  const grid: Cell[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ visited: false, walls: { N: true, E: true, S: true, W: true } })),
  );

  const stack: [number, number][] = [];
  let cx = randInt(0, cols - 1);
  let cy = randInt(0, rows - 1);
  grid[cy][cx].visited = true;
  stack.push([cx, cy]);

  while (stack.length > 0) {
    [cx, cy] = stack[stack.length - 1];
    const neighbors = DIRS.filter(({ dx, dy }) => {
      const nx = cx + dx, ny = cy + dy;
      return nx >= 0 && nx < cols && ny >= 0 && ny < rows && !grid[ny][nx].visited;
    });

    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }

    const dir = neighbors[randInt(0, neighbors.length - 1)];
    const nx = cx + dir.dx, ny = cy + dir.dy;
    grid[cy][cx].walls[dir.key] = false;
    grid[ny][nx].walls[dir.opp] = false;
    grid[ny][nx].visited = true;
    stack.push([nx, ny]);
  }

  return grid;
}

function bfsDistances(grid: Cell[][], start: [number, number]): number[][] {
  const rows = grid.length, cols = grid[0].length;
  const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const queue: [number, number][] = [start];
  dist[start[1]][start[0]] = 0;

  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    const cell = grid[y][x];
    for (const dir of DIRS) {
      if (cell.walls[dir.key]) continue;
      const nx = x + dir.dx, ny = y + dir.dy;
      if (dist[ny][nx] === -1) {
        dist[ny][nx] = dist[y][x] + 1;
        queue.push([nx, ny]);
      }
    }
  }
  return dist;
}

export interface MazeOptions {
  /** Chance an interior carved edge becomes a destructible (shortcut) wall. */
  destructibleChance: number;
  doorKindWeights: { mystery: number; pact: number; mimic: number };
  /** First 3 doors are the Cyan→Rose→Yellow sequence when true. */
  sequenceDoors: boolean;
  phaseShift: boolean;
  prismSensor: boolean;
  botCount: number;
}

export const DEFAULT_MAZE_OPTIONS: MazeOptions = {
  destructibleChance: 0.26,
  doorKindWeights: { mystery: 0.65, pact: 0.19, mimic: 0.16 },
  sequenceDoors: true,
  phaseShift: true,
  prismSensor: true,
  botCount: GAME.botCount,
};

/** @param seed Match Seed — same seed + same dimensions + same options reproduces the same arena. */
export function generateMaze(
  seed: string,
  cols = GAME.mazeCols,
  rows = GAME.mazeRows,
  cellSize = GAME.cellSize,
  options: Partial<MazeOptions> = {},
): MazeResult {
  setSeed(seed);
  try {
    return buildMaze(cols, rows, cellSize, { ...DEFAULT_MAZE_OPTIONS, ...options });
  } finally {
    // Live-match randomness (bot wander, door-effect rolls, chaos ticks) stays
    // naturally random across replays of the same seed.
    resetRandom();
  }
}

function pickDoorKind(weights: MazeOptions['doorKindWeights']): 'mystery' | 'pact' | 'mimic' {
  const total = weights.mystery + weights.pact + weights.mimic;
  const roll = randRange(0, total || 1);
  if (roll < weights.mystery) return 'mystery';
  if (roll < weights.mystery + weights.pact) return 'pact';
  return 'mimic';
}

function buildMaze(cols: number, rows: number, cellSize: number, opts: MazeOptions): MazeResult {
  const grid = carve(cols, rows);
  const width = cols * cellSize;
  const height = rows * cellSize;

  const cellCenters: Vec2[][] = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => ({
      x: x * cellSize + cellSize / 2,
      y: y * cellSize + cellSize / 2,
    })),
  );

  // Spawn near a corner; exit is the farthest reachable cell (BFS).
  const spawnCell: [number, number] = [0, 0];
  const dist = bfsDistances(grid, spawnCell);
  let farthest: [number, number] = [cols - 1, rows - 1];
  let best = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (dist[y][x] > best) {
        best = dist[y][x];
        farthest = [x, y];
      }
    }
  }

  const spawn = cellCenters[0][0];
  const spawn2 = cellCenters[0][Math.min(1, cols - 1)];
  const exit = cellCenters[farthest[1]][farthest[0]];

  // --- Walls ---
  // Build walls from two sources: (a) border perimeter, always indestructible,
  // (b) interior edges that the carver left standing, randomly split between
  // destructible (shortcut) and indestructible (ricochet) walls. A handful of
  // the interior indestructible walls are then repurposed below as Phase-Shift
  // walls or Gates.
  const walls: WallSegment[] = [];
  const interiorIndestructible: WallSegment[] = [];
  const thickness = 8;

  const pushWall = (
    x: number, y: number, w: number, h: number, orientation: 'h' | 'v',
    kind: 'destructible' | 'indestructible', interior: boolean,
  ) => {
    const maxHp = kind === 'destructible' ? GAME.destructibleWallHp : Infinity;
    const wall: WallSegment = {
      id: nextId('wall'), x, y, w, h, orientation, kind, hp: maxHp, maxHp, destroyed: false,
      phaseTag: null, gateGroup: null,
    };
    walls.push(wall);
    if (interior && kind === 'indestructible') interiorIndestructible.push(wall);
  };

  // Perimeter (indestructible, defines the arena bounds).
  pushWall(-thickness / 2, -thickness / 2, width + thickness, thickness, 'h', 'indestructible', false); // top
  pushWall(-thickness / 2, height - thickness / 2, width + thickness, thickness, 'h', 'indestructible', false); // bottom
  pushWall(-thickness / 2, -thickness / 2, thickness, height + thickness, 'v', 'indestructible', false); // left
  pushWall(width - thickness / 2, -thickness / 2, thickness, height + thickness, 'v', 'indestructible', false); // right

  // Interior edges still "walled" by the carver.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = grid[y][x];
      const center = cellCenters[y][x];

      if (cell.walls.E && x < cols - 1) {
        const kind = chance(opts.destructibleChance) ? 'destructible' : 'indestructible';
        pushWall(center.x + cellSize / 2 - thickness / 2, center.y - cellSize / 2, thickness, cellSize, 'v', kind, true);
      }
      if (cell.walls.S && y < rows - 1) {
        const kind = chance(opts.destructibleChance) ? 'destructible' : 'indestructible';
        pushWall(center.x - cellSize / 2, center.y + cellSize / 2 - thickness / 2, cellSize, thickness, 'h', kind, true);
      }
    }
  }

  // Phase-Shift walls: a subset of interior indestructible walls become
  // phase-gated. A wall tagged 'cyan' is solid while the active phase is
  // cyan and passable while it's magenta (and vice-versa). Baseline
  // connectivity already comes from the carved spanning tree, so this only
  // ever *adds* situational shortcuts — it never blocks the exit.
  if (opts.phaseShift) {
    for (const wall of interiorIndestructible) {
      if (chance(0.16)) {
        wall.phaseTag = chance(0.5) ? 'cyan' : 'magenta';
      }
    }
  }

  // --- Occupied-cell bookkeeping for doors/prisms/sensors/crystals/bots ---
  const occupied = new Set<string>();
  const key = (c: [number, number]) => `${c[0]},${c[1]}`;
  occupied.add(key([0, 0]));
  occupied.add(key([Math.min(1, cols - 1), 0]));
  occupied.add(key(farthest));

  const candidates: [number, number][] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!occupied.has(key([x, y])) && dist[y][x] > 2) candidates.push([x, y]);
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const takeCell = (): [number, number] | null => {
    while (candidates.length > 0) {
      const c = candidates.shift()!;
      if (occupied.has(key(c))) continue;
      occupied.add(key(c));
      return c;
    }
    return null;
  };

  // --- Doors --- (sequence x3 when enabled, then a mix of mystery / pact / mimic)
  const doorCount = Math.min(candidates.length, Math.round((cols * rows) / 14) + 6);
  const doors: Door[] = [];
  for (let idx = 0; idx < doorCount; idx++) {
    const c = takeCell();
    if (!c) break;
    const pos = cellCenters[c[1]][c[0]];
    const kind: DoorKind = opts.sequenceDoors && idx < 3 ? 'sequence' : pickDoorKind(opts.doorKindWeights);
    doors.push({
      id: nextId('door'),
      pos: { ...pos },
      radius: GAME.doorRadius,
      kind,
      sequenceColor: kind === 'sequence' ? (['cyan', 'rose', 'yellow'] as const)[idx] : null,
      sequenceIndex: kind === 'sequence' ? idx : null,
      cooldownLeft: 0,
      pulsePhase: randRange(0, Math.PI * 2),
      mutationTimer: MUTANT_KINDS.includes(kind) ? randRange(12, 15) : null,
      mutationFlashT: 0,
    });
  }

  // --- Prism + color sensors + gate ---
  // One prism splits an incoming laser into cyan/magenta/yellow beams; light
  // all three matching sensors to pop open the gate wall(s).
  const prisms: Prism[] = [];
  const sensors: Sensor[] = [];
  const prismCell = opts.prismSensor ? takeCell() : null;
  if (prismCell) {
    prisms.push({ id: nextId('prism'), pos: { ...cellCenters[prismCell[1]][prismCell[0]] }, radius: GAME.prismRadius });
    const gateGroup = 'gate_1';
    const colors: BeamColor[] = ['cyan', 'magenta', 'yellow'];
    for (const color of colors) {
      const c = takeCell();
      if (!c) break;
      sensors.push({
        id: nextId('sensor'), pos: { ...cellCenters[c[1]][c[0]] }, radius: GAME.sensorRadius,
        color, gateGroup, lit: false,
      });
    }
    // Repurpose up to 2 interior indestructible walls (not already phase-tagged)
    // as the gate this sensor trio controls.
    const gateCandidates = interiorIndestructible.filter((w) => !w.phaseTag);
    for (let i = gateCandidates.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [gateCandidates[i], gateCandidates[j]] = [gateCandidates[j], gateCandidates[i]];
    }
    for (const wall of gateCandidates.slice(0, 2)) {
      wall.kind = 'gate';
      wall.gateGroup = gateGroup;
    }
  }

  // --- Phase crystals --- one per phase, flips the active phase on contact.
  const phaseCrystals: PhaseCrystal[] = [];
  if (opts.phaseShift) {
    (['cyan', 'magenta'] as const).forEach((phase) => {
      const c = takeCell();
      if (c) phaseCrystals.push({ id: nextId('crystal'), pos: { ...cellCenters[c[1]][c[0]] }, radius: 16, phase });
    });
  }

  // --- Bot spawns ---
  const botCount = Math.max(0, opts.botCount);
  const botCandidates = candidates.filter((c) => !occupied.has(key(c)) && dist[c[1]][c[0]] > 4);
  const chosenBotCells: [number, number][] = [];
  for (const c of botCandidates) {
    if (chosenBotCells.length >= botCount) break;
    if (occupied.has(key(c))) continue;
    occupied.add(key(c));
    chosenBotCells.push(c);
  }
  while (chosenBotCells.length < botCount) {
    const c = takeCell();
    if (!c) break;
    chosenBotCells.push(c);
  }
  const botSpawns = chosenBotCells.map((c) => ({ ...cellCenters[c[1]][c[0]] }));

  const neighbors: Vec2[][][] = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => {
      const cell = grid[y][x];
      const list: Vec2[] = [];
      for (const dir of DIRS) {
        if (cell.walls[dir.key]) continue;
        const nx = x + dir.dx, ny = y + dir.dy;
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) list.push(cellCenters[ny][nx]);
      }
      return list;
    }),
  );

  return {
    cols, rows, cellSize, width, height, walls, doors, prisms, sensors, phaseCrystals,
    spawn, spawn2, exit, botSpawns, cellCenters, neighbors,
  };
}

export function rollDoorEffect(
  weightOverrides?: Partial<Record<DoorEffectType, number>>,
): { type: DoorEffectType; label: string; duration: number } {
  const picked = weightedChoice(
    DOOR_EFFECTS.map((e) => ({ value: e, weight: e.weight * (weightOverrides?.[e.type] ?? 1) })),
  );
  return { type: picked.type, label: picked.label, duration: picked.duration };
}

/** Picks a random mutant door kind different from `current`, for Mutating Doors. */
export function pickMutatedKind(current: DoorKind): DoorKind {
  const choices = MUTANT_KINDS.filter((k) => k !== current);
  return choices[randInt(0, choices.length - 1)];
}

export function wallRect(w: WallSegment): Rect {
  return { x: w.x, y: w.y, w: w.w, h: w.h };
}

/** Walls currently solid, given the active Phase-Shift dimension. */
export function activeWalls(walls: WallSegment[], phase: PhaseTag): WallSegment[] {
  return walls.filter((w) => !w.destroyed && (!w.phaseTag || w.phaseTag === phase));
}
