export type GraphicsQuality = 'low' | 'medium' | 'high';
export type TouchControlsMode = 'auto' | 'always' | 'off';

export interface GamePrefs {
  cameraShake: boolean;
  graphicsQuality: GraphicsQuality;
  touchControls: TouchControlsMode;
}

const PREFS_KEY = 'neon-laser-maze:prefs';

/**
 * Coarse-pointer (touch) devices default to a lighter preset; the user can always override in Settings.
 * Deliberately trusts (pointer: coarse) over raw touch-point presence: many touchscreen laptops report
 * navigator.maxTouchPoints > 0 while still being mouse/trackpad-first (pointer: fine, hover: hover), and
 * would otherwise be misdetected as mobile. Only falls back to touch-point presence if matchMedia itself
 * isn't available at all.
 */
export function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia) {
      return window.matchMedia('(pointer: coarse)').matches;
    }
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  } catch {
    return false;
  }
}

function defaultPrefs(): GamePrefs {
  const mobile = isLikelyMobileDevice();
  return {
    cameraShake: true,
    graphicsQuality: mobile ? 'medium' : 'high',
    touchControls: 'auto',
  };
}

export function loadPrefs(): GamePrefs {
  const fallback = defaultPrefs();
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GamePrefs>;
    const quality: GraphicsQuality =
      parsed.graphicsQuality === 'low' || parsed.graphicsQuality === 'medium' || parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : fallback.graphicsQuality;
    const touchControls: TouchControlsMode =
      parsed.touchControls === 'auto' || parsed.touchControls === 'always' || parsed.touchControls === 'off'
        ? parsed.touchControls
        : fallback.touchControls;
    return {
      cameraShake: parsed.cameraShake !== false,
      graphicsQuality: quality,
      touchControls,
    };
  } catch {
    return fallback;
  }
}

export function savePrefs(prefs: GamePrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota errors */
  }
}
