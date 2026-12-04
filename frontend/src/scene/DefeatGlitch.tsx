import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Glitch } from '@react-three/postprocessing';
import { GlitchMode, type GlitchEffect } from 'postprocessing';
import type { GameEngine } from '../game/GameEngine';

/** Drives the Glitch post-processing pass from GameEngine.getDefeatGlitchT() — silent except during the 'losing' defeat sequence. */
export function DefeatGlitch({ engine }: { engine: GameEngine }) {
  const ref = useRef<GlitchEffect>(null);

  useFrame(() => {
    const effect = ref.current;
    if (!effect) return;
    const t = engine.getDefeatGlitchT();
    effect.mode = t > 0 ? GlitchMode.CONSTANT_WILD : GlitchMode.DISABLED;
    effect.strength.set(0.1 + t * 0.3, 0.35 + t * 0.9);
  });

  return <Glitch ref={ref} delay={[0, 0]} duration={[0.1, 0.1]} strength={[0, 0]} mode={GlitchMode.DISABLED} />;
}
