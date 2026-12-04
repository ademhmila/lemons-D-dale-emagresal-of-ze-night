export interface ChronosPlayer {
  id: string;
  name: string;
  color: string;
  archetype?: 'chrono' | 'nova' | 'titan' | 'echo';
  locale?: 'fr' | 'en' | 'ar';
}

export interface ChronosScoreEntry {
  playerId: string;
  name: string;
  color: string;
  score: number;
  updatedAt: number;
}

export interface ChronosSquadState {
  connected: boolean;
  slug: string | null;
  locale: string;
  theme: 'light' | 'dark';
  localPlayer: ChronosPlayer | null;
  peers: ChronosPlayer[];
  scores: ChronosScoreEntry[];
}

export interface ChronosAtariAPI {
  isEmbedded: () => boolean;
  getSquad: () => ChronosSquadState;
  onSquadUpdate: (cb: (state: ChronosSquadState) => void) => () => void;
  onSquadEvent: (cb: (ev: { eventType: string; payload: Record<string, unknown> }) => void) => () => void;
  submitScore: (score: number) => void;
  emitEvent: (eventType: string, payload?: Record<string, unknown>) => void;
  exitArcade: () => void;
}

declare global {
  interface Window {
    ChronosAtari?: ChronosAtariAPI;
  }
}

export {};
