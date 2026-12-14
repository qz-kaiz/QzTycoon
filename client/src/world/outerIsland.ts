import * as THREE from 'three';
import {
  ISLANDS,
  ISLAND_CENTERS,
  ISLAND_RADIUS,
  ROCK_COUNT,
  WILD_SPAWNS,
  WILD_WANDER_RADIUS,
  PORTALS,
  REGIONS,
  rockLayout,
  type IslandId,
} from '@qztycoon/shared';
import { Inst, Tracker, createMotes, leafBreeze, rng, type Circle2, type Motes } from './decor';
import { createGiantTree, createSunkenTemple, type Landmark } from './landmarks';
import { bakeStatic, isFlaggedStatic } from './bake';
import { block, mat } from './blocks';
import { createSky, type SkyColors } from './sky';

export type OuterId = 'jungle' | 'swamp';

export interface OuterIsland {
  /** At the world origin: sky, sea, the island at its centre, and (added by the caller) the dock. */
  group: THREE.Group;
  colliders: THREE.Object3D[];
  background: THREE.Color;
  fog: THREE.Fog;
  update(time: number, camera: THREE.Camera): void;
  dispose(): void;
}

interface Look {
  sea: number;
  shallow: number;
  sand: number;
  ground: number;
  patches: number[];
  sky: SkyColors;
  fogNear: number;
  fogFar: number;
}

export const OUTER_LOOKS: Record<OuterId, Look> = {
  jungle: {
    sea: 0x1fb0b0,
    shallow: 0x66e0c8,
    sand: 0xf0d9a0,
    ground: 0x4d9a3a,
    patches: [0x5fae45, 0x3f8a3a, 0x7ec24f, 0x2f7a35],
    sky: { top: 0x34a8d8, horizon: 0xfff0c0, fog: 0xcfe9d2 },
    fogNear: 90,
    fogFar: 250,
  },
  swamp: {
    sea: 0x3a8574,
    shallow: 0x6fb09a,
    sand: 0x9a8a5a,
    ground: 0x43644e,
    patches: [0x4a5530, 0x3a4528, 0x6a6a3a, 0x42603a],
    sky: { top: 0x6c8f8a, horizon: 0xc8d4a0, fog: 0xa4b8a0 },
    fogNear: 49,
    fogFar: 150,
  },
};

const R = ISLAND_RADIUS;

/** Keep-clear circles (island-local) so decor never sits on rocks, wild dino spots, paths or the cave. */
function keepClearFor(island: OuterId): Circle2[] {
  const c = ISLAND_CENTERS[island];
  const out: Circle2[] = [];
  const region = REGIONS[island].id;
  for (let i = 0; i < ROCK_COUNT; i++) {
    const l = rockLayout(i);
    if (l.region === region) out.push({ x: l.x - c.x, z: l.z - c.z, r: 2.6 });
  }
  for (const w of WILD_SPAWNS) if (w.region === region) out.push({ x: w.x - c.x, z: w.z - c.z, r: WILD_WANDER_RADIUS + 1.5 });
  for (const o of REGIONS[island].obstacles) out.push({ x: o.x - c.x, z: o.z - c.z, r: o.r + 1.8 });
  out.push({ x: 0, z: 0, r: 11 });
  const portal = PORTALS.find((p) => p.id === `${island}_mine_in`)!;
  out.push({ x: portal.x - c.x, z: portal.z - c.z, r: 5 });
  for (const p of pathPoints(island)) out.push({ x: p.x, z: p.z, r: 1.8 });
  return out;
}

