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
  createdAt: string;
}

export interface RunStats {
  score: number;
  doorsEntered: number;
  shots: number;
  wallsDestroyed: number;
  startTime: number;
}

export interface MatchSettings {
  mode: GameMode;
  twoPlayer: boolean;
  nickname: string;
  nickname2?: string;
  seed: string;
  character: CharacterId;
  /** Set when started from the Level Map — pins the match to that level's config. */
  levelId?: number;
}
