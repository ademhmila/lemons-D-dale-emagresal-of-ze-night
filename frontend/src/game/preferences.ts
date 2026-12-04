export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GamePrefs {
  cameraShake: boolean;
  graphicsQuality: GraphicsQuality;
}

const PREFS_KEY = 'neon-laser-maze:prefs';

export function loadPrefs(): GamePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { cameraShake: true, graphicsQuality: 'high' };
    const parsed = JSON.parse(raw) as Partial<GamePrefs>;
    const quality: GraphicsQuality =
      parsed.graphicsQuality === 'low' || parsed.graphicsQuality === 'medium' || parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : 'high';
    return {
      cameraShake: parsed.cameraShake !== false,
      graphicsQuality: quality,
    };
  } catch {
    return { cameraShake: true, graphicsQuality: 'high' };
  }
}

export function savePrefs(prefs: GamePrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota errors */
  }
}
