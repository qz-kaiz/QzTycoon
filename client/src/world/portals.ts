import { bakeStatic, isFlaggedStatic } from './bake';
import * as THREE from 'three';
import { ISLAND_CENTERS, PORTALS, PORTAL_BY_ID, PORTAL_RANGE, REGIONS, type PortalDef, type RegionId } from '@qztycoon/shared';

/** True for a cave entrance (goes down into a mine), false for an exit arch. */
export const isEntrance = (def: PortalDef): boolean => def.region !== 'crater' && (def.to.endsWith('_mine') || def.to === 'crater');
import { block, mat } from './blocks';
import { HoverButton, type ButtonInfo } from './HoverButton';
import { signTexture } from './signs';

const ROCK = 0x4f4259;
const ROCK_LIGHT = 0x5a4b62;

export interface CaveEntrance {
  group: THREE.Group;
  update(time: number): void;
  dispose(): void;
}

/**
 * The arched cave mouth at the foot of the volcano: stacked rock, wooden supports, a lava-lit
 * opening and a "Volcano Mine · PvP zone" sign. Local +z points away from the volcano.
 */
export function createCaveEntrance(portal: PortalDef): CaveEntrance {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const dark = mat(0x120a10);
  const wood = mat(0x7a4a2e);
  const woodDark = mat(0x4f2f1d);
  const rock = mat(ROCK);
  const rockLight = mat(ROCK_LIGHT);

  // Rock mass the opening is cut into (reaches back into the slope).
  group.add(block(10.5, 8.2, 5.5, rock, 0, 4.1, -2.4, 0.3));
  group.add(block(8.6, 2.2, 4, rockLight, 0, 8.7, -3, 0.3));
  group.add(block(2.4, 5.5, 2.6, rockLight, -5.2, 2.7, -1.2, 0.3));
  group.add(block(2.4, 4.2, 2.6, rockLight, 5.2, 2.1, -1.2, 0.3));
  // Jamb pillars and lintel.
  for (const s of [-1, 1]) group.add(block(1.5, 5.8, 2.0, rockLight, s * 3.1, 2.9, 0.4, 0.25));
  group.add(block(8.2, 1.4, 2.0, rockLight, 0, 6.3, 0.4, 0.25));
  // The opening: dark tunnel and a hot glow deep inside.
  group.add(block(4.8, 5.3, 1.2, dark, 0, 2.65, 0.1, 0.1));
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xff6a1f, emissive: 0xff6a1f, emissiveIntensity: 1.3, flatShading: true });
  disposables.push(glowMat);
  group.add(block(3.4, 0.3, 1.6, glowMat, 0, 0.18, 0.6, 0.1));
  group.add(block(3.0, 3.4, 0.1, glowMat, 0, 2.0, -0.45, 0.04));
  // Wooden supports.
  for (const s of [-1, 1]) {
    group.add(block(0.4, 5.3, 0.4, wood, s * 2.35, 2.65, 1.2, 0.08));
    const brace = block(0.28, 1.9, 0.28, woodDark, s * 1.9, 4.6, 1.2, 0.05);
    brace.rotation.z = -s * 0.8;
    group.add(brace);
  }
  group.add(block(5.2, 0.45, 0.45, wood, 0, 5.35, 1.2, 0.08));
  // Little lanterns either side.
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a2a, emissiveIntensity: 1.6 });
  disposables.push(lampMat);
  for (const s of [-1, 1]) {
    group.add(block(0.2, 2.2, 0.2, woodDark, s * 4.4, 1.1, 2.1, 0.04));
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), lampMat);
    disposables.push(lamp.geometry);
    lamp.position.set(s * 4.4, 2.5, 2.1);
    group.add(lamp);
  }
  // Boulders at the base.
  for (const [x, z, k] of [
    [-6.2, 1.2, 1.0],
    [6.4, 0.6, 1.3],
    [-4.6, 2.4, 0.7],
    [4.9, 2.7, 0.6],
  ] as const) {
    const b = block(k * 1.6, k * 1.2, k * 1.5, rock, x, k * 0.6, z, 0.3);
    b.rotation.y = x;
    group.add(b);
  }
  // Sign on posts, facing outward, with the crossed swords.
  const tex = signTexture(['Volcano Mine', 'PvP zone'], '#ff4d5e', '⚔️');
  disposables.push(tex);
  const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2 });
  disposables.push(signMat);
  for (const x of [-2.2, 2.2]) group.add(block(0.25, 2.4, 0.25, woodDark, x, 1.2, 4.6, 0.05));
  const board = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.95, 0.2), [woodDark, woodDark, woodDark, woodDark, signMat, woodDark]);
  disposables.push(board.geometry);
  board.position.set(0, 3.0, 4.6);
  board.castShadow = true;
  group.add(board);
  const light = new THREE.PointLight(0xff7a2a, 40, 16, 1.6);
  light.position.set(0, 2.6, 1.8);
  group.add(light);

  const a = Math.atan2(Math.cos(Math.atan2(portal.z, portal.x)), Math.sin(Math.atan2(portal.z, portal.x)));
  group.rotation.y = a;
  // Centre the structure so the opening sits on the portal point, pulled slightly into the slope.
  group.position.set(portal.x - Math.sin(a) * 0.3, 0, portal.z - Math.cos(a) * 0.3);

  const arch = bakeStatic(group, isFlaggedStatic);
  if (arch) {
    group.add(arch.group);
    disposables.push(arch);
  }
  return {
    group,
    update(time) {
      glowMat.emissiveIntensity = 1.2 + Math.sin(time * 2.4) * 0.25;
      lampMat.emissiveIntensity = 1.5 + Math.sin(time * 9) * 0.2;
      light.intensity = 36 + Math.sin(time * 3.1) * 6;
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      light.dispose();
    },
  };
}

