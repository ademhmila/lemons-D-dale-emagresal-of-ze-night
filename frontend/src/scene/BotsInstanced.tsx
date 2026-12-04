import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { THEME } from '../config';
import type { GameEngine } from '../game/GameEngine';

const BOT_HEIGHT = 20;
const MAX_BOTS = 128;

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3(1, 1, 1);
const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
const flashColor = new THREE.Color('#ffffff');
const normalColor = new THREE.Color(THEME.colors.bot);

/** Bots as octahedron instances — diamond silhouettes, white flash tint on hit. */
export function BotsInstanced({ engine }: { engine: GameEngine }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const bots = engine.state === 'menu' ? engine.attractBots : engine.bots;
    const spin = clock.elapsedTime * 2;

    let idx = 0;
    for (const bot of bots) {
      if (!bot.alive || idx >= MAX_BOTS) continue;
      tmpQuat.setFromEuler(new THREE.Euler(0, spin, 0));
      tmpMatrix.compose(new THREE.Vector3(bot.pos.x, BOT_HEIGHT / 2, bot.pos.y), tmpQuat, tmpScale.setScalar(bot.radius));
      mesh.setMatrixAt(idx, tmpMatrix);
      mesh.setColorAt(idx, bot.hitFlashTime > 0 ? flashColor : normalColor);
      idx++;
    }
    for (; idx < MAX_BOTS; idx++) mesh.setMatrixAt(idx, hiddenMatrix);

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_BOTS]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color={THEME.colors.bot} emissive={THEME.colors.bot} emissiveIntensity={1} />
    </instancedMesh>
  );
}
