import { GAME, DOOR_EFFECTS, DoorEffectType, SequenceColor } from '../config';
import type { Rect, Vec2, WallSegment } from '../types';
import { nextId, randInt, weightedChoice } from './utils';

interface Cell {
  visited: boolean;
  walls: { N: boolean; E: boolean; S: boolean; W: boolean };
}

export interface Door {
  id: string;
  pos: Vec2;
  radius: number;
  mystery: boolean;
  sequenceColor: SequenceColor | null;
  sequenceIndex: number | null; // 0,1,2 for cyan->rose->yellow
  triggered: boolean;
  cooldownLeft: number;
  pulsePhase: number;
}

export interface MazeResult {
  cols: number;
  rows: number;
  cellSize: number;
  width: number;
  height: number;
  walls: WallSegment[];
  doors: Door[];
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

export function generateMaze(cols = GAME.mazeCols, rows = GAME.mazeRows, cellSize = GAME.cellSize): MazeResult {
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
  // destructible (shortcut) and indestructible (ricochet) walls.
  const walls: WallSegment[] = [];
  const thickness = 8;

  const pushWall = (x: number, y: number, w: number, h: number, orientation: 'h' | 'v', kind: 'destructible' | 'indestructible') => {
    const maxHp = kind === 'destructible' ? GAME.destructibleWallHp : Infinity;
    walls.push({ id: nextId('wall'), x, y, w, h, orientation, kind, hp: maxHp, maxHp, destroyed: false });
  };

  // Perimeter (indestructible, defines the arena bounds).
  pushWall(-thickness / 2, -thickness / 2, width + thickness, thickness, 'h', 'indestructible'); // top
  pushWall(-thickness / 2, height - thickness / 2, width + thickness, thickness, 'h', 'indestructible'); // bottom
  pushWall(-thickness / 2, -thickness / 2, thickness, height + thickness, 'v', 'indestructible'); // left
  pushWall(width - thickness / 2, -thickness / 2, thickness, height + thickness, 'v', 'indestructible'); // right

  // Interior edges still "walled" by the carver.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = grid[y][x];
      const center = cellCenters[y][x];

      if (cell.walls.E && x < cols - 1) {
        const kind = Math.random() < 0.26 ? 'destructible' : 'indestructible';
        pushWall(center.x + cellSize / 2 - thickness / 2, center.y - cellSize / 2, thickness, cellSize, 'v', kind);
      }
      if (cell.walls.S && y < rows - 1) {
        const kind = Math.random() < 0.26 ? 'destructible' : 'indestructible';
        pushWall(center.x - cellSize / 2, center.y + cellSize / 2 - thickness / 2, cellSize, thickness, 'h', kind);
      }
    }
  }

  // --- Doors ---
  // Pick interior cells away from spawn/exit for doors. 3 are the fixed
  // color-sequence doors (cyan -> rose -> yellow); the rest are mystery
  // doors with a randomized effect rolled at trigger time.
  const candidates: [number, number][] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const isSpawn = (x === 0 && y === 0) || (x === Math.min(1, cols - 1) && y === 0);
      const isExit = x === farthest[0] && y === farthest[1];
      if (!isSpawn && !isExit && dist[y][x] > 2) candidates.push([x, y]);
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const doorCount = Math.min(candidates.length, Math.round((cols * rows) / 14) + 6);
  const chosen = candidates.slice(0, doorCount);

  const doors: Door[] = chosen.map((c, idx) => {
    const isSequence = idx < 3;
    const pos = cellCenters[c[1]][c[0]];
    return {
      id: nextId('door'),
      pos: { ...pos },
      radius: GAME.doorRadius,
      mystery: !isSequence,
      sequenceColor: isSequence ? (['cyan', 'rose', 'yellow'] as const)[idx] : null,
      sequenceIndex: isSequence ? idx : null,
      triggered: false,
      cooldownLeft: 0,
      pulsePhase: Math.random() * Math.PI * 2,
    };
  });

  // --- Bot spawns ---
  // Pick cells reasonably far from player spawn, excluding cells already used for doors.
  const remaining = candidates.slice(doorCount);
  const botCandidates = remaining.filter((c) => dist[c[1]][c[0]] > 4);
  const botSpawns = (botCandidates.length >= GAME.botCount ? botCandidates : remaining)
    .slice(0, GAME.botCount)
    .map((c) => ({ ...cellCenters[c[1]][c[0]] }));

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

  return { cols, rows, cellSize, width, height, walls, doors, spawn, spawn2, exit, botSpawns, cellCenters, neighbors };
}

export function rollDoorEffect(): { type: DoorEffectType; label: string; duration: number } {
  const picked = weightedChoice(DOOR_EFFECTS.map((e) => ({ value: e, weight: e.weight })));
  return { type: picked.type, label: picked.label, duration: picked.duration };
}

export function wallRect(w: WallSegment): Rect {
  return { x: w.x, y: w.y, w: w.w, h: w.h };
}
