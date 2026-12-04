import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import type { GameEngine } from '../game/GameEngine';

const MAX_PARTICLES = 600;
const MAX_SHOCKWAVES = 16;
const MAX_TEXTS = 20;
const FX_HEIGHT = 14;

const tmpColor = new THREE.Color();

/** The subset of troika-three-text's Text mesh API (behind drei's <Text>) that we drive imperatively. */
interface TroikaTextMesh extends THREE.Object3D {
  text: string;
  sync: (cb?: () => void) => void;
  material: THREE.Material & { color?: THREE.Color; opacity?: number };
}

/** GPU-friendly particle burst (Points), pooled shockwave rings, and pooled floating score text. */
export function ParticlesGPU({ engine }: { engine: GameEngine }) {
  const pointsRef = useRef<THREE.Points>(null);
  const shockRefs = useRef<(THREE.Mesh | null)[]>([]);
  const textRefs = useRef<(TroikaTextMesh | null)[]>([]);

  const { positions, colors, geometry } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(MAX_PARTICLES * 3);
    const colors = new Float32Array(MAX_PARTICLES * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { positions, colors, geometry: geo };
  }, []);

  useFrame(() => {
    const particles = engine.state === 'menu' ? engine.attractParticles?.getParticles() : engine.particles.getParticles();
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const colorAttr = geometry.getAttribute('color') as THREE.BufferAttribute;

    let idx = 0;
    for (const p of particles ?? []) {
      if (idx >= MAX_PARTICLES) break;
      const fade = Math.max(0, p.life / p.maxLife);
      positions[idx * 3] = p.pos.x;
      positions[idx * 3 + 1] = FX_HEIGHT;
      positions[idx * 3 + 2] = p.pos.y;
      tmpColor.set(p.color);
      colors[idx * 3] = tmpColor.r * fade;
      colors[idx * 3 + 1] = tmpColor.g * fade;
      colors[idx * 3 + 2] = tmpColor.b * fade;
      idx++;
    }
    for (let i = idx; i < MAX_PARTICLES; i++) {
      positions[i * 3 + 1] = -9999;
    }
    posAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    geometry.setDrawRange(0, Math.max(idx, 1));

    const shockwaves = engine.state === 'menu' ? engine.attractParticles?.getShockwaves() : engine.particles.getShockwaves();
    let sIdx = 0;
    for (const sw of shockwaves ?? []) {
      const mesh = shockRefs.current[sIdx];
      if (!mesh) { sIdx++; continue; }
      const progress = 1 - sw.life / sw.maxLife;
      mesh.visible = true;
      mesh.position.set(sw.pos.x, FX_HEIGHT, sw.pos.y);
      mesh.scale.setScalar(Math.max(0.01, sw.maxRadius * progress));
      const mat = (mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.color.set(sw.color);
      mat.opacity = Math.max(0, 1 - progress);
      sIdx++;
    }
    for (; sIdx < MAX_SHOCKWAVES; sIdx++) { const m = shockRefs.current[sIdx]; if (m) m.visible = false; }

    const texts = engine.state === 'menu' ? engine.attractParticles?.getTexts() : engine.particles.getTexts();
    let tIdx = 0;
    for (const txt of texts ?? []) {
      const obj = textRefs.current[tIdx];
      if (!obj) { tIdx++; continue; }
      const fade = Math.max(0, txt.life / txt.maxLife);
      const rise = (1 - fade) * 30;
      obj.visible = true;
      obj.position.set(txt.pos.x, FX_HEIGHT + 6 + rise, txt.pos.y);
      if (obj.text !== txt.text) {
        obj.text = txt.text;
        obj.sync();
      }
      if (obj.material) {
        obj.material.opacity = fade;
        obj.material.color?.set(txt.color);
      }
      tIdx++;
    }
    for (; tIdx < MAX_TEXTS; tIdx++) { const o = textRefs.current[tIdx]; if (o) o.visible = false; }
  });

  const shockwaveMeshes = useMemo(
    () =>
      Array.from({ length: MAX_SHOCKWAVES }, (_, i) => (
        <mesh key={i} ref={(m) => { shockRefs.current[i] = m; }} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <ringGeometry args={[0.82, 1, 32]} />
          <meshBasicMaterial transparent side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )),
    [],
  );

  const textMeshes = useMemo(
    () =>
      Array.from({ length: MAX_TEXTS }, (_, i) => (
        <Text
          key={i}
          ref={(t) => { textRefs.current[i] = t as unknown as TroikaTextMesh; }}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={9}
          anchorX="center"
          anchorY="middle"
          visible={false}
        >
          {''}
        </Text>
      )),
    [],
  );

  return (
    <>
      <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
        <pointsMaterial size={4} vertexColors transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
      {shockwaveMeshes}
      {textMeshes}
    </>
  );
}
