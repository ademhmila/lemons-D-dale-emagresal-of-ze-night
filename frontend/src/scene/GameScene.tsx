import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import { CameraRig } from './CameraRig';
import { EngineDriver } from './EngineDriver';
import { Floor } from './Floor';
import { Walls } from './Walls';
import { Props } from './Props';
import { Exit } from './Exit';
import { Characters } from './Characters';
import { BotsInstanced } from './BotsInstanced';
import { LasersInstanced } from './LasersInstanced';
import { ParticlesGPU } from './ParticlesGPU';
import { DefeatGlitch } from './DefeatGlitch';
import type { GameEngine } from '../game/GameEngine';

/**
 * Imperatively drives ambient + hemisphere lighting and the Player 1 Three.js
 * SpotLight cone when Blackout (Laser-Tag dark arena) mode is active.
 */
function ArenaLighting({ engine }: { engine: GameEngine }) {
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const spotRef = useRef<THREE.SpotLight>(null);
  const pointRef = useRef<THREE.PointLight>(null);
  const spotTarget = useMemo(() => new THREE.Object3D(), []);
  const { scene } = useThree();

  useEffect(() => {
    scene.add(spotTarget);
    return () => {
      scene.remove(spotTarget);
    };
  }, [scene, spotTarget]);

  useFrame(() => {
    const inGame = engine.state !== 'menu' && engine.state !== 'intro';
    const blackout = !!(inGame && engine.settings.modifiers?.blackout);

    if (ambientRef.current) ambientRef.current.intensity = blackout ? 0.035 : 0.35;
    if (hemiRef.current) hemiRef.current.intensity = blackout ? 0.05 : 0.6;

    const p1 = engine.players[0];
    if (spotRef.current) {
      spotRef.current.visible = blackout && !!p1;
      spotRef.current.target = spotTarget;
      if (blackout && p1) {
        spotRef.current.position.set(p1.pos.x, 78, p1.pos.y);
        spotTarget.position.set(
          p1.pos.x + Math.cos(p1.aimAngle) * 165,
          0,
          p1.pos.y + Math.sin(p1.aimAngle) * 165,
        );
        spotTarget.updateMatrixWorld();
      }
    }
    if (pointRef.current) {
      pointRef.current.visible = blackout && !!p1;
      if (blackout && p1) {
        pointRef.current.position.set(p1.pos.x, 34, p1.pos.y);
      }
    }
  });

  return (
    <>
      <ambientLight ref={ambientRef} intensity={0.35} />
      <hemisphereLight ref={hemiRef} args={['#2a3a6b', '#060814', 0.6]} />
      <spotLight
        ref={spotRef}
        visible={false}
        color="#d8fbff"
        intensity={6.5}
        distance={520}
        angle={0.52}
        penumbra={0.55}
        decay={0.9}
      />
      <pointLight ref={pointRef} visible={false} color="#00f0ff" intensity={1.8} distance={115} decay={1.2} />
    </>
  );
}

/** Tracks engine.prefs.graphicsQuality via useFrame (cheap ref compare) and only re-renders on an actual change. */
function useGraphicsQuality(engine: GameEngine) {
  const [quality, setQuality] = useState(engine.prefs.graphicsQuality);
  useFrame(() => {
    if (engine.prefs.graphicsQuality !== quality) setQuality(engine.prefs.graphicsQuality);
  });
  return quality;
}

/** Composes the full 3D scene tree and drives the simulation, once per engine instance. */
export function GameScene({ engine }: { engine: GameEngine }) {
  const quality = useGraphicsQuality(engine);

  return (
    <>
      <EngineDriver engine={engine} />
      <CameraRig engine={engine} />
      <ArenaLighting engine={engine} />
      <Floor engine={engine} />
      <Walls engine={engine} />
      <Props engine={engine} />
      <Exit engine={engine} />
      <Characters engine={engine} />
      <BotsInstanced engine={engine} />
      <LasersInstanced engine={engine} />
      <ParticlesGPU engine={engine} />
      {quality !== 'low' && (
        // Skipped entirely on Low: post-processing is one of the costliest passes on mobile GPUs.
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.9} luminanceThreshold={0.25} luminanceSmoothing={0.3} mipmapBlur radius={0.6} />
          <DefeatGlitch engine={engine} />
        </EffectComposer>
      )}
    </>
  );
}