export interface PortalContext {
  /** Region of the local player. */
  region(): RegionId | string;
  /** Local player position (world). */
  pos(): { x: number; z: number };
  alive(): boolean;
  /** Phase 6: the Crater Depths are open (eruption phase 'open'). */
  craterOpen?(): boolean;
  enter(id: string): void;
  addButton(b: HoverButton): void;
}

interface PortalEntry {
  def: PortalDef;
  button: HoverButton;
  holder: THREE.Group;
}

/** The two hovering buttons that use the cave entrance and the exit arch. */
export class PortalButtons {
  readonly group = new THREE.Group();
  private readonly entries: PortalEntry[] = [];

  constructor(private readonly ctx: PortalContext) {
    for (const def of PORTALS) {
      const down = isEntrance(def);
      const button = new HoverButton({
        icon: def.to === 'crater' ? '🌋' : down ? '⛏️' : '☀️',
        label: down ? 'ENTER' : 'EXIT',
        info: () => this.info(def),
        onActivate: () => this.ctx.enter(def.id),
        size: 1.05,
        keepIconWhenLocked: true,
        toneDown: def.eruptionOnly,
      });
      if (def.eruptionOnly) button.setState('locked', 'CLOSED');
      const holder = new THREE.Group();
      if (def.to === 'crater') {
        // Hovers right over the crack in the floor.
        holder.position.set(def.x, 0, def.z);
      } else if (down) {
        // In front of the cave mouth, away from the landmark (or the volcano).
        const c = ISLAND_CENTERS[REGIONS[def.to as RegionId].island];
        const len = Math.hypot(def.x - c.x, def.z - c.z) || 1;
        holder.position.set(def.x + ((def.x - c.x) / len) * 1.8, 0, def.z + ((def.z - c.z) / len) * 1.8);
      } else holder.position.set(def.x, 0, def.z + 0.8);
      holder.add(button.root);
      this.group.add(holder);
      ctx.addButton(button);
      this.entries.push({ def, button, holder });
    }
  }

  private craterOpen(): boolean {
    return this.ctx.craterOpen ? this.ctx.craterOpen() : true;
  }

  private near(def: PortalDef): boolean {
    const p = this.ctx.pos();
    return Math.hypot(p.x - def.x, p.z - def.z) <= PORTAL_RANGE + 0.4;
  }

  private info(def: PortalDef): ButtonInfo {
    const down = isEntrance(def);
    if (!this.ctx.alive()) return { title: def.name, body: 'You are knocked out.', action: 'Wait to respawn', state: 'locked' };
    if (def.eruptionOnly) {
      const title = 'Crater Depths';
      const body = 'A lava cavern full of Magma Core, worth $1M an ingot. It is only open while the volcano erupts. PvP is on.';
      if (!this.craterOpen()) return { title, body, action: 'Opens during eruptions', state: 'locked' };
      if (!this.near(def)) return { title, body, action: 'Walk closer to the crack', state: 'locked' };
      return { title, body, action: 'Click or press E to go down', state: 'ready' };
    }
    const title = down ? 'Enter the mine' : def.region === 'crater' ? 'Back up to the mine' : 'Back to the surface';
    const body = down
      ? `${def.name}: monsters, ore and a boss. PvP is on: if a player knocks you out, they take one of your squad dinos.`
      : def.region === 'crater'
        ? 'Climb the tunnel back to the Volcano Mine. The crater seals when the eruption ends, and you will be carried out.'
        : 'Leave the mine and return to the safety of the island.';
    if (!this.near(def)) return { title, body, action: 'Walk closer to the cave', state: 'locked' };
    return { title, body, action: 'Click or press E to go', state: 'ready' };
  }

  update(dt: number, time: number, camera: THREE.Camera): void {
    const region = this.ctx.region();
    for (const e of this.entries) {
      const show = region === e.def.region;
      e.button.root.visible = show;
      e.button.enabled = show;
      if (!show) continue;
      e.button.setState(this.ctx.alive() && this.near(e.def) && (!e.def.eruptionOnly || this.craterOpen()) ? 'ready' : 'locked', e.def.eruptionOnly ? (this.craterOpen() ? 'ENTER' : 'CLOSED') : undefined);
      e.button.update(dt, time, camera, isEntrance(e.def) ? 3.4 : 3.6);
    }
  }

  dispose(): void {
    for (const e of this.entries) e.button.dispose();
    this.group.removeFromParent();
  }
}

void PORTAL_BY_ID;
