import type { LeaderboardCategory, LeaderboardRow, ScoreSubmission } from '../types';

const LOCAL_KEY = 'neon-laser-maze:local-scores';
const CATEGORIES: LeaderboardCategory[] = ['score', 'doors', 'shots', 'time', 'walls'];

function readLocalScores(): ScoreSubmission[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as ScoreSubmission[]) : [];
  } catch {
    return [];
  }
}

function writeLocalScores(scores: ScoreSubmission[]) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(scores.slice(-500)));
  } catch {
    /* ignore quota errors */
  }
}

function columnFor(category: LeaderboardCategory): keyof ScoreSubmission {
  switch (category) {
    case 'doors': return 'doorsEntered';
    case 'shots': return 'shots';
    case 'time': return 'timeRemaining';
    case 'walls': return 'wallsDestroyed';
    default: return 'score';
  }
}

function localLeaderboard(category: LeaderboardCategory, limit = 10, level?: number): LeaderboardRow[] {
  const col = columnFor(category);
  return readLocalScores()
    .filter((s) => level === undefined || s.level === level)
    .slice()
    .sort((a, b) => (b[col] as number) - (a[col] as number))
    .slice(0, limit)
    .map((s) => ({ ...s, createdAt: new Date().toISOString() }));
}

/** True once we've confirmed the backend is reachable. */
let backendAvailable: boolean | null = null;

async function checkBackend(): Promise<boolean> {
  if (backendAvailable !== null) return backendAvailable;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch('/api/health', { method: 'GET', signal: controller.signal });
    backendAvailable = res.ok;
  } catch {
    // Offline backend, slow network, or the timeout above firing — either way, fall back to local.
    backendAvailable = false;
  } finally {
    clearTimeout(timeout);
  }
  return backendAvailable;
}

/** Leaderboard-client readiness check, exposed for the boot/intro sequence. */
export async function checkLeaderboardClient(): Promise<boolean> {
  return checkBackend();
}

export async function submitScore(entry: ScoreSubmission): Promise<{ usedServer: boolean }> {
  // Always keep a local copy so the player sees their run even if the
  // server write fails or the server isn't running at all.
  const local = readLocalScores();
  local.push(entry);
  writeLocalScores(local);

  const online = await checkBackend();
  if (!online) return { usedServer: false };

  try {
    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    return { usedServer: res.ok };
  } catch {
    backendAvailable = false;
    return { usedServer: false };
  }
}

export async function fetchLeaderboard(
  category: LeaderboardCategory,
  mode?: string,
  limit = 10,
  level?: number,
): Promise<{ rows: LeaderboardRow[]; usedServer: boolean }> {
  const online = await checkBackend();
  if (!online) {
    return { rows: localLeaderboard(category, limit, level), usedServer: false };
  }

  try {
    const params = new URLSearchParams({ category, limit: String(limit) });
    if (mode) params.set('mode', mode);
    if (level !== undefined) params.set('level', String(level));
    const res = await fetch(`/api/leaderboards?${params.toString()}`);
    if (!res.ok) throw new Error('bad response');
    const data = await res.json();
    return { rows: data.rows ?? [], usedServer: true };
  } catch {
    backendAvailable = false;
    return { rows: localLeaderboard(category, limit, level), usedServer: false };
  }
}

export { CATEGORIES };
