import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { GameEngine } from '../game/GameEngine';

const ELEVATION = 600;
const MARGIN = 40;

/**
 * Top-down orthographic camera, a direct port of Camera.fit()'s "whole
 * maze always visible, no scrolling" math: same margin, same
 * min(availW/worldW, availH/worldH, 1.4) scale cap, just reinterpreted as
 * an orthographic frustum half-size instead of a 2D canvas scale factor.
 * Game-space X,Y maps to world X,Z; up=(0,0,-1) + lookAt straight down
 * keeps the same on-screen orientation as the old 2D canvas (+X right,
 * +Y/+Z down).
 */
export function CameraRig({ engine }: { engine: GameEngine }) {
  const camRef = useRef<THREE.OrthographicCamera>(null);
  const { size } = useThree();

  useFrame(() => {
    const cam = camRef.current;
    if (!cam) return;

    const isMenu = engine.state === 'menu';
    const maze = isMenu ? engine.attractMaze : engine.maze;
    if (!maze) return;

    const availW = size.width - MARGIN * 2;
    const availH = size.height - MARGIN * 2;
    const scale = Math.min(availW / maze.width, availH / maze.height, 1.4);
    const halfW = size.width / 2 / scale;
    const halfH = size.height / 2 / scale;

    if (cam.left !== -halfW || cam.right !== halfW || cam.top !== halfH || cam.bottom !== -halfH) {
      cam.left = -halfW;
      cam.right = halfW;
      cam.top = halfH;
      cam.bottom = -halfH;
      cam.near = 1;
      cam.far = ELEVATION * 2;
      cam.updateProjectionMatrix();
    }

    const shake = isMenu ? { x: 0, y: 0 } : engine.camera.shakeOffset;
    const cx = maze.width / 2 + shake.x;
    const cz = maze.height / 2 + shake.y;
    cam.position.set(cx, ELEVATION, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);
  });

  return <OrthographicCamera ref={camRef} makeDefault position={[0, ELEVATION, 0]} />;
}