/** Stepping points from the boat landing toward the cave (island-local). */
function pathPoints(island: OuterId): { x: number; z: number }[] {
  const c = ISLAND_CENTERS[island];
  const a = ISLANDS[island].arrive;
  const portal = PORTALS.find((p) => p.id === `${island}_mine_in`)!;
  const from = { x: a.x - c.x, z: a.z - c.z };
  const to = { x: portal.x - c.x - 1, z: portal.z - c.z + 1.5 };
  const mid = { x: (from.x + to.x) / 2 - 2, z: (from.z + to.z) / 2 + 9 };
  const pts: { x: number; z: number }[] = [];
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * mid.x + t * t * to.x;
    const z = (1 - t) * (1 - t) * from.z + 2 * (1 - t) * t * mid.z + t * t * to.z;
    pts.push({ x, z });
  }
  return pts;
}

function clearAt(list: readonly Circle2[], x: number, z: number, pad = 0): boolean {
  for (const c of list) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
  return true;
}

/**
 * A round outer island: sea to the horizon, sandy beach ring, ground, instanced decor, the landmark
 * (Giant Tree or Sunken Temple) at its centre, a path from the landing to the cave and drifting
 * motes. Everything repeated is instanced.
 */
export function createOuterIsland(island: OuterId): OuterIsland {
  const look = OUTER_LOOKS[island];
  const center = ISLAND_CENTERS[island];
  const tracker = new Tracker();
  const root = new THREE.Group();
  const isle = new THREE.Group();
  isle.position.set(center.x, 0, center.z);
  root.add(isle);
  const updateSky = createSky(root, look.sky);
  const rand = rng(island === 'jungle' ? 2024 : 3033);
  const clear = keepClearFor(island);
  const colliders: THREE.Object3D[] = [];
  const updates: ((time: number) => void)[] = [];
  const jungle = island === 'jungle';

  // ---- Sea, shallows, foam
  const sea = new THREE.Mesh(tracker.track(new THREE.CircleGeometry(700, 40)), tracker.track(new THREE.MeshStandardMaterial({ color: look.sea, roughness: 0.3, metalness: 0.05 })));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -1.1;
  sea.receiveShadow = true;
  isle.add(sea);
  const shallows = new THREE.Mesh(tracker.track(new THREE.RingGeometry(50, 86, 56)), tracker.track(new THREE.MeshStandardMaterial({ color: look.shallow, transparent: true, opacity: 0.55, roughness: 0.3 })));
  shallows.rotation.x = -Math.PI / 2;
  shallows.position.y = -1.05;
  isle.add(shallows);
  const foamMat = tracker.track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
  const foam = new THREE.Mesh(tracker.track(new THREE.RingGeometry(58.2, 59.6, 64)), foamMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = -1.0;
  isle.add(foam);

  // ---- Beach (outside) and ground (walkable top is y = 0)
  const beach = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(54, 59, 1.6, 64)), tracker.track(new THREE.MeshStandardMaterial({ color: look.sand, flatShading: true, roughness: 1 })));
  beach.position.y = -1.15;
  beach.receiveShadow = true;
  isle.add(beach);
  const ground = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(R + 0.8, R + 2, 2, 64)), tracker.track(new THREE.MeshStandardMaterial({ color: look.ground, flatShading: true, roughness: 1 })));
  ground.position.y = -1;
  ground.receiveShadow = true;
  isle.add(ground);
  // Sandy ring where the grass meets the beach.
  const sandRing = new THREE.Mesh(
    tracker.track(new THREE.RingGeometry(R - 5.5, R + 0.8, 64)),
    tracker.track(new THREE.MeshStandardMaterial({ color: look.sand, flatShading: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 })),
  );
  sandRing.rotation.x = -Math.PI / 2;
  sandRing.position.y = 0.015;
  sandRing.receiveShadow = true;
  isle.add(sandRing);

  // Colour patches on the ground.
  const patches = new Inst(new THREE.CylinderGeometry(1, 1, 0.04, 6), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 })), 120, isle, tracker);
  for (let tries = 0; !patches.full && tries < 800; tries++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * (R - 7);
    const size = 1.2 + rand() * 3;
    patches.add(Math.cos(a) * d, 0.03, Math.sin(a) * d, size, 1, size * (0.6 + rand() * 0.6), rand() * 3, look.patches[Math.floor(rand() * look.patches.length)]);
  }
  patches.done();

  // ---- Path of stepping stones (jungle) or planks (swamp) from the landing to the cave
  const path = pathPoints(island);
  const tiles = new Inst(new THREE.BoxGeometry(1.5, 0.1, 1.2), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })), 60, isle, tracker);
  path.forEach((p, i) => {
    const next = path[Math.min(path.length - 1, i + 1)]!;
    const prev = path[Math.max(0, i - 1)]!;
    const yaw = Math.atan2(next.x - prev.x, next.z - prev.z);
    for (const side of [-0.85, 0.85]) {
      const jx = (rand() - 0.5) * 0.3;
      tiles.addMix(p.x + Math.cos(yaw) * side + jx, 0.06, p.z - Math.sin(yaw) * side, 1, 1, 1, yaw + (rand() - 0.5) * 0.4, jungle ? 0xb3a58b : 0x7d6a45, jungle ? 0x8f8368 : 0x5c4c30, rand());
    }
  });
  tiles.done();

  // ---- Landmark in the middle
  const landmark: Landmark = jungle ? createGiantTree() : createSunkenTemple();
  isle.add(landmark.group);
  colliders.push(...landmark.colliders);

  // ---- Decor shared by both islands: drifting motes, mist
  const motes: Motes = createMotes(tracker, isle, jungle ? { count: 130, radius: R - 4, color: 0xfff0a0, size: 0.7, minY: 0.8, maxY: 8, seed: 11 } : { count: 120, radius: R - 4, color: 0xd6ff7a, size: 0.8, minY: 0.5, maxY: 4, seed: 12, blink: true });
  updates.push((t) => motes.update(t));

  if (jungle) buildJungleDecor();
  else buildSwampDecor();

  function place(count: number, minR: number, maxR: number, pad: number, fn: (x: number, z: number, i: number) => void): void {
    let n = 0;
    for (let tries = 0; n < count && tries < count * 25; tries++) {
      const a = rand() * Math.PI * 2;
      const d = minR + Math.sqrt(rand()) * (maxR - minR);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!clearAt(clear, x, z, pad)) continue;
      fn(x, z, n++);
    }
  }

  function buildJungleDecor(): void {
    const trees = REGIONS.jungle.obstacles.slice(1).map((o) => ({ x: o.x - center.x, z: o.z - center.z, r: o.r }));
    // Big jungle trees where the obstacles are: trunk = collision radius, big canopy.
    const trunks = new Inst(new THREE.CylinderGeometry(0.72, 1.0, 1, 7), tracker.track(new THREE.MeshStandardMaterial({ color: 0x74502f, flatShading: true, roughness: 1 })), 24, isle, tracker, true);
    const crowns = new Inst(new THREE.IcosahedronGeometry(1, 1), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })), 60, isle, tracker, true);
    const hang = new Inst(new THREE.BoxGeometry(0.14, 1, 0.14), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true })), 80, isle, tracker);
    trees.forEach((t, i) => {
      const h = 9 + (i % 3) * 1.6;
      trunks.add(t.x, h / 2, t.z, 1.1, h, 1.1, rand() * 3, undefined, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05);
      trunks.add(t.x, 0.5, t.z, 1.5, 1.2, 1.5, rand() * 3);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rand();
        const d = k === 0 ? 0 : 2.6 + rand() * 1.2;
        const s = k === 0 ? 4.4 : 3 + rand() * 1.4;
        crowns.addMix(t.x + Math.cos(a) * d, h - (k === 0 ? 0 : 1.2) + rand() * 0.8, t.z + Math.sin(a) * d, s, s * 0.55, s, rand() * 3, 0x2f8a3e, 0x66b84e, rand());
      }
      for (let k = 0; k < 8; k++) {
        const a = rand() * Math.PI * 2;
        const len = 2 + rand() * 4;
        hang.addMix(t.x + Math.cos(a) * 3.4, h - 1.5 - len / 2, t.z + Math.sin(a) * 3.4, 1, len, 1, 0, 0x3f7a2e, 0x8fc447, rand());
      }
    });
    // Palms around the beach (outside the walkable circle).
    const palmTrunks = new Inst(new THREE.CylinderGeometry(0.22, 0.34, 1, 6), tracker.track(new THREE.MeshStandardMaterial({ color: 0x9a7448, flatShading: true })), 20, isle, tracker, true);
    const fronds = new Inst(new THREE.OctahedronGeometry(1), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true })), 216, isle, tracker, true);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rand() * 0.2;
      const d = R + 2.8 + rand() * 3.5;
      const h = 4.5 + rand() * 2.5;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const tilt = 0.12 * (i % 2 ? 1 : -1);
      const tip = x - Math.sin(tilt) * h * 0.5;
      palmTrunks.add(x, h / 2 - 0.4, z, 1, h, 1, 0, undefined, 0, tilt);
      for (let k = 0; k < 6; k++) {
        const fa = (k / 6) * Math.PI * 2 + rand() * 0.4;
        const yaw = Math.PI / 2 - fa;
        const tone = rand();
        fronds.addMix(tip + Math.cos(fa) * 0.8, h - 0.18, z + Math.sin(fa) * 0.8, 0.55, 0.18, 1.22, yaw, 0x21865a, 0x94c850, tone, -0.29);
        fronds.addMix(tip + Math.cos(fa) * 2.04, h - 0.48, z + Math.sin(fa) * 2.04, 0.45, 0.14, 1.07, yaw, 0x449841, 0xc5df63, tone, 0.7);
      }
    }
    palmTrunks.done();
    fronds.done();
    trunks.done();
    crowns.done();
    hang.done();
    // Ferns (clusters of leaning leaves), bushes, flowers, mossy rocks.
    const fern = new Inst(new THREE.ConeGeometry(0.28, 1.2, 4), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })), 640, isle, tracker);
    place(150, 8, R - 3, 0.8, (x, z) => {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + rand();
        fern.addMix(x + Math.cos(a) * 0.3, 0.4, z + Math.sin(a) * 0.3, 1, 0.8 + rand() * 0.8, 1, -a, 0x2f8a35, 0x72c24c, rand(), 0.9, 0);
      }
    });
    fern.done();
    updates.push(leafBreeze(fern, 0.22));
    const bushes = new Inst(new THREE.IcosahedronGeometry(1, 0), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 })), 70, isle, tracker, true);
    place(70, 9, R - 3, 1.2, (x, z) => {
      const s = 0.8 + rand() * 0.9;
      bushes.addMix(x, s * 0.55, z, s * 1.3, s * 0.85, s * 1.2, rand() * 3, 0x2a7a35, 0x62b048, rand());
    });
    bushes.done();
    const stems = new Inst(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 4), tracker.track(new THREE.MeshStandardMaterial({ color: 0x3f8a35, flatShading: true })), 110, isle, tracker);
    const heads = new Inst(new THREE.SphereGeometry(0.17, 6, 5), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, emissive: 0x222222 })), 110, isle, tracker);
    const FLOWER = [0xff5a7a, 0xffd23f, 0xff9ad0, 0xffffff, 0xff8a2a];
    place(110, 8, R - 3, 0.6, (x, z, i) => {
      stems.add(x, 0.25, z, 1, 1, 1);
      heads.add(x, 0.55, z, 1, 1, 1, 0, FLOWER[i % FLOWER.length]);
    });
    stems.done();
    heads.done();
    const mossy = new Inst(new THREE.DodecahedronGeometry(1, 0), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 })), 30, isle, tracker, true);
    place(30, 10, R - 2, 1.4, (x, z) => {
      const s = 0.5 + rand() * 1.1;
      mossy.addMix(x, s * 0.35, z, s, s * 0.7, s, rand() * 3, 0x7d8a70, 0x4f7a3a, rand(), rand() * 0.3, 0);
    });
    mossy.done();

    // A little pond with a waterfall trickling over a mossy ledge.
    const pond = new THREE.Group();
    pond.position.set(-33, 0, 19);
    const water = tracker.track(new THREE.MeshStandardMaterial({ color: 0x3fc3d8, emissive: 0x137a8a, emissiveIntensity: 0.5, roughness: 0.2, transparent: true, opacity: 0.88 }));
    const disc = new THREE.Mesh(tracker.track(new THREE.CircleGeometry(3.8, 16)), water);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.05;
    pond.add(disc);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const s = 0.55 + (i % 3) * 0.25;
      pond.add(block(s * 1.4, s, s * 1.2, mat(i % 2 ? 0x8a9480 : 0x6b7a62), Math.cos(a) * 4.0, s * 0.4, Math.sin(a) * 4.0, 0.2));
    }
    pond.add(block(3.6, 3.2, 2.2, mat(0x6b7a62), -2.6, 1.6, 3.2, 0.35));
    pond.add(block(3.0, 0.5, 1.9, mat(0x4f7a3a), -2.6, 3.2, 3.2, 0.2));
    const fallTex = tracker.track(waterfallTexture());
    const fall = new THREE.Mesh(tracker.track(new THREE.PlaneGeometry(1.5, 3.1)), tracker.track(new THREE.MeshStandardMaterial({ map: fallTex, emissive: 0x9ae8ff, emissiveMap: fallTex, emissiveIntensity: 0.4, transparent: true, opacity: 0.9, side: THREE.DoubleSide })));
    fall.position.set(-2.6, 1.65, 2.05);
    pond.add(fall);
    isle.add(pond);
    updates.push((t) => {
      fallTex.offset.y = -t * 0.8;
      water.emissiveIntensity = 0.45 + Math.sin(t * 1.4) * 0.1;
    });
  }

  function buildSwampDecor(): void {
    // Shallow murky pools (walkable decor), lily pads and reeds around them.
    const poolMat = tracker.track(new THREE.MeshStandardMaterial({ color: 0x2f6a5a, emissive: 0x15463c, emissiveIntensity: 0.55, roughness: 0.15, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
    const pools = new Inst(new THREE.CircleGeometry(1, 16), poolMat, 12, isle, tracker);
    const poolList: { x: number; z: number; r: number }[] = [];
    place(10, 12, R - 6, 2.4, (x, z) => {
      if (!clearAt(poolList.map((p) => ({ x: p.x, z: p.z, r: p.r + 2 })), x, z)) return;
      const r = 2.2 + rand() * 2.8;
      if (!clearAt(clear, x, z, r)) return;
      poolList.push({ x, z, r });
        // CircleGeometry is an XY disc before its rotation onto the ground.
        pools.add(x, 0.05, z, r, r * (0.85 + rand() * 0.15), 1, rand() * 3, undefined, -Math.PI / 2);
    });
    pools.done();
    const pads = new Inst(new THREE.CircleGeometry(0.5, 10, 0.17, Math.PI * 2 - 0.34), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 })), 90, isle, tracker);
    const reedsBox = new Inst(new THREE.BoxGeometry(0.07, 1, 0.07), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 })), 420, isle, tracker);
    const tips = new Inst(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 5), tracker.track(new THREE.MeshStandardMaterial({ color: 0x4a3220, flatShading: true })), 140, isle, tracker);
    const reedMatrix = new THREE.Matrix4();
    const reedTip = new THREE.Vector3();
    for (const p of poolList) {
      for (let k = 0; k < 6; k++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * p.r * 0.85;
        pads.addMix(p.x + Math.cos(a) * d, 0.09, p.z + Math.sin(a) * d, 1, 1, 1, rand() * 3, 0x3f8a3a, 0x72a84a, rand(), -Math.PI / 2);
      }
      for (let k = 0; k < 26; k++) {
        const a = rand() * Math.PI * 2;
        const d = p.r * (0.95 + rand() * 0.35);
        const h = 1.1 + rand() * 1.3;
        const x = p.x + Math.cos(a) * d;
        const z = p.z + Math.sin(a) * d;
        const tone = rand(), rx = (rand() - 0.5) * 0.25, rz = (rand() - 0.5) * 0.25;
        reedsBox.addMix(x, h / 2, z, 1, h, 1, 0, 0x6f8a3a, 0xb0a460, tone, rx, rz);
        if (k % 4 === 0) {
          reedsBox.mesh.getMatrixAt(reedsBox.count - 1, reedMatrix);
          reedTip.set(0, 0.5, 0).applyMatrix4(reedMatrix);
          tips.add(reedTip.x, reedTip.y, reedTip.z, 1, 1, 1, 0, undefined, rx, rz);
        }
      }
    }
    place(60, 8, R - 3, 1.0, (x, z) => {
      const h = 1.0 + rand() * 1.2;
      reedsBox.addMix(x, h / 2, z, 1, h, 1, 0, 0x6f8a3a, 0xb0a460, rand(), (rand() - 0.5) * 0.25, (rand() - 0.5) * 0.25);
    });
    pads.done();
    updates.push(t => { pads.mesh.position.y = 0.012 * Math.sin(t * 1.6); });
    reedsBox.done();
    tips.done();

    // Glowing mushrooms.
    const capMat = tracker.track(new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 0.9, flatShading: true, roughness: 0.5 }));
    const stalks = new Inst(new THREE.CylinderGeometry(0.1, 0.14, 1, 6), tracker.track(new THREE.MeshStandardMaterial({ color: 0xd8e0c8, flatShading: true })), 70, isle, tracker);
    const caps = new Inst(new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), capMat, 70, isle, tracker);
    const MUSH = [0x4fffd0, 0xff7ad0, 0xb48cff, 0xfff27a];
    place(70, 8, R - 3, 0.8, (x, z, i) => {
      const h = 0.3 + rand() * 0.7;
      const w = 0.5 + rand() * 0.7;
      stalks.add(x, h / 2, z, w, h, w);
      caps.add(x, h, z, w * 1.3, w * 0.85, w * 1.3, 0, MUSH[i % MUSH.length]);
    });
    stalks.done();
    caps.done();
    updates.push((t) => (capMat.emissiveIntensity = 0.8 + Math.sin(t * 1.5) * 0.25));

    // Dead twisted snags at the obstacles (trunk = collision radius).
    const bark = mat(0x4a3d2e);
    const barkLight = mat(0x6a5a44);
    for (const o of REGIONS.swamp.obstacles.slice(1)) {
      const t = new THREE.Group();
      t.position.set(o.x - center.x, 0, o.z - center.z);
      t.rotation.y = rand() * 6;
      let y = 0;
      let lean = 0;
      for (let k = 0; k < 4; k++) {
        const h = 2.4 - k * 0.25;
        const w = 1.5 - k * 0.28;
        lean += (rand() - 0.5) * 0.45;
        const seg = block(w, h, w, k % 2 ? bark : barkLight, Math.sin(lean) * k * 0.4, y + h / 2, 0, 0.18);
        seg.rotation.z = lean * 0.5;
        t.add(seg);
        y += h * 0.92;
      }
      for (let k = 0; k < 4; k++) {
        const br = block(0.28, 2.2 - k * 0.3, 0.28, bark, 0, y - 1.2 - k * 0.7, 0, 0.08);
        br.position.x = Math.cos(k * 1.7) * 0.5;
        br.position.z = Math.sin(k * 1.7) * 0.5;
        br.rotation.set(Math.sin(k * 1.3) * 0.9, k * 1.7, Math.cos(k * 1.9) * 1.0);
        t.add(br);
        const twig = block(0.18, 1.1, 0.18, barkLight, br.position.x * 2.2, y - 0.4 - k * 0.6, br.position.z * 2.2, 0.05);
        twig.rotation.z = 0.7;
        t.add(twig);
        // Draped moss and tiny clusters of luminous shelf fungus.
        const fringe = block(0.34, 1.45, 0.36, mat(0x528557), twig.position.x, twig.position.y - 0.82, twig.position.z, 0.15);
        t.add(fringe);
        for (let j = 0; j < 2; j++) {
          const shelf = block(0.86 - j * 0.26, 0.12, 0.6, mat(0x58d4aa, 0.32),
            Math.cos(k * 1.7) * 0.65, k + 1.4 + j * 0.32, Math.sin(k * 1.7) * 0.65, 0.055);
          shelf.rotation.y = -k * 1.7;
          t.add(shelf);
        }
      }
      isle.add(t);
    }
    // Extra dead trees along the beach, outside the walkable circle.
    const deadT = new Inst(new THREE.CylinderGeometry(0.2, 0.34, 1, 6), tracker.track(new THREE.MeshStandardMaterial({ color: 0x4a3d2e, flatShading: true })), 30, isle, tracker, true);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rand() * 0.3;
      const d = R + 2.5 + rand() * 3;
      const h = 2.5 + rand() * 3;
      deadT.add(Math.cos(a) * d, h / 2 - 0.3, Math.sin(a) * d, 1, h, 1, 0, undefined, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3);
      deadT.add(Math.cos(a) * d + 0.5, h * 0.8, Math.sin(a) * d, 0.5, 1.4, 0.5, 0, undefined, 0.2, 1.0);
    }
    deadT.done();

    // Low mist: two big translucent discs that drift slowly.
    const mistTex = tracker.track(mistTexture());
    const mistMat = tracker.track(new THREE.MeshBasicMaterial({ map: mistTex, color: 0xcfe0c8, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
    mistMat.forceSinglePass = true;
    const mists: THREE.Mesh[] = [];
    for (const y of [0.7, 1.7]) {
      const mist = new THREE.Mesh(tracker.track(new THREE.CircleGeometry(R + 6, 32)), mistMat);
      mist.rotation.x = -Math.PI / 2;
      mist.position.y = y;
      mist.renderOrder = 3;
      isle.add(mist);
      mists.push(mist);
    }
    updates.push((t) => {
      mistTex.offset.set(t * 0.004, t * 0.002);
      mists[1]!.rotation.z = t * 0.02;
    });
  }

  // Batch the still timber, pond rim, stone trim and snags. The canopy,
  // lights, animated water and temple orb keep their original transforms.
  const scenery = bakeStatic(isle, isFlaggedStatic);
  if (scenery) isle.add(tracker.track(scenery).group);

  const background = new THREE.Color(look.sky.fog);
  const fog = new THREE.Fog(look.sky.fog, look.fogNear, look.fogFar);
  return {
    group: root,
    colliders,
    background,
    fog,
    update(time, camera) {
      updateSky(camera);
      foamMat.opacity = 0.45 + Math.sin(time * 1.2) * 0.2;
      foam.scale.setScalar(1 + Math.sin(time * 1.2) * 0.006);
      landmark.update(time);
      for (const f of updates) f(time);
    },
    dispose() {
      root.removeFromParent();
      landmark.dispose();
      tracker.dispose();
    },
  };
}

function waterfallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6fd8f0';
  g.fillRect(0, 0, 32, 128);
  const r = rng(5);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = r() > 0.5 ? '#ffffff' : '#a8ecff';
    g.fillRect(r() * 28, r() * 128, 2 + r() * 3, 14 + r() * 30);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function mistTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  const r = rng(77);
  for (let i = 0; i < 40; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const rad = 14 + r() * 26;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2.4, 2.4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

void ISLAND_CENTERS;
export type { IslandId };
