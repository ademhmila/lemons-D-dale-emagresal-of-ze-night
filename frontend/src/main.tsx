import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas } from '@react-three/fiber';
import { GameEngine } from './game/GameEngine';
import { loadPrefs } from './game/preferences';
import { GameScene } from './scene/GameScene';
import { IntroOverlay } from './ui/IntroOverlay';

/** Initial pixel-ratio cap from the saved (or auto-detected mobile) Graphics Quality preset. */
function initialDpr(): number {
  const quality = loadPrefs().graphicsQuality;
  const deviceCap = Math.min(window.devicePixelRatio || 1, 2);
  const qualityCap = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;
  return Math.min(deviceCap, qualityCap);
}

/**
 * Builds the GameEngine from R3F's own canvas element (gl.domElement) once
 * it exists, then renders the rest of the scene tree. The ref guard is
 * needed because React 19 StrictMode double-invokes mount in dev, which
 * would otherwise construct two engines (two InputManagers, two rAF-driven
 * audio contexts) against the same canvas.
 */
function App() {
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const created = useRef(false);

  return (
    <>
      <Canvas
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        dpr={initialDpr()}
        onCreated={({ gl }) => {
          if (created.current) return;
          created.current = true;
          const overlayRoot = document.getElementById('overlay-root');
          if (!overlayRoot) throw new Error('#overlay-root missing from index.html');
          const newEngine = new GameEngine(gl.domElement, overlayRoot);
          newEngine.setRenderer(gl);
          setEngine(newEngine);
        }}
      >
        {engine && <GameScene engine={engine} />}
      </Canvas>
      {engine && <IntroOverlay engine={engine} />}
    </>
  );
}

const rootEl = document.getElementById('canvas-root');
if (!rootEl) throw new Error('#canvas-root missing from index.html');

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
