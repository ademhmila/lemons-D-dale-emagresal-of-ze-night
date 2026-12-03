import { LEVELS, type LevelDef } from './levels';

const KEY = 'neon-laser-maze:progress';

export interface LevelProgress {
  completed: boolean;
  stars: number;
  bestScore: number;
  bestTimeRemaining: number;
}

export interface ProgressState {
  unlocked: Record<number, boolean>;
  levels: Record<number, LevelProgress>;
  unlockAll: boolean;
}

function defaultState(): ProgressState {
  return { unlocked: { 1: true }, levels: {}, unlockAll: false };
}

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    return {
      unlocked: { 1: true, ...(parsed.unlocked ?? {}) },
      levels: parsed.levels ?? {},
      unlockAll: parsed.unlockAll ?? false,
    };
  } catch {
    return defaultState();
  }
}

export function saveProgress(state: ProgressState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore quota errors */
  }
}

export function isLevelUnlocked(state: ProgressState, levelId: number): boolean {
  return state.unlockAll || !!state.unlocked[levelId];
}

export function starsForScore(level: LevelDef, score: number): number {
  const [s1, s2, s3] = level.starThresholds;
  if (score >= s3) return 3;
  if (score >= s2) return 2;
  if (score >= s1) return 1;
  return 0;
}

export function recordLevelResult(
  state: ProgressState,
  level: LevelDef,
  result: { won: boolean; score: number; timeRemaining: number },
): { stars: number; justUnlocked: number | null } {
  const stars = result.won ? starsForScore(level, result.score) : 0;
  const prev = state.levels[level.id];
  state.levels[level.id] = {
    completed: (prev?.completed ?? false) || result.won,
    stars: Math.max(prev?.stars ?? 0, stars),
    bestScore: Math.max(prev?.bestScore ?? 0, result.score),
    bestTimeRemaining: Math.max(prev?.bestTimeRemaining ?? 0, result.won ? result.timeRemaining : 0),
  };

  let justUnlocked: number | null = null;
  if (result.won) {
    const next = LEVELS.find((l) => l.id === level.id + 1);
    if (next && !state.unlocked[next.id]) {
      state.unlocked[next.id] = true;
      justUnlocked = next.id;
    }
  }

  saveProgress(state);
  return { stars, justUnlocked };
}
