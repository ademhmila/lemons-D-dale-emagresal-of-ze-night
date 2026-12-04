import type { CharacterId } from '../config';
import { getLevel, LEVELS, type LevelDef } from './levels';
import { powersUnlockedByLevel, type PowerDef, type PowerId } from './powers';

const KEY = 'neon-laser-maze:progress';

export interface LevelProgress {
  completed: boolean;
  stars: number;
  bestScore: number;
  bestTimeRemaining: number;
}

export type UpgradeTier = 0 | 1 | 2 | 3;

export interface ProgressState {
  unlocked: Record<number, boolean>;
  levels: Record<number, LevelProgress>;
  unlockAll: boolean;
  unlockedPowerIds: PowerId[];
  upgradeTier: Record<CharacterId, UpgradeTier>;
}

function defaultUpgradeTiers(): Record<CharacterId, UpgradeTier> {
  return { explorateur: 0, surfeur: 0, dev404: 0, conservateur: 0 };
}

function defaultState(): ProgressState {
  return { unlocked: { 1: true }, levels: {}, unlockAll: false, unlockedPowerIds: [], upgradeTier: defaultUpgradeTiers() };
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
      unlockedPowerIds: parsed.unlockedPowerIds ?? [],
      upgradeTier: { ...defaultUpgradeTiers(), ...(parsed.upgradeTier ?? {}) },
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
  result: { won: boolean; score: number; timeRemaining: number; character: CharacterId },
): { stars: number; justUnlocked: number | null; justUnlockedPowers: PowerDef[]; tierUp: boolean } {
  const stars = result.won ? starsForScore(level, result.score) : 0;
  const prev = state.levels[level.id];
  state.levels[level.id] = {
    completed: (prev?.completed ?? false) || result.won,
    stars: Math.max(prev?.stars ?? 0, stars),
    bestScore: Math.max(prev?.bestScore ?? 0, result.score),
    bestTimeRemaining: Math.max(prev?.bestTimeRemaining ?? 0, result.won ? result.timeRemaining : 0),
  };

  let justUnlocked: number | null = null;
  let justUnlockedPowers: PowerDef[] = [];
  let tierUp = false;

  if (result.won) {
    const next = getLevel(level.id + 1);
    if (next && !state.unlocked[next.id]) {
      state.unlocked[next.id] = true;
      justUnlocked = next.id;
    }

    for (const power of powersUnlockedByLevel(level.id)) {
      if (!state.unlockedPowerIds.includes(power.id)) {
        state.unlockedPowerIds.push(power.id);
        justUnlockedPowers.push(power);
      }
    }

    // Visible character evolution ties to the 3 milestone levels (4, 7, 10) — exactly tiers 1, 2, 3.
    if (level.isMilestone) {
      const currentTier = state.upgradeTier[result.character] ?? 0;
      if (currentTier < 3) {
        state.upgradeTier[result.character] = (currentTier + 1) as UpgradeTier;
        tierUp = true;
      }
    }
  }

  saveProgress(state);
  return { stars, justUnlocked, justUnlockedPowers, tierUp };
}

/** Returns the highest unlocked endless level ID (>= LEVELS.length + 1). */
export function highestEndlessLevelId(state: ProgressState): number {
  let maxId = LEVELS.length + 1;
  for (const key of Object.keys(state.unlocked)) {
    const id = Number(key);
    if (state.unlocked[id] && id > maxId) maxId = id;
  }
  return maxId;
}
