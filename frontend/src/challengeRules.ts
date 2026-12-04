import { GAME, PLAYER_BOUNDS } from './config';
import type { GameMode, MatchModifiers, MatchSettings } from './types';

/**
 * Centralized ruleset for the "Dédale emagresal of ze night" challenge.
 * Any run validated against these rules is marked `compliant: true` ("DÉFI");
 * otherwise it is flagged `compliant: false` ("CUSTOM") with exact reasons.
 */
export const CHALLENGE_RULES = {
  id: 'dedale-2046-official',
  title: 'Règles Officielles · Dédale 2046',
  minPlayers: PLAYER_BOUNDS.min,
  maxPlayers: PLAYER_BOUNDS.max,
  allowedModes: ['classic'] as readonly GameMode[],
  minTimerSeconds: 60,
  maxTimerSeconds: 120,
  defaultTimerSeconds: GAME.defaultTimer,
  forbiddenModifiers: ['noBots', 'noMalus'] as readonly (keyof MatchModifiers)[],
  requireRankedSeed: false,
} as const;

export interface ClampPlayerResult {
  value: number;
  clamped: boolean;
  message: string | null;
}

/**
 * Strictly clamps player count to [1, 10], returning user-facing feedback if
 * an out-of-range or invalid value was supplied.
 */
export function clampPlayerCount(raw: number): ClampPlayerResult {
  if (!Number.isFinite(raw)) {
    return {
      value: PLAYER_BOUNDS.min,
      clamped: true,
      message: `Nombre de joueurs invalide — ajusté au minimum (${PLAYER_BOUNDS.min}).`,
    };
  }
  const rounded = Math.trunc(raw);
  if (rounded < PLAYER_BOUNDS.min) {
    return {
      value: PLAYER_BOUNDS.min,
      clamped: true,
      message: `Minimum ${PLAYER_BOUNDS.min} joueur requis — valeur ramenée à ${PLAYER_BOUNDS.min}.`,
    };
  }
  if (rounded > PLAYER_BOUNDS.max) {
    return {
      value: PLAYER_BOUNDS.max,
      clamped: true,
      message: `Maximum ${PLAYER_BOUNDS.max} joueurs autorisé — valeur plafonnée à ${PLAYER_BOUNDS.max}.`,
    };
  }
  return { value: rounded, clamped: false, message: null };
}

export interface ComplianceReport {
  compliant: boolean;
  violations: string[];
  normalizedPlayerCount: number;
}

/**
 * Validates match settings against `CHALLENGE_RULES`.
 * Campaign levels (`levelId` set) are pre-authored challenge stages and remain compliant
 * as long as player count stays within [1, 10] and forbidden modifiers are off.
 */
export function validateChallengeCompliance(settings: MatchSettings): ComplianceReport {
  const violations: string[] = [];
  const rawCount = settings.playerCount;
  const { value: normalizedPlayerCount } = clampPlayerCount(rawCount);

  if (!Number.isFinite(rawCount) || rawCount < CHALLENGE_RULES.minPlayers || rawCount > CHALLENGE_RULES.maxPlayers) {
    violations.push(
      `Nombre de joueurs (${rawCount}) hors limites autorisées [${CHALLENGE_RULES.minPlayers}–${CHALLENGE_RULES.maxPlayers}].`,
    );
  }

  const isCampaignLevel = settings.levelId !== undefined;
  if (!isCampaignLevel && !CHALLENGE_RULES.allowedModes.includes(settings.mode)) {
    violations.push(
      `Mode "${settings.mode.toUpperCase()}" non officiel (mode requis : ${CHALLENGE_RULES.allowedModes.join(', ').toUpperCase()}).`,
    );
  }

  const timer = settings.timerSeconds ?? CHALLENGE_RULES.defaultTimerSeconds;
  if (!isCampaignLevel && (timer < CHALLENGE_RULES.minTimerSeconds || timer > CHALLENGE_RULES.maxTimerSeconds)) {
    violations.push(
      `Chrono (${timer}s) hors plage Défi [${CHALLENGE_RULES.minTimerSeconds}s–${CHALLENGE_RULES.maxTimerSeconds}s].`,
    );
  }

  const mods = settings.modifiers;
  if (mods?.noBots) {
    violations.push('Modificateur interdit : "Sans Bots" désactive la menace du labyrinthe.');
  }
  if (mods?.noMalus) {
    violations.push('Modificateur interdit : "Sans Malus" supprime les pièges des portes.');
  }

  return {
    compliant: violations.length === 0,
    violations,
    normalizedPlayerCount,
  };
}

/** Returns a copy of `settings` with all mandatory Challenge Rules auto-enforced. */
export function enforceChallengeSettings(settings: MatchSettings): MatchSettings {
  const { value: playerCount } = clampPlayerCount(settings.playerCount);
  const clampedTimer = Math.max(
    CHALLENGE_RULES.minTimerSeconds,
    Math.min(CHALLENGE_RULES.maxTimerSeconds, settings.timerSeconds ?? CHALLENGE_RULES.defaultTimerSeconds),
  );
  return {
    ...settings,
    mode: settings.levelId !== undefined ? settings.mode : CHALLENGE_RULES.allowedModes[0],
    playerCount,
    twoPlayer: playerCount >= 2,
    timerSeconds: clampedTimer,
    modifiers: { noBots: false, noMalus: false, blackout: settings.modifiers?.blackout ?? false },
    strictChallenge: true,
  };
}
