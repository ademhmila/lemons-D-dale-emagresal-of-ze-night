import { EffectComposer, Bloom } from '@react-three/postprocessing';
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

/** Composes the full 3D scene tree and drives the simulation, once per engine instance. */
export function GameScene({ engine }: { engine: GameEngine }) {
  return (
    <>
      <EngineDriver engine={engine} />
      <CameraRig engine={engine} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={['#2a3a6b', '#060814', 0.6]} />
      <Floor engine={engine} />
      <Walls engine={engine} />
      <Props engine={engine} />
      <Exit engine={engine} />
      <Characters engine={engine} />
      <BotsInstanced engine={engine} />
      <LasersInstanced engine={engine} />
      <ParticlesGPU engine={engine} />
      <EffectComposer multisampling={0}>
        <Bloom intensity={0.9} luminanceThreshold={0.25} luminanceSmoothing={0.3} mipmapBlur radius={0.6} />
        <DefeatGlitch engine={engine} />
      </EffectComposer>
    </>
  );
}
