import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { THEME } from '../config';
import type { GameEngine } from '../game/GameEngine';
import type { WallSegment } from '../types';

const WALL_HEIGHT = 24;
const MAX_SOLID = 500;
const MAX_PHASE = 40;
const MAX_GATE = 10;

const tmpMatrix = new THREE.Matrix4();
const tmpScale = new THREE.Vector3();
const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

function setWallMatrix(mesh: THREE.InstancedMesh, index: number, wall: WallSegment) {
  tmpScale.set(wall.w, WALL_HEIGHT, wall.h);
  tmpMatrix.compose(
    new THREE.Vector3(wall.x + wall.w / 2, WALL_HEIGHT / 2, wall.y + wall.h / 2),
    new THREE.Quaternion(),
    tmpScale,
  );
  mesh.setMatrixAt(index, tmpMatrix);
}

/**
 * Walls: the bulk of plain destructible/indestructible walls are instanced
 * (a maze has up to ~330 segments); the much smaller set of phase-tagged
 * and gate walls, which each need their own per-object opacity/color, are
 * individually pooled meshes instead (counts are low enough that per-draw
 * overhead doesn't matter, and it avoids the per-instance-opacity
 * limitation of InstancedMesh + MeshStandardMaterial).
 */
export function Walls({ engine }: { engine: GameEngine }) {
  const indestructibleRef = useRef<THREE.InstancedMesh>(null);
  const destructibleRef = useRef<THREE.InstancedMesh>(null);
  const phaseRefs = useRef<(THREE.Mesh | null)[]>([]);
  const gateRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    const walls = engine.state === 'menu' ? engine.attractMaze?.walls : engine.maze?.walls;
    if (!walls) return;

    const beatGlow = engine.state === 'menu' ? 1 : 1 + engine.beatClock.pulse(clock.elapsedTime) * 0.5;
    const currentPhase = engine.currentPhase;

    const indestructible = indestructibleRef.current;
    const destructible = destructibleRef.current;
    let iIdx = 0;
    let dIdx = 0;
    let pIdx = 0;
    let gIdx = 0;

    for (const wall of walls) {
      if (wall.phaseTag) {
        const mesh = phaseRefs.current[pIdx++];
        if (!mesh) continue;
        mesh.visible = !wall.destroyed;
        mesh.position.set(wall.x + wall.w / 2, WALL_HEIGHT / 2, wall.y + wall.h / 2);
        mesh.scale.set(wall.w, WALL_HEIGHT, wall.h);
        const active = wall.phaseTag === currentPhase;
        const color = wall.phaseTag === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.set(color);
        mat.emissive.set(color);
        mat.emissiveIntensity = (active ? 1.4 : 0.25) * beatGlow;
        mat.opacity = active ? 1 : 0.22;
        continue;
      }
      if (wall.kind === 'gate') {
        const mesh = gateRefs.current[gIdx++];
        if (!mesh) continue;
        mesh.visible = !wall.destroyed;
        mesh.position.set(wall.x + wall.w / 2, WALL_HEIGHT / 2, wall.y + wall.h / 2);
        mesh.scale.set(wall.w, WALL_HEIGHT, wall.h);
        continue;
      }
      if (wall.kind === 'destructible') {
        if (!destructible) continue;
        if (wall.destroyed || dIdx >= MAX_SOLID) {
          if (dIdx < MAX_SOLID) destructible.setMatrixAt(dIdx++, hiddenMatrix);
          continue;
        }
        setWallMatrix(destructible, dIdx++, wall);
      } else {
        if (!indestructible) continue;
        if (wall.destroyed || iIdx >= MAX_SOLID) {
          if (iIdx < MAX_SOLID) indestructible.setMatrixAt(iIdx++, hiddenMatrix);
          continue;
        }
        setWallMatrix(indestructible, iIdx++, wall);
      }
    }

    // Hide any leftover instances from a previous (larger) maze.
    for (; dIdx < MAX_SOLID; dIdx++) destructible?.setMatrixAt(dIdx, hiddenMatrix);
    for (; iIdx < MAX_SOLID; iIdx++) indestructible?.setMatrixAt(iIdx, hiddenMatrix);
    for (; pIdx < MAX_PHASE; pIdx++) { const m = phaseRefs.current[pIdx]; if (m) m.visible = false; }
    for (; gIdx < MAX_GATE; gIdx++) { const m = gateRefs.current[gIdx]; if (m) m.visible = false; }

    if (indestructible) indestructible.instanceMatrix.needsUpdate = true;
    if (destructible) destructible.instanceMatrix.needsUpdate = true;

    const inGame = engine.state !== 'menu' && engine.state !== 'intro';
    const blackout = !!(inGame && engine.settings.modifiers?.blackout);

    const indestMat = indestructible?.material as THREE.MeshStandardMaterial | undefined;
    if (indestMat) indestMat.emissiveIntensity = (blackout ? 0.14 : 1.1) * beatGlow;
    const destMat = destructible?.material as THREE.MeshStandardMaterial | undefined;
    if (destMat) destMat.emissiveIntensity = (blackout ? 0.28 : 0.85) * beatGlow;
  });

  const phaseMeshes = useMemo(
    () =>
      Array.from({ length: MAX_PHASE }, (_, i) => (
        <mesh key={i} ref={(m) => { phaseRefs.current[i] = m; }} visible={false}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial transparent />
        </mesh>
      )),
    [],
  );

  const gateMeshes = useMemo(
    () =>
      Array.from({ length: MAX_GATE }, (_, i) => (
        <mesh key={i} ref={(m) => { gateRefs.current[i] = m; }} visible={false}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            color={THEME.colors.gate}
            emissive={THEME.colors.gate}
            emissiveIntensity={0.8}
            transparent
            opacity={0.35}
            wireframe
          />
        </mesh>
      )),
    [],
  );

  return (
    <>
      <instancedMesh ref={indestructibleRef} args={[undefined, undefined, MAX_SOLID]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={THEME.colors.wallIndestructible} emissive={THEME.colors.wallIndestructible} emissiveIntensity={1.1} />
      </instancedMesh>
      <instancedMesh ref={destructibleRef} args={[undefined, undefined, MAX_SOLID]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={THEME.colors.wallDestructible} emissive={THEME.colors.wallDestructible} emissiveIntensity={0.85} />
      </instancedMesh>
      {phaseMeshes}
      {gateMeshes}
    </>
  );
}
