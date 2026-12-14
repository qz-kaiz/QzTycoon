import { bakeStatic, isFlaggedStatic } from './bake';
import * as THREE from 'three';
import { DOCK_RANGE, ISLANDS, ISLAND_CENTERS, ISLAND_REGIONS, type IslandId } from '@qztycoon/shared';
import { block, cyl, mat } from './blocks';
import { HoverButton, type ButtonInfo } from './HoverButton';
import { Inst, Tracker } from './decor';
import { signTexture } from './signs';

const PIER_LEN = 27;
const PIER_W = 4.4;
const DECK_Y = 0.5;

export interface DockContext {
  /** Region of the local player. */
  region(): string;
  pos(): { x: number; z: number };
  alive(): boolean;
  /** Open the Travel panel. */
  open(): void;
  addButton(b: HoverButton): void;
}

export interface Dock {
  group: THREE.Group;
  update(dt: number, time: number, camera: THREE.Camera): void;
  dispose(): void;
}

/**
 * A wooden pier reaching out to sea from an island's dock point, with a moored cartoon boat that
 * bobs, a lantern post, a sign and the hovering "Sail" button. Built in world coordinates, so the
 * caller adds it to a group at the world origin.
 */
export function createDock(island: IslandId, ctx: DockContext): Dock {
  const def = ISLANDS[island];
  const center = ISLAND_CENTERS[island];
  const group = new THREE.Group();
  const tracker = new Tracker();
  // Local +z points out to sea, away from the island centre.
  let ox = def.dock.x - center.x;
  let oz = def.dock.z - center.z;
  const len = Math.hypot(ox, oz) || 1;
  ox /= len;
  oz /= len;
  group.position.set(def.dock.x, 0, def.dock.z);
  group.rotation.y = Math.atan2(ox, oz);

  const wood = mat(0x9a6a3f);
  const woodDark = mat(0x5e3b25);
  const rope = mat(0xd9c28a);

  // Deck planks (z from -3 on land to PIER_LEN).
  const planks = new Inst(new THREE.BoxGeometry(PIER_W, 0.22, 0.86), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })), 40, group, tracker);
  for (let i = 0, z = -3; z < PIER_LEN; z += 0.92, i++) {
    planks.addMix(0, DECK_Y, z, 1, 1, 1, 0, 0x9a6a3f, 0x7d5230, (i * 37 % 10) / 10);
  }
  planks.done();
  planks.mesh.castShadow = true;
  // Two long beams under the deck.
  for (const x of [-1.7, 1.7]) group.add(block(0.3, 0.3, PIER_LEN + 3.2, woodDark, x, DECK_Y - 0.26, (PIER_LEN - 3) / 2, 0.05));
  // Posts down into the water every few blocks, with rope rails on top.
  const posts = new Inst(new THREE.CylinderGeometry(0.2, 0.24, 3.4, 7), tracker.track(new THREE.MeshStandardMaterial({ color: 0x5e3b25, flatShading: true })), 20, group, tracker, true);
  const caps = new Inst(new THREE.BoxGeometry(0.46, 0.18, 0.46), tracker.track(new THREE.MeshStandardMaterial({ color: 0xc89a5c, flatShading: true })), 20, group, tracker);
  for (let z = -1; z < PIER_LEN; z += 3.6) {
    for (const x of [-PIER_W / 2 + 0.1, PIER_W / 2 - 0.1]) {
      posts.add(x, DECK_Y + 0.55 - 1.7 + 1.0, z, 1, 1, 1);
      caps.add(x, DECK_Y + 1.28, z, 1, 1, 1);
    }
  }
  posts.done();
  caps.done();
  for (const x of [-PIER_W / 2 + 0.1, PIER_W / 2 - 0.1]) group.add(block(0.1, 0.1, PIER_LEN - 1.5, rope, x, DECK_Y + 1.0, (PIER_LEN - 3) / 2 - 0.2, 0.03));

  // Lantern post near the land end and a "Docks" sign facing the island.
  const lampMat = tracker.track(new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xffa21a, emissiveIntensity: 1.6 }));
  group.add(block(0.22, 3.0, 0.22, woodDark, 1.9, DECK_Y + 1.5, 1.2, 0.05));
  const lamp = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(0.55, 0.55, 0.55)), lampMat);
  lamp.position.set(1.9, DECK_Y + 3.2, 1.2);
  group.add(lamp);
  group.add(block(0.9, 0.12, 0.9, woodDark, 1.9, DECK_Y + 3.55, 1.2, 0.04));
  const tex = tracker.track(signTexture(['Docks', 'Sail to other islands'], '#4fc3f7', '⛵'));
  const signMat = tracker.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2 }));
  const board = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(4.2, 1.575, 0.18)), [woodDark, woodDark, woodDark, woodDark, signMat, woodDark]);
  board.position.set(-2.3, DECK_Y + 3.4, -1.6);
  board.rotation.y = Math.PI; // faces back toward the island
  board.castShadow = true;
  group.add(board);
  for (const x of [-3.9, -0.7]) group.add(block(0.22, 3.6, 0.22, woodDark, x, DECK_Y + 1.8, -1.6, 0.05));

  // The moored boat beside the pier's far end.
  const boat = new THREE.Group();
  const hull = mat(0xc8602f);
  const hullLight = mat(0xe58a46);
  const cream = mat(0xfff0d0);
  boat.add(block(2.1, 0.5, 5.0, hull, 0, 0.25, 0, 0.18));
  boat.add(block(2.5, 0.35, 4.6, hullLight, 0, 0.62, -0.1, 0.16));
  const bow = block(1.5, 0.5, 1.5, hull, 0, 0.5, 2.9, 0.18);
  bow.rotation.y = Math.PI / 4;
  boat.add(bow);
  boat.add(block(1.7, 0.18, 3.6, mat(0x8a5a3a), 0, 0.84, -0.2, 0.05));
  boat.add(cyl(0.1, 0.12, 4.2, woodDark, 0, 2.7, 0.2, 7));
  const sail = block(0.1, 2.7, 2.3, cream, 0, 3.0, -0.8, 0.05);
  sail.rotation.x = 0.05;
  boat.add(sail);
  boat.add(block(0.12, 0.45, 2.3, mat(0xe5484d), 0, 3.0, -0.8, 0.04));
  const flag = block(0.08, 0.5, 0.9, mat(0xffd23f), 0, 4.65, 0.6, 0.03);
  boat.add(flag);
  boat.add(block(0.5, 0.5, 0.5, mat(0x7a4a2e), 0.5, 1.15, 1.2, 0.08));
  boat.position.set(4.6, -0.55, 21);
  boat.rotation.y = 0.12;
  group.add(boat);
  // Mooring rope from the deck to the boat.
  const mooring = block(0.07, 0.07, 3.2, rope, 2.6, DECK_Y + 0.35, 20.2, 0.02);
  mooring.rotation.y = -0.55;
  group.add(mooring);

  // Bake in separate local frames so the hull still rocks and the pennant flutters.
  boat.userData.noBake = true;
  const deck = bakeStatic(group, isFlaggedStatic);
  delete boat.userData.noBake;
  const hullBake = bakeStatic(boat, (mesh) => mesh !== flag && isFlaggedStatic(mesh));
  if (deck) group.add(tracker.track(deck).group);
  if (hullBake) boat.add(tracker.track(hullBake).group);

  // Sail button.
  const here = ISLAND_REGIONS[island].surface;
  const near = () => {
    const p = ctx.pos();
    return Math.hypot(p.x - def.dock.x, p.z - def.dock.z) <= DOCK_RANGE;
  };
  const info = (): ButtonInfo => {
    const title = 'Sail to another island';
    const body = 'Take the boat to a new island. Wild dinos, rich ore and new mines wait there.';
    if (!ctx.alive()) return { title, body: 'You are knocked out.', action: 'Wait to respawn', state: 'locked' };
    if (!near()) return { title, body, action: 'Walk closer to the dock', state: 'locked' };
    return { title, body, action: 'Click or press E to choose where', state: 'ready' };
  };
  const button = new HoverButton({ icon: '⛵', label: 'SAIL', info, onActivate: () => ctx.open(), size: 1.05, keepIconWhenLocked: true });
  const anchor = new THREE.Group();
  anchor.position.set(0, 0, 0.6);
  anchor.add(button.root);
  group.add(anchor);
  ctx.addButton(button);

  const phase = island.length;
  return {
    group,
    update(dt, time, camera) {
      lampMat.emissiveIntensity = 1.5 + Math.sin(time * 5 + phase) * 0.2;
      boat.position.y = -0.55 + Math.sin(time * 1.3 + phase) * 0.1;
      boat.rotation.z = Math.sin(time * 1.1 + phase) * 0.045;
      boat.rotation.x = Math.sin(time * 0.9 + 1) * 0.03;
      flag.rotation.y = Math.sin(time * 4) * 0.25;
      const show = ctx.region() === here;
      button.root.visible = show;
      button.enabled = show;
      if (!show) return;
      button.setState(ctx.alive() && near() ? 'ready' : 'locked');
      button.update(dt, time, camera, 3.5);
    },
    dispose() {
      group.removeFromParent();
      button.dispose();
      tracker.dispose();
    },
  };
}
