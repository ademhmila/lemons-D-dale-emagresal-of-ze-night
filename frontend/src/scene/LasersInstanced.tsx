import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { GameEngine } from '../game/GameEngine';

const LASER_HEIGHT = 16;
const MAX_LASERS = 300;
const UP = new THREE.Vector3(0, 1, 0);

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpDir = new THREE.Vector3();
const tmpColor = new THREE.Color();

/**
 * Lasers as thin instanced bolts oriented along their velocity, tinted per-owner via instance color.
 * Each bolt is a bright white-hot core plus a larger, softer additive-blended glow cylinder behind it —
 * the glow is what sells the "real laser" look instead of a flat stubby cylinder.
 */
export function LasersInstanced({ engine }: { engine: GameEngine }) {
  const coreRef = useRef<THREE.InstancedMesh>(null);
  const glowRef = useRef<THREE.InstancedMesh>(null);

  useFrame(() => {
    const core = coreRef.current;
    const glow = glowRef.current;
    if (!core || !glow) return;
    const lasers = engine.state === 'menu' ? engine.attractLasers : engine.lasers;

    let idx = 0;
    for (const laser of lasers) {
      if (laser.dead || idx >= MAX_LASERS) continue;
      const speed = Math.hypot(laser.vel.x, laser.vel.y) || 1;
      tmpDir.set(laser.vel.x / speed, 0, laser.vel.y / speed);
      tmpQuat.setFromUnitVectors(UP, tmpDir);
      // A thin, elongated bolt (not a stubby cylinder) reads as an actual laser beam streaking along its travel direction.
      const length = laser.big ? 13 : 9;
      const coreRadius = laser.radius * 0.4;
      const pos = new THREE.Vector3(laser.pos.x, LASER_HEIGHT / 2, laser.pos.y);
      tmpColor.set(laser.color);

      tmpMatrix.compose(pos, tmpQuat, new THREE.Vector3(coreRadius, length, coreRadius));
      core.setMatrixAt(idx, tmpMatrix);
      core.setColorAt(idx, tmpColor);

      tmpMatrix.compose(pos, tmpQuat, new THREE.Vector3(coreRadius * 3.2, length * 1.08, coreRadius * 3.2));
      glow.setMatrixAt(idx, tmpMatrix);
      glow.setColorAt(idx, tmpColor);

      idx++;
    }
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (; idx < MAX_LASERS; idx++) {
      core.setMatrixAt(idx, zero);
      glow.setMatrixAt(idx, zero);
    }

    core.instanceMatrix.needsUpdate = true;
    if (core.instanceColor) core.instanceColor.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={glowRef} args={[undefined, undefined, MAX_LASERS]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.35}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={coreRef} args={[undefined, undefined, MAX_LASERS]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive="#ffffff"
          emissiveIntensity={3}
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
    </>
  );
}
