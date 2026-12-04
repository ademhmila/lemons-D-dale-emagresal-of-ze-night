import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { THEME } from '../config';
import type { GameEngine } from '../game/GameEngine';
import type { IntroSnapshot } from '../game/Intro';

const DEFAULT_SNAPSHOT: IntroSnapshot = { pct: 0, stageLabel: '', ready: false, characterColor: THEME.colors.accentPrimary };

/**
 * React replacement for Intro.ts's old canvas render(ctx,w,h). Polls
 * Intro.getSnapshot() via its own rAF loop (Intro.update(dt) itself is
 * still driven every frame by GameEngine.tick() through EngineDriver —
 * this component only reads, it does not drive the simulation). All of
 * Intro.ts's stage-timing/timeout/watchdog logic is untouched.
 */
export function IntroOverlay({ engine }: { engine: GameEngine }) {
  const [snap, setSnap] = useState<IntroSnapshot>(DEFAULT_SNAPSHOT);
  const [active, setActive] = useState(engine.state === 'intro');

  useEffect(() => {
    let rafId: number;
    const loop = () => {
      setActive(engine.state === 'intro');
      const s = engine.intro?.getSnapshot();
      if (s) setSnap(s);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [engine]);

  if (!active) return null;

  const themeVars = {
    '--bg': THEME.colors.background,
    '--grid': THEME.colors.grid,
    '--accent': THEME.colors.accentPrimary,
    '--accent2': THEME.colors.accentSecondary,
    '--accent3': THEME.colors.accentTertiary,
    '--text': THEME.colors.textPrimary,
    '--text-dim': THEME.colors.textDim,
    '--success': THEME.colors.success,
  } as CSSProperties;

  const pctLabel = Math.round(snap.pct * 100);

  return (
    <div className="intro-overlay" style={themeVars}>
      <div className="intro-grid" />
      <div className="intro-content">
        <h1 className="intro-title">{THEME.title}</h1>
        <p className="intro-subtitle">{THEME.subtitle}</p>

        <div className="intro-bar-track">
          <div className="intro-bar-fill" style={{ width: `${snap.pct * 100}%` }}>
            {snap.pct > 0 && (
              <>
                <div className="intro-bar-spark" />
                <div className="intro-bar-ship" style={{ borderLeftColor: snap.characterColor }} />
              </>
            )}
          </div>
        </div>

        <div className="intro-pct">{pctLabel}%</div>
        <div className="intro-stage">{snap.ready ? 'PRÊT · ENTRÉE DANS L’ARÈNE' : snap.stageLabel}</div>

        {snap.ready && <div className="intro-ready">▶ ENTRER DANS L’ARÈNE</div>}
      </div>

      <div className="intro-skip-hint">[ESPACE] / [ENTRÉE] / CLIC — PASSER L’INTRO</div>
    </div>
  );
}
