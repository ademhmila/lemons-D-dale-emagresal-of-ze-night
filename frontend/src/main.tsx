import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas } from '@react-three/fiber';
import { GameEngine } from './game/GameEngine';
import { GameScene } from './scene/GameScene';
import { IntroOverlay } from './ui/IntroOverlay';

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
        dpr={[1, 2]}
        onCreated={({ gl }) => {
          if (created.current) return;
          created.current = true;
          const overlayRoot = document.getElementById('overlay-root');
          if (!overlayRoot) throw new Error('#overlay-root missing from index.html');
          setEngine(new GameEngine(gl.domElement, overlayRoot));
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
