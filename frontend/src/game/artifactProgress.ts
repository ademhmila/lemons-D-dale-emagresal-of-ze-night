import { ARTIFACTS, type Artifact } from './artifacts';

const KEY = 'neon-laser-maze:artifacts';

interface ArtifactProgress {
  discovered: string[];
}

function load(): ArtifactProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { discovered: [] };
    const parsed = JSON.parse(raw) as Partial<ArtifactProgress>;
    const discovered = Array.isArray(parsed.discovered) ? parsed.discovered.filter((id) => typeof id === 'string') : [];
    return { discovered };
  } catch {
    return { discovered: [] };
  }
}

function save(progress: ArtifactProgress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    /* ignore quota errors */
  }
}

export function loadDiscoveredIds(): string[] {
  return load().discovered;
}

export function isDiscovered(id: string): boolean {
  return load().discovered.includes(id);
}

/** Unlocks one random not-yet-discovered artifact, persists it, and returns it — or null if every artifact is already found. */
export function unlockRandomArtifact(): Artifact | null {
  const progress = load();
  const undiscovered = ARTIFACTS.filter((a) => !progress.discovered.includes(a.id));
  if (undiscovered.length === 0) return null;
  const pick = undiscovered[Math.floor(Math.random() * undiscovered.length)];
  progress.discovered.push(pick.id);
  save(progress);
  return pick;
}
