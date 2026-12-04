import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { GameEngine } from '../game/GameEngine';

const ELEVATION = 600;
const MARGIN = 40;

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hitPoint = new THREE.Vector3();
const desiredPos = new THREE.Vector3();
const desiredLook = new THREE.Vector3();

/**
 * Dual Three.js camera rig supporting instant switching ([V] or HUD button) between:
 *  - 'tactical': top-down OrthographicCamera showing the entire arena
 *  - 'action': tilted PerspectiveCamera smoothly tracking Player 1 in 3D
 * Also projects the mouse cursor onto the y=0 ground plane via Raycaster so
 * laser aiming stays exact in both orthographic and tilted perspective views.
 */
export function CameraRig({ engine }: { engine: GameEngine }) {
  const orthoRef = useRef<THREE.OrthographicCamera>(null);
  const perspRef = useRef<THREE.PerspectiveCamera>(null);
  const currentLook = useRef(new THREE.Vector3(400, 0, 300));
  const lastMode = useRef<'tactical' | 'action'>('tactical');
  const { size, set } = useThree();

  useFrame((_, dt) => {
    const ortho = orthoRef.current;
    const persp = perspRef.current;
    if (!ortho || !persp) return;

    const isMenu = engine.state === 'menu' || engine.state === 'intro';
    const maze = isMenu ? engine.attractMaze : engine.maze;
    if (!maze) return;

    const useAction = !isMenu && engine.cameraMode === 'action';
    const targetMode: 'tactical' | 'action' = useAction ? 'action' : 'tactical';
    if (lastMode.current !== targetMode) {
      lastMode.current = targetMode;
      set({ camera: useAction ? persp : ortho });
      if (useAction) {
        const focal = engine.players[0]?.pos ?? { x: maze.width / 2, y: maze.height / 2 };
        persp.position.set(focal.x, 260, focal.y + 220);
        currentLook.current.set(focal.x, 0, focal.y - 16);
      }
    }

    const shake = isMenu ? { x: 0, y: 0 } : engine.camera.shakeOffset;

    if (!useAction) {
      const availW = Math.max(100, size.width - MARGIN * 2);
      const availH = Math.max(100, size.height - MARGIN * 2);
      const scale = Math.min(availW / maze.width, availH / maze.height, 1.4);
      const halfW = size.width / 2 / scale;
      const halfH = size.height / 2 / scale;

      if (ortho.left !== -halfW || ortho.right !== halfW || ortho.top !== halfH || ortho.bottom !== -halfH) {
        ortho.left = -halfW;
        ortho.right = halfW;
        ortho.top = halfH;
        ortho.bottom = -halfH;
        ortho.near = 1;
        ortho.far = ELEVATION * 2;
        ortho.updateProjectionMatrix();
      }

      const cx = maze.width / 2 + shake.x;
      const cz = maze.height / 2 + shake.y;
      ortho.position.set(cx, ELEVATION, cz);
      ortho.up.set(0, 0, -1);
      ortho.lookAt(cx, 0, cz);
    } else {
      const aspect = size.width / Math.max(1, size.height);
      if (Math.abs(persp.aspect - aspect) > 0.001) {
        persp.aspect = aspect;
        persp.updateProjectionMatrix();
      }
      const focal = engine.players[0]?.pos ?? { x: maze.width / 2, y: maze.height / 2 };
      const lerpFactor = 1 - Math.exp(-8 * Math.min(0.05, dt || 0.016));
      desiredPos.set(focal.x + shake.x, 235, focal.y + 205 + shake.y);
      desiredLook.set(focal.x + shake.x * 0.4, 0, focal.y - 18 + shake.y * 0.4);
      persp.position.lerp(desiredPos, lerpFactor);
      currentLook.current.lerp(desiredLook, lerpFactor);
      persp.up.set(0, 1, 0);
      persp.lookAt(currentLook.current);
    }

    // Raycast mouse cursor onto y=0 arena plane for accurate aiming in any camera mode.
    if (size.width > 0 && size.height > 0) {
      ndc.set(
        (engine.input.mouse.x / size.width) * 2 - 1,
        -(engine.input.mouse.y / size.height) * 2 + 1,
      );
      const activeCam = useAction ? persp : ortho;
      engine.activeCamera = activeCam;
      raycaster.setFromCamera(ndc, activeCam);
      if (raycaster.ray.intersectPlane(GROUND_PLANE, hitPoint)) {
        engine.worldMouse = { x: hitPoint.x, y: hitPoint.z };
      }
    }
  });

  return (
    <>
      <OrthographicCamera ref={orthoRef} makeDefault position={[0, ELEVATION, 0]} />
      <PerspectiveCamera ref={perspRef} fov={52} near={5} far={2500} position={[0, 240, 200]} />
    </>
  );
}
