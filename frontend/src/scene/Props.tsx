import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { BEAM_COLORS, THEME } from '../config';
import type { GameEngine } from '../game/GameEngine';

const MAX_DOORS = 24;
const MAX_PRISMS = 4;
const MAX_SENSORS = 8;
const MAX_CRYSTALS = 4;

/** The subset of troika-three-text's Text mesh API (behind drei's <Text>) that we drive imperatively. */
interface TroikaTextMesh extends THREE.Object3D {
  text: string;
  sync: (cb?: () => void) => void;
  material: THREE.Material & { color?: THREE.Color };
}

interface DoorSlot {
  ring: THREE.Mesh | null;
  mutantRing: THREE.Mesh | null;
  label: TroikaTextMesh | null;
}

/** Doors, Prisms, Sensors and Phase Crystals — all low-count, so individually pooled meshes. */
export function Props({ engine }: { engine: GameEngine }) {
  const doorSlots = useRef<DoorSlot[]>([]);
  const prismRefs = useRef<(THREE.Mesh | null)[]>([]);
  const sensorRefs = useRef<(THREE.Mesh | null)[]>([]);
  const crystalRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    const maze = engine.state === 'menu' ? null : engine.maze;
    const nowSec = clock.elapsedTime;
    const beatGlow = 1 + engine.beatClock.pulse(nowSec) * 0.5;

    const doors = maze?.doors ?? [];
    doors.forEach((door, i) => {
      const slot = doorSlots.current[i];
      if (!slot?.ring) return;
      const color = engine.doorColor(door);
      const flash = door.mutationFlashT > 0 ? door.mutationFlashT / 0.6 : 0;
      // Mutant doors (mystery/pact/mimic) pulse faster as their mutation countdown nears zero, as a subtle warning.
      const countdownUrgency = door.mutationTimer !== null ? Math.max(0, 1 - door.mutationTimer / 3) : 0;
      const pulseSpeed = 1 + countdownUrgency * 3;
      const pulse = 1 + Math.sin(door.pulsePhase * pulseSpeed) * (0.12 + countdownUrgency * 0.1) + flash * 0.6;
      slot.ring.visible = true;
      slot.ring.position.set(door.pos.x, 10, door.pos.y);
      slot.ring.scale.setScalar(door.radius * pulse * 0.1);
      const mat = slot.ring.material as THREE.MeshStandardMaterial;
      mat.color.set(flash > 0.35 ? '#ffffff' : color);
      mat.emissive.set(flash > 0.35 ? '#ffffff' : color);
      mat.emissiveIntensity = 1.2 * beatGlow + flash * 2.2 + countdownUrgency * 0.8;
      if (slot.mutantRing) {
        slot.mutantRing.visible = door.mutationTimer !== null;
        if (door.mutationTimer !== null) {
          const mScale = door.radius * (1.15 + flash * 0.45 + Math.sin(nowSec * (3 + countdownUrgency * 9)) * 0.08) * 0.1;
          slot.mutantRing.position.set(door.pos.x, 12, door.pos.y);
          slot.mutantRing.rotation.z = nowSec * (1.4 + countdownUrgency * 4.5);
          slot.mutantRing.scale.setScalar(mScale);
          const mMat = slot.mutantRing.material as THREE.MeshStandardMaterial;
          mMat.color.set(countdownUrgency > 0.5 ? '#ffffff' : color);
          mMat.emissive.set(countdownUrgency > 0.5 ? '#ffffff' : color);
          mMat.emissiveIntensity = 0.8 + countdownUrgency * 1.4 + flash * 2;
          mMat.opacity = 0.45 + countdownUrgency * 0.4;
        }
      }
      if (slot.label) {
        slot.label.visible = true;
        slot.label.position.set(door.pos.x, 2, door.pos.y);
        const glyph = engine.doorGlyph(door);
        if (slot.label.text !== glyph) {
          slot.label.text = glyph;
          slot.label.sync();
        }
        slot.label.material?.color?.set(color);
      }
    });
    for (let i = doors.length; i < MAX_DOORS; i++) {
      const slot = doorSlots.current[i];
      if (slot?.ring) slot.ring.visible = false;
      if (slot?.mutantRing) slot.mutantRing.visible = false;
      if (slot?.label) slot.label.visible = false;
    }

    const prisms = maze?.prisms ?? [];
    prisms.forEach((prism, i) => {
      const mesh = prismRefs.current[i];
      if (!mesh) return;
      mesh.visible = true;
      mesh.position.set(prism.pos.x, 20, prism.pos.y);
      mesh.rotation.y = nowSec * 0.8;
      mesh.scale.setScalar(prism.radius);
    });
    for (let i = prisms.length; i < MAX_PRISMS; i++) { const m = prismRefs.current[i]; if (m) m.visible = false; }

    const sensors = maze?.sensors ?? [];
    sensors.forEach((sensor, i) => {
      const mesh = sensorRefs.current[i];
      if (!mesh) return;
      mesh.visible = true;
      mesh.position.set(sensor.pos.x, 12, sensor.pos.y);
      mesh.scale.setScalar(sensor.radius);
      const color = BEAM_COLORS[sensor.color];
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(sensor.lit ? color : '#060814');
      mat.emissive.set(color);
      mat.emissiveIntensity = sensor.lit ? 1.4 : 0.5;
      mat.wireframe = !sensor.lit;
    });
    for (let i = sensors.length; i < MAX_SENSORS; i++) { const m = sensorRefs.current[i]; if (m) m.visible = false; }

    const crystals = maze?.phaseCrystals ?? [];
    crystals.forEach((crystal, i) => {
      const mesh = crystalRefs.current[i];
      if (!mesh) return;
      mesh.visible = true;
      mesh.position.set(crystal.pos.x, 24, crystal.pos.y);
      mesh.rotation.y = nowSec * 1.5;
      mesh.scale.setScalar(crystal.radius);
      const color = crystal.phase === 'cyan' ? THEME.colors.phaseCyan : THEME.colors.phaseMagenta;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(color);
      mat.emissive.set(color);
      mat.emissiveIntensity = 1.3 * beatGlow;
    });
    for (let i = crystals.length; i < MAX_CRYSTALS; i++) { const m = crystalRefs.current[i]; if (m) m.visible = false; }
  });

  const doorMeshes = useMemo(
    () =>
      Array.from({ length: MAX_DOORS }, (_, i) => (
        <group key={i}>
          <mesh
            ref={(m) => { doorSlots.current[i] = { ...doorSlots.current[i], ring: m }; }}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <torusGeometry args={[1, 0.22, 8, 20]} />
            <meshStandardMaterial transparent opacity={0.95} />
          </mesh>
          <mesh
            ref={(m) => { doorSlots.current[i] = { ...doorSlots.current[i], mutantRing: m }; }}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <torusGeometry args={[1.15, 0.08, 6, 16]} />
            <meshStandardMaterial transparent opacity={0.5} />
          </mesh>
          <Text
            ref={(t) => { doorSlots.current[i] = { ...doorSlots.current[i], label: t as unknown as TroikaTextMesh }; }}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={10}
            color={THEME.colors.textPrimary}
            anchorX="center"
            anchorY="middle"
            visible={false}
          >
            {''}
          </Text>
        </group>
      )),
    [],
  );

  const prismMeshes = useMemo(
    () =>
      Array.from({ length: MAX_PRISMS }, (_, i) => (
        <mesh key={i} ref={(m) => { prismRefs.current[i] = m; }} visible={false}>
          <octahedronGeometry args={[0.9, 0]} />
          <meshStandardMaterial color={THEME.colors.textPrimary} emissive={THEME.colors.textPrimary} emissiveIntensity={1.2} />
        </mesh>
      )),
    [],
  );

  const sensorMeshes = useMemo(
    () =>
      Array.from({ length: MAX_SENSORS }, (_, i) => (
        <mesh key={i} ref={(m) => { sensorRefs.current[i] = m; }} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <circleGeometry args={[1, 24]} />
          <meshStandardMaterial transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )),
    [],
  );

  const crystalMeshes = useMemo(
    () =>
      Array.from({ length: MAX_CRYSTALS }, (_, i) => (
        <mesh key={i} ref={(m) => { crystalRefs.current[i] = m; }} visible={false}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial transparent opacity={0.9} />
        </mesh>
      )),
    [],
  );

  return (
    <>
      {doorMeshes}
      {prismMeshes}
      {sensorMeshes}
      {crystalMeshes}
    </>
  );
}
