import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import * as THREE from 'three';
import { GAME, THEME } from '../config';
import type { GameEngine } from '../game/GameEngine';

/** Ground plane + grid lines, sized to whichever maze is currently active (match or attract-mode). */
export function Floor({ engine }: { engine: GameEngine }) {
  const planeRef = useRef<THREE.Mesh>(null);
  const gridRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const maze = engine.state === 'menu' ? engine.attractMaze : engine.maze;
    if (!maze) return;

    const cx = maze.width / 2;
    const cz = maze.height / 2;

    if (planeRef.current) {
      planeRef.current.position.set(cx, -0.5, cz);
      planeRef.current.scale.set(maze.width, maze.height, 1);
    }
    if (gridRef.current) {
      gridRef.current.position.set(cx, 0, cz);
      gridRef.current.scale.set(maze.width / GAME.cellSize / 10, 1, maze.height / GAME.cellSize / 10);
    }
  });

  return (
    <>
      <mesh ref={planeRef} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={THEME.colors.background} />
      </mesh>
      <group ref={gridRef}>
        <Grid
          args={[10, 10]}
          cellSize={GAME.cellSize}
          cellThickness={0.6}
          cellColor="#2a3a6b"
          sectionColor="#2a3a6b"
          sectionSize={GAME.cellSize}
          sectionThickness={0.6}
          fadeDistance={2000}
          fadeStrength={0}
          infiniteGrid={false}
        />
      </group>
    </>
  );
}
