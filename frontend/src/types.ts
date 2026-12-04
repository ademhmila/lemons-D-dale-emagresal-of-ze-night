import type { CharacterId, PhaseTag } from './config';

export interface Vec2 {
  x: number;
  y: number;
}

export type GameMode = 'classic' | 'chaos' | 'survival';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WallSegment extends Rect {
  id: string;
  orientation: 'h' | 'v';
  kind: 'destructible' | 'indestructible' | 'gate';
  hp: number;
  maxHp: number;
  destroyed: boolean;
  /** Non-null for Phase-Shift walls: solid only while that phase is active. */
  phaseTag: PhaseTag;
  /** For gate walls: opens once every sensor sharing this group is lit. */
  gateGroup: string | null;
}

export type LeaderboardCategory = 'score' | 'doors' | 'shots' | 'time' | 'walls';

export interface ScoreSubmission {
  nickname: string;
  mode: GameMode;
  score: number;
  doorsEntered: number;
  shots: number;
  timeRemaining: number;
  wallsDestroyed: number;
  seed?: string;
  elapsedSeconds?: number;
  level?: number;
  playerCount?: number;
  compliant?: boolean;
}

export interface LeaderboardRow {
  nickname: string;
  mode: GameMode;
  score: number;
  doorsEntered: number;
  shots: number;
  timeRemaining: number;
  wallsDestroyed: number;
  level?: number | null;
  playerCount?: number;
  compliant?: boolean;
  createdAt: string;
}

export interface RunStats {
  score: number;
  doorsEntered: number;
  shots: number;
  wallsDestroyed: number;
  startTime: number;
}

export interface MatchModifiers {
  /** Disable hostile museum bots (non-compliant in official challenge). */
  noBots: boolean;
  /** Disable negative door effects like inverted controls/points (non-compliant). */
  noMalus: boolean;
  /** Low-light "laser-tag" aesthetic variant — purely visual, never checked by validateChallengeCompliance. */
  blackout: boolean;
}

export interface MatchSettings {
  mode: GameMode;
  playerCount: number;
  /** Kept for convenience; true when playerCount >= 2. */
  twoPlayer: boolean;
  nickname: string;
  nickname2?: string;
  /** Roster nicknames for players 1..10. */
  nicknames?: string[];
  seed: string;
  character: CharacterId;
  /** Custom match duration in seconds (default 90; Survival default 120). */
  timerSeconds?: number;
  /** Optional gameplay modifiers. */
  modifiers?: MatchModifiers;
  /** When true, lobby locks/enforces official challenge rules. */
  strictChallenge?: boolean;
  /** Set when started from the Level Map — pins the match to that level's config. */
  levelId?: number;
}
