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

/** Lasers as thin instanced cylinders oriented along their velocity, tinted per-owner via instance color. */
export function LasersInstanced({ engine }: { engine: GameEngine }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const lasers = engine.state === 'menu' ? engine.attractLasers : engine.lasers;

    let idx = 0;
    for (const laser of lasers) {
      if (laser.dead || idx >= MAX_LASERS) continue;
      const speed = Math.hypot(laser.vel.x, laser.vel.y) || 1;
      tmpDir.set(laser.vel.x / speed, 0, laser.vel.y / speed);
      tmpQuat.setFromUnitVectors(UP, tmpDir);
      const length = laser.big ? 5 : 3;
      tmpMatrix.compose(
        new THREE.Vector3(laser.pos.x, LASER_HEIGHT / 2, laser.pos.y),
        tmpQuat,
        new THREE.Vector3(laser.radius, length, laser.radius),
      );
      mesh.setMatrixAt(idx, tmpMatrix);
      mesh.setColorAt(idx, tmpColor.set(laser.color));
      idx++;
    }
    for (; idx < MAX_LASERS; idx++) mesh.setMatrixAt(idx, new THREE.Matrix4().makeScale(0, 0, 0));

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_LASERS]} frustumCulled={false}>
      <cylinderGeometry args={[1, 1, 1, 6]} />
      <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={2} toneMapped={false} />
    </instancedMesh>
  );
}
