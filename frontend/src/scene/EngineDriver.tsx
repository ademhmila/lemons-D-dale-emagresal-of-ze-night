import { useFrame } from '@react-three/fiber';
import type { GameEngine } from '../game/GameEngine';

/** Drives the simulation from R3F's own render loop — one engine.tick(dt) per frame, no React state involved. */
export function EngineDriver({ engine }: { engine: GameEngine }) {
  useFrame((_, dt) => {
    engine.tick(dt);
  });
  return null;
}
