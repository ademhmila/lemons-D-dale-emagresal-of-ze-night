import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CHARACTERS, THEME, type CharacterId } from '../config';
import type { GameEngine } from '../game/GameEngine';
import type { Player } from '../game/Player';
import type { Ghost } from '../game/Ghost';

const MAX_PLAYERS = 10;
const MAX_GHOSTS = 10;
const BODY_HEIGHT = 22;
const CHARACTER_IDS = CHARACTERS.map((c) => c.id);

interface PlayerSlot {
  group: THREE.Group | null;
  bodies: Partial<Record<CharacterId, THREE.Mesh | null>>;
  shield: THREE.Mesh | null;
  aura: THREE.Mesh | null;
}

function applyCharacterVisuals(
  slot: PlayerSlot,
  character: CharacterId,
  pos: { x: number; y: number },
  aim: number,
  color: string,
  shielded: boolean,
  hit: boolean,
  ghostly: boolean,
  tier: number,
) {
  if (!slot.group) return;
  slot.group.visible = true;
  slot.group.position.set(pos.x, BODY_HEIGHT / 2, pos.y);
  slot.group.rotation.y = -aim;
  for (const id of CHARACTER_IDS) {
    const mesh = slot.bodies[id];
    if (!mesh) continue;
    const active = id === character;
    mesh.visible = active;
    if (!active) continue;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.color.set(hit ? '#ffffff' : color);
    mat.emissive.set(color);
    mat.emissiveIntensity = hit ? 2 : 1;
    mat.transparent = ghostly;
    mat.opacity = ghostly ? 0.55 : 1;
  }
  if (slot.shield) slot.shield.visible = shielded;
  if (slot.aura) {
    slot.aura.visible = tier > 0;
    if (tier > 0) {
      slot.aura.scale.setScalar(17 + tier * 5);
      const mat = slot.aura.material as THREE.MeshStandardMaterial;
      mat.color.set(color);
      mat.emissive.set(color);
      mat.emissiveIntensity = 0.5 + tier * 0.45;
      mat.opacity = 0.3 + tier * 0.12;
    }
  }
}

function buildCharacterBody(id: CharacterId) {
  switch (id) {
    case 'explorateur':
      return <coneGeometry args={[9, 20, 10]} />;
    case 'surfeur':
      return <tetrahedronGeometry args={[13, 0]} />;
    case 'dev404':
      return <boxGeometry args={[14, 20, 14]} />;
    case 'conservateur':
      return <cylinderGeometry args={[8, 10, 20, 12]} />;
  }
}

function bodyRotation(id: CharacterId): [number, number, number] {
  return id === 'explorateur' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
}

/** Players (character-shaped, facing aim direction) and Time-Echo ghost clones. */
export function Characters({ engine }: { engine: GameEngine }) {
  const playerSlots = useRef<PlayerSlot[]>([]);
  const ghostSlots = useRef<PlayerSlot[]>([]);
  // Read once per Player instance (match setup), not every frame — per plan decision #7.
  const tierCache = useRef<WeakMap<Player, number>>(new WeakMap());

  useFrame(({ clock }) => {
    const players: Player[] = engine.players ?? [];
    players.forEach((player, i) => {
      const slot = playerSlots.current[i];
      if (!slot) return;
      if (!player.alive) { if (slot.group) slot.group.visible = false; return; }
      let tier = tierCache.current.get(player);
      if (tier === undefined) {
        tier = engine.progress.upgradeTier[player.character] ?? 0;
        tierCache.current.set(player, tier);
      }
      applyCharacterVisuals(slot, player.character, player.pos, player.aimAngle, player.color, player.effects.shield > 0, player.hitFlashTime > 0, false, tier);
      if (slot.shield) slot.shield.rotation.y = clock.elapsedTime * 2;
      if (slot.aura) slot.aura.rotation.y = -clock.elapsedTime * 1.3;
    });
    for (let i = players.length; i < MAX_PLAYERS; i++) {
      const slot = playerSlots.current[i];
      if (slot?.group) slot.group.visible = false;
    }

    const ghosts: Ghost[] = engine.ghosts ?? [];
    ghosts.forEach((ghost, i) => {
      const slot = ghostSlots.current[i];
      if (!slot) return;
      applyCharacterVisuals(slot, 'explorateur', ghost.pos, ghost.aimAngle, ghost.color, false, false, true, 0);
    });
    for (let i = ghosts.length; i < MAX_GHOSTS; i++) {
      const slot = ghostSlots.current[i];
      if (slot?.group) slot.group.visible = false;
    }
  });

  const playerMeshes = useMemo(
    () =>
      Array.from({ length: MAX_PLAYERS }, (_, i) => (
        <group key={i} ref={(g) => { playerSlots.current[i] = { group: g, bodies: playerSlots.current[i]?.bodies ?? {}, shield: playerSlots.current[i]?.shield ?? null, aura: playerSlots.current[i]?.aura ?? null }; }} visible={false}>
          {CHARACTER_IDS.map((id) => (
            <mesh
              key={id}
              ref={(m) => { const slot = playerSlots.current[i] ?? { group: null, bodies: {}, shield: null, aura: null }; slot.bodies[id] = m; playerSlots.current[i] = slot; }}
              rotation={bodyRotation(id)}
              visible={false}
            >
              {buildCharacterBody(id)}
              <meshStandardMaterial emissiveIntensity={1} />
            </mesh>
          ))}
          <mesh position={[8, 2, 0]}>
            <sphereGeometry args={[3, 8, 8]} />
            <meshStandardMaterial color={THEME.colors.textPrimary} emissive={THEME.colors.textPrimary} emissiveIntensity={1.5} />
          </mesh>
          <mesh ref={(m) => { const slot = playerSlots.current[i] ?? { group: null, bodies: {}, shield: null, aura: null }; slot.shield = m; playerSlots.current[i] = slot; }} visible={false}>
            <torusGeometry args={[16, 1.2, 8, 24]} />
            <meshStandardMaterial color={THEME.colors.accentPrimary} emissive={THEME.colors.accentPrimary} emissiveIntensity={1.5} transparent opacity={0.6} />
          </mesh>
          <mesh ref={(m) => { const slot = playerSlots.current[i] ?? { group: null, bodies: {}, shield: null, aura: null }; slot.aura = m; playerSlots.current[i] = slot; }} rotation={[Math.PI / 2, 0, 0]} visible={false}>
            <ringGeometry args={[0.8, 1, 32]} />
            <meshStandardMaterial transparent opacity={0.4} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      )),
    [],
  );

  const ghostMeshes = useMemo(
    () =>
      Array.from({ length: MAX_GHOSTS }, (_, i) => (
        <group key={i} ref={(g) => { ghostSlots.current[i] = { group: g, bodies: ghostSlots.current[i]?.bodies ?? {}, shield: null, aura: null }; }} visible={false}>
          <mesh
            ref={(m) => { const slot = ghostSlots.current[i] ?? { group: null, bodies: {}, shield: null, aura: null }; slot.bodies.explorateur = m; ghostSlots.current[i] = slot; }}
            rotation={bodyRotation('explorateur')}
          >
            {buildCharacterBody('explorateur')}
            <meshStandardMaterial color={THEME.colors.ghost} emissive={THEME.colors.ghost} emissiveIntensity={1} transparent opacity={0.55} />
          </mesh>
        </group>
      )),
    [],
  );

  return (
    <>
      {playerMeshes}
      {ghostMeshes}
    </>
  );
}
