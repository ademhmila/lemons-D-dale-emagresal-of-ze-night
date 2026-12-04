import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { THEME } from '../config';
import type { GameEngine } from '../game/GameEngine';

/** The subset of troika-three-text's Text mesh API (behind drei's <Text>) that we drive imperatively. */
interface TroikaTextMesh extends THREE.Object3D {
  text: string;
  sync: (cb?: () => void) => void;
  material: THREE.Material & { color?: THREE.Color };
}

/**
 * The glowing EXIT portal and, during the final 25s (or right after a Mimic
 * Door relocates it), a direction arrow pointing P1 toward it — a direct
 * port of Game.ts's old Canvas2D exit marker + compass, which the 3D scene
 * never got after the migration.
 */
export function Exit({ engine }: { engine: GameEngine }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const labelRef = useRef<TroikaTextMesh>(null);
  const arrowRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const maze = engine.state === 'menu' ? null : engine.maze;
    const ring = ringRef.current;
    const arrow = arrowRef.current;
    if (!ring || !arrow) return;

    if (!maze) {
      ring.visible = false;
      if (labelRef.current) labelRef.current.visible = false;
      arrow.visible = false;
      return;
    }

    const nowSec = clock.elapsedTime;
    const pulse = 1 + Math.sin(nowSec * 5) * 0.18;
    ring.visible = true;
    ring.position.set(maze.exit.x, 10, maze.exit.y);
    ring.scale.setScalar(16 * pulse);
    const mat = ring.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 1.6;

    if (labelRef.current) {
      labelRef.current.visible = true;
      labelRef.current.position.set(maze.exit.x, 11, maze.exit.y);
    }

    const p1 = engine.players[0];
    const showArrow = p1 && p1.alive && engine.settings.mode !== 'survival'
      && (engine.exitIndicatorTimeLeft > 0 || engine.timeRemaining <= 25);
    arrow.visible = !!showArrow;
    if (showArrow && p1) {
      const angle = Math.atan2(maze.exit.y - p1.pos.y, maze.exit.x - p1.pos.x);
      const r = p1.radius + 26;
      arrow.position.set(p1.pos.x + Math.cos(angle) * r, 22, p1.pos.y + Math.sin(angle) * r);
      arrow.rotation.y = -angle;
      const arrowMat = arrow.material as THREE.MeshStandardMaterial;
      const color = engine.exitIndicatorTimeLeft > 0 ? THEME.colors.mimic : THEME.colors.exit;
      arrowMat.color.set(color);
      arrowMat.emissive.set(color);
    }
  });

  return (
    <>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.55, 1, 32]} />
        <meshStandardMaterial
          color={THEME.colors.exit}
          emissive={THEME.colors.exit}
          emissiveIntensity={1.6}
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <Text
        ref={labelRef as any}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={7}
        color={THEME.colors.exit}
        anchorX="center"
        anchorY="middle"
        visible={false}
      >
        EXIT
      </Text>
      <mesh ref={arrowRef} rotation={[Math.PI / 2, 0, 0]} visible={false}>
        <coneGeometry args={[8, 18, 3]} />
        <meshStandardMaterial emissiveIntensity={1.4} />
      </mesh>
    </>
  );
}
