import type { Rect, Vec2 } from '../types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Swappable RNG source. Maze/door layout generation is seeded (via setSeed)
 * so a Match Seed reproduces the same arena; everything else (live bot
 * wander, door-effect rolls) keeps using Math.random for natural variety.
 */
let rand: () => number = Math.random;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStringToSeed(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return (h ^ (h >>> 16)) >>> 0;
}

export function setSeed(seed: string) {
  rand = mulberry32(hashStringToSeed(seed));
}

export function resetRandom() {
  rand = Math.random;
}

export function generateSeed(): string {
  return `NEON-${Math.floor(Math.random() * 9000 + 1000)}`;
}

export function randRange(min: number, max: number): number {
  return min + rand() * (max - min);
}

/** True with probability p (0..1), using the current (possibly seeded) RNG. */
export function chance(p: number): boolean {
  return rand() < p;
}

export function randInt(min: number, maxInclusive: number): number {
  return Math.floor(randRange(min, maxInclusive + 1));
}

export function choice<T>(arr: T[]): T {
  return arr[randInt(0, arr.length - 1)];
}

export function weightedChoice<T>(items: { value: T; weight: number }[]): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = rand() * total;
  for (const item of items) {
    if (r < item.weight) return item.value;
    r -= item.weight;
  }
  return items[items.length - 1].value;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

/** Resolve a circle against an AABB rect, returns a push-out vector (or null if no overlap). */
export function circleRectPush(cx: number, cy: number, radius: number, rect: Rect): Vec2 | null {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return null;

  if (distSq > 1e-9) {
    const d = Math.sqrt(distSq);
    const overlap = radius - d;
    return { x: (dx / d) * overlap, y: (dy / d) * overlap };
  }

  // Center is inside the rect: push out along the shortest axis.
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const min = Math.min(left, right, top, bottom);
  if (min === left) return { x: -(left + radius), y: 0 };
  if (min === right) return { x: right + radius, y: 0 };
  if (min === top) return { x: 0, y: -(top + radius) };
  return { x: 0, y: bottom + radius };
}

export function circleIntersectsRect(cx: number, cy: number, radius: number, rect: Rect): boolean {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

let idCounter = 0;
export function nextId(prefix = 'e'): string {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}
