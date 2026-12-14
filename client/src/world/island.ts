import * as THREE from 'three';
import {
  PLOT_COUNT,
  PLOT_RING_RADIUS,
  PLOT_SIZE,
  SPAWN_RADIUS,
  VOLCANO_RADIUS,
  WORLD_RADIUS,
  isOnPlot,
} from '@qztycoon/shared';
import { Inst, Tracker, createMotes, leafBreeze, rng } from './decor';
import { PALETTE } from './palette';
import { createSky } from './sky';
import { createVolcano } from './volcano';

export interface Island {
  /** Everything of the island (sea, ground, plots' surroundings, sky dome); hidden while in the mine. */
  group: THREE.Group;
  /** Meshes the camera may not pass through. */
  colliders: THREE.Object3D[];
  update(time: number, camera: THREE.Camera): void;
}

function nearAnyPlot(x: number, z: number, pad = 1.5): boolean {
  for (let i = 0; i < PLOT_COUNT; i++) {
    if (isOnPlot(i, x, z)) return true;
    // Cheap padding check around the square.
    if (isOnPlot(i, x + pad, z) || isOnPlot(i, x - pad, z) || isOnPlot(i, x, z + pad) || isOnPlot(i, x, z - pad)) return true;
  }
  return false;
}

/** The volcano island: sea, beach, basalt ground, paths, trees and the volcano. */
export function createIsland(scene: THREE.Scene): Island {
  const root = new THREE.Group();
  scene.add(root);
  const rand = rng(1337);
  const updateSky = createSky(root);
  scene.background = new THREE.Color(PALETTE.fog);
  scene.fog = new THREE.Fog(PALETTE.fog, 140, 330);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const e = new THREE.Euler();

  // ---- Sea, shallows and foam
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(700, 48),
    new THREE.MeshStandardMaterial({ color: PALETTE.sea, roughness: 0.3, metalness: 0.05 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -1.1;
  sea.receiveShadow = true;
  root.add(sea);
  const shallows = new THREE.Mesh(
    new THREE.RingGeometry(60, 92, 64),
    new THREE.MeshStandardMaterial({ color: PALETTE.seaShallow, transparent: true, opacity: 0.55, roughness: 0.3 }),
  );
  shallows.rotation.x = -Math.PI / 2;
  shallows.position.y = -1.05;
  root.add(shallows);
  const foamMat = new THREE.MeshBasicMaterial({ color: PALETTE.foam, transparent: true, opacity: 0.6 });
  const foam = new THREE.Mesh(new THREE.RingGeometry(66.2, 67.6, 72), foamMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = -1.0;
  root.add(foam);

  // ---- Beach and basalt ground (walkable top is y = 0)
  const beach = new THREE.Mesh(
    new THREE.CylinderGeometry(62, 68, 1.6, 72),
    new THREE.MeshStandardMaterial({ color: PALETTE.sand, flatShading: true, roughness: 1 }),
  );
  beach.position.y = -0.35 - 0.8;
  beach.receiveShadow = true;
  root.add(beach);
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(59, 60.5, 2, 72),
    new THREE.MeshStandardMaterial({ color: PALETTE.ground, flatShading: true, roughness: 1 }),
  );
  ground.position.y = -1;
  ground.receiveShadow = true;
  root.add(ground);

  // Patches of moss, ash and dark basalt break up the ground.
  const patchGeo = new THREE.CylinderGeometry(1, 1, 0.04, 6);
  const patchMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
  const patchColors = [PALETTE.moss, PALETTE.ash, PALETTE.groundDark, PALETTE.moss];
  const patches = new THREE.InstancedMesh(patchGeo, patchMat, 140);
  let n = 0;
  const col = new THREE.Color();
  for (let tries = 0; n < 140 && tries < 2000; tries++) {
    const a = rand() * Math.PI * 2;
    const r = VOLCANO_RADIUS + 1 + rand() * (WORLD_RADIUS + 2 - VOLCANO_RADIUS);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (nearAnyPlot(x, z, 2)) continue;
    const size = 0.8 + rand() * 2.4;
    p.set(x, 0.02, z);
    q.setFromEuler(e.set(0, rand() * Math.PI, 0));
    s.set(size, 1, size * (0.6 + rand() * 0.6));
    patches.setMatrixAt(n, m.compose(p, q, s));
    patches.setColorAt(n, col.setHex(patchColors[n % patchColors.length]!));
    n++;
  }
  patches.count = n;
  patches.receiveShadow = true;
  root.add(patches);

  // ---- Stone paths from the spawn ring to each plot's front
  const tileGeo = new THREE.BoxGeometry(1.5, 0.1, 1.5);
  const tileMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, 400);
  n = 0;
  for (let i = 0; i < PLOT_COUNT; i++) {
    const a = (i / PLOT_COUNT) * Math.PI * 2;
    for (let r = SPAWN_RADIUS - 3; r < PLOT_RING_RADIUS - PLOT_SIZE / 2 - 0.5; r += 1.8) {
      for (const side of [-0.9, 0.9]) {
        const jitter = (rand() - 0.5) * 0.4;
        const tx = Math.cos(a) * r - Math.sin(a) * (side + jitter);
        const tz = Math.sin(a) * r + Math.cos(a) * (side + jitter);
        p.set(tx, 0.05, tz);
        q.setFromEuler(e.set(0, a + (rand() - 0.5) * 0.5, 0));
        const k = 0.8 + rand() * 0.3;
        s.set(k, 1, k);
        tiles.setMatrixAt(n, m.compose(p, q, s));
        tiles.setColorAt(n, col.setHex(rand() > 0.5 ? PALETTE.stone : PALETTE.stoneDark));
        n++;
      }
    }
  }
  // A ring path around the volcano at spawn radius.
  for (let k = 0; k < 64 && n < 400; k++) {
    const a = (k / 64) * Math.PI * 2;
    p.set(Math.cos(a) * SPAWN_RADIUS, 0.05, Math.sin(a) * SPAWN_RADIUS);
    q.setFromEuler(e.set(0, -a, 0));
    s.set(1.1, 1, 1.1);
    tiles.setMatrixAt(n, m.compose(p, q, s));
    tiles.setColorAt(n, col.setHex(k % 2 ? PALETTE.stone : PALETTE.stoneDark));
    n++;
  }
  tiles.count = n;
  tiles.receiveShadow = true;
  root.add(tiles);

  // ---- Trees and rocks on the rim, between plots, outside the walkable circle
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 1.6, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, flatShading: true });
  const leafGeo = new THREE.ConeGeometry(1, 1.6, 7);
  const leafMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
  const TREES = 34;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREES);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, TREES * 3);
  let li = 0;
  for (let i = 0; i < TREES; i++) {
    // Cluster trees in the gaps between plots, plus a few anywhere on the rim.
    const gap = Math.floor(rand() * PLOT_COUNT);
    const a = i < 24 ? ((gap + 0.5) / PLOT_COUNT) * Math.PI * 2 + (rand() - 0.5) * 0.25 : rand() * Math.PI * 2;
    // Trees stay outside the walkable circle, so nobody walks through a trunk.
    const r = WORLD_RADIUS + 1 + rand() * (i < 24 ? 3.5 : 5);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = 0.9 + rand() * 0.8;
    p.set(x, 0.8 * scale, z);
    s.set(scale, scale, scale);
    trunks.setMatrixAt(i, m.compose(p, q.identity(), s));
    for (let k = 0; k < 3; k++) {
      const w = (1.6 - k * 0.38) * scale;
      p.set(x, (1.9 + k * 0.95) * scale, z);
      q.setFromEuler(e.set(0, rand() * Math.PI, 0));
      s.set(w, scale * 1.1, w);
      leaves.setMatrixAt(li, m.compose(p, q, s));
      leaves.setColorAt(li, col.setHex(k === 2 ? PALETTE.leafLight : PALETTE.leaf));
      li++;
    }
  }
  trunks.castShadow = leaves.castShadow = true;
  root.add(trunks, leaves);

  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 });
  const ROCKS = 40;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
  for (let i = 0; i < ROCKS; i++) {
    const a = rand() * Math.PI * 2;
    const onBeach = i < 26;
    const r = onBeach ? WORLD_RADIUS + 3 + rand() * 9 : 44 + rand() * 12;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!onBeach && nearAnyPlot(x, z, 2)) {
      rocks.setMatrixAt(i, m.makeScale(0, 0, 0));
      continue;
    }
    const size = onBeach ? 0.6 + rand() * 1.6 : 0.4 + rand() * 0.7;
    p.set(x, onBeach ? -0.3 + size * 0.3 : size * 0.3, z);
    q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
    s.set(size, size * (0.6 + rand() * 0.4), size);
    rocks.setMatrixAt(i, m.compose(p, q, s));
    rocks.setColorAt(i, col.setHex(rand() > 0.5 ? PALETTE.rock : PALETTE.rockLight));
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  root.add(rocks);

  // Succulent rosettes in the basalt. Leaf and flower colours share one batch.
  const tracker = new Tracker();
  const plants = new Inst(new THREE.OctahedronGeometry(1), new THREE.MeshStandardMaterial({
    flatShading: true, roughness: 0.82,
  }), 720, root, tracker);
  for (let i = 0; i < 120; i++) {
    const a = rand() * Math.PI * 2;
    const d = VOLCANO_RADIUS + 3 + rand() * (WORLD_RADIUS - VOLCANO_RADIUS - 2);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (nearAnyPlot(x, z) || Math.abs(d - SPAWN_RADIUS) < 1.5) continue;
    const r = 0.35 + rand() * 0.5;
    for (let j = 0; j < 5; j++) {
      const yaw = a + j * Math.PI * 0.4;
      plants.add(x + Math.sin(yaw) * r * 0.46, r * 0.34, z + Math.cos(yaw) * r * 0.46,
        r * 0.24, r * 0.74, r * 0.22, yaw, j % 2 ? 0x83b655 : 0x3c926d, 0.95);
    }
    plants.add(x, r * 0.67, z, r * 0.25, r * 0.5, r * 0.25, a, i % 2 ? 0xffb436 : 0xff7555);
  }
  plants.done();
  const sway = leafBreeze(plants, 0.22);
  const sparks = createMotes(tracker, root, {
    count: 110, radius: 21, color: 0xffab48, size: 0.44, minY: 0.5, maxY: 9, seed: 314, blink: true,
  });

  // ---- Volcano
  const volcano = createVolcano();
  root.add(volcano.group);

  return {
    group: root,
    colliders: volcano.colliders,
    update(time, camera) {
      updateSky(camera);
      volcano.update(time);
      sparks.update(time);
      sway(time);
      foamMat.opacity = 0.45 + Math.sin(time * 1.2) * 0.2;
      foam.scale.setScalar(1 + Math.sin(time * 1.2) * 0.006);
    },
  };
}
