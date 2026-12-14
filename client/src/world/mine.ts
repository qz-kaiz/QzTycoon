import * as THREE from 'three';
import { ISLAND_REGIONS, MINE_LAYER_Z, MINE_ORIGINS, REGIONS, type IslandId } from '@qztycoon/shared';
import { bakeStatic, isFlaggedStatic } from './bake';
import { lod } from '../logic/lod';
import { block, mat } from './blocks';
import { signTexture } from './signs';

/** Look of one mine: rock colours, the glowing river, crystals, lights, particles and signs. */
export interface MineTheme {
  background: number;
  fogNear: number;
  fogFar: number;
  floor: number;
  floorDark: number;
  wall: number;
  wallLight: number;
  /** River colour (lava, amber, murky water) and its hot highlight. */
  lava: number;
  lavaHot: number;
  /** Canvas colours of the flowing river: base, bright blobs, dark blobs. */
  flow: readonly [string, string, string];
  flowGlow: number;
  wood: number;
  woodDark: number;
  hemi: readonly [number, number, number];
  fill: number;
  lantern: number;
  bossGlow: number;
  day: number;
  crystals: readonly [number, number, number];
  flame: number;
  glowSprite: number;
  particle: number;
  /** Particles rise (embers) or drift slowly (spores, pollen). */
  rise: boolean;
  signs: { l1: string[]; l2: string[]; boss: string[]; entrance: string[] };
}

/** Colours of the volcano mine: dark rock, glowing cracks, lava, crystals. */
export const MINE_COLORS = {
  background: 0x140b12,
  floor: 0x4a3c50,
  floorDark: 0x372d3d,
  wall: 0x2b2231,
  wallLight: 0x4a3a52,
  lava: 0xff5a14,
  lavaHot: 0xffb347,
  wood: 0x7a4a2e,
  woodDark: 0x4f2f1d,
} as const;

export const MINE_THEMES: Record<IslandId, MineTheme> = {
  volcano: {
    ...MINE_COLORS,
    fogNear: 22,
    fogFar: 100,
    flow: ['#ff5a14', '#ffb347', '#7a1c0a'],
    flowGlow: 1.1,
    hemi: [0xffd0b0, 0x4a2a30, 1.9],
    fill: 0xff9a60,
    lantern: 0xffb070,
    bossGlow: 0xff5a14,
    day: 0xcfe6dc,
    crystals: [0x7af3ff, 0xb072ff, 0xff3b6b],
    flame: 0xffb347,
    glowSprite: 0xff9a40,
    particle: 0xffa040,
    rise: true,
    signs: { l1: ['Layer 1', 'Magma Slimes'], l2: ['Layer 2', 'Cave Bats and Slimes'], boss: ['Boss Chamber', 'Lava Golem'], entrance: ['Volcano Mine', 'PvP is on: stay alert!'] },
  },
  // Amber Mine: warm brown-green rock, rivers of golden amber, roots and vines.
  jungle: {
    background: 0x0f1409,
    fogNear: 24,
    fogFar: 105,
    floor: 0x5a5233,
    floorDark: 0x3e3a24,
    wall: 0x2c3319,
    wallLight: 0x55592d,
    lava: 0xffa21a,
    lavaHot: 0xffd36a,
    flow: ['#e8920f', '#ffd36a', '#8a4d06'],
    flowGlow: 0.95,
    wood: 0x7a5530,
    woodDark: 0x4a3419,
    hemi: [0xe8f0b0, 0x4a4023, 1.8],
    fill: 0xffc860,
    lantern: 0xffc46a,
    bossGlow: 0xffa21a,
    day: 0xd8f0c0,
    crystals: [0xffb53a, 0x9fe36b, 0xffd36a],
    flame: 0xffc43a,
    glowSprite: 0xffc040,
    particle: 0xffe08a,
    rise: false,
    signs: { l1: ['Layer 1', 'Crystal Beetles'], l2: ['Layer 2', 'Vine Creepers'], boss: ['Boss: Amber Golem', 'Boss Chamber'], entrance: ['Amber Mine', 'PvP is on: stay alert!'] },
  },
  // Sunken Mine: dark teal stone, murky glowing water, sunstone and mushrooms.
  swamp: {
    background: 0x07141a,
    fogNear: 16,
    fogFar: 84,
    floor: 0x2f4a4c,
    floorDark: 0x213538,
    wall: 0x14262c,
    wallLight: 0x2c4a50,
    lava: 0x35d6a8,
    lavaHot: 0x9dffd0,
    flow: ['#1e8f78', '#5fe0b4', '#0e4a44'],
    flowGlow: 0.75,
    wood: 0x4c5a3a,
    woodDark: 0x2c3524,
    hemi: [0x9fd8c8, 0x1c3a3a, 1.55],
    fill: 0x7fe0c8,
    lantern: 0x9dffd0,
    bossGlow: 0x35d6a8,
    day: 0xc2e8d8,
    crystals: [0xffe45c, 0xfff2a0, 0xffc233],
    flame: 0x7dffd8,
    glowSprite: 0x5fe8c0,
    particle: 0xb8ffd8,
    rise: false,
    signs: { l1: ['Layer 1', 'Bog Lurkers'], l2: ['Layer 2', "Will-o'-Wisps"], boss: ['Boss: Mud Titan', 'Boss Chamber'], entrance: ['Sunken Mine', 'PvP is on: stay alert!'] },
  },
};


export interface Mine {
  /** Everything, positioned at the mine origin. Hidden while the player is on the surface. */
  group: THREE.Group;
  /** Meshes the camera may not pass through. */
  colliders: THREE.Object3D[];
  /** Background colour and fog of this mine (swapped in while the player is inside). */
  background: THREE.Color;
  fog: THREE.Fog;
  update(time: number, camera: THREE.Camera, player: THREE.Vector3 | null): void;
  dispose(): void;
}

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function lavaTexture(colors: readonly [string, string, string]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 128, 128);
  const rand = rng(77);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = rand() > 0.5 ? colors[1] : colors[0];
    g.beginPath();
    g.ellipse(rand() * 128, rand() * 128, 6 + rand() * 16, 4 + rand() * 9, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 9; i++) {
    g.fillStyle = colors[2];
    g.beginPath();
    g.ellipse(rand() * 128, rand() * 128, 5 + rand() * 9, 3 + rand() * 5, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The volcano mine scene (Phase 4): a long dark cavern with glowing cracks, lava rivers beside the
 * walkway, crystals, torches, layer signs and a boss chamber. Built once in local coordinates
 * (z runs from the entrance) and placed at MINE_ORIGIN. Instanced wherever something repeats.
 */
export function createMine(island: IslandId = 'volcano'): Mine {
  const T = MINE_THEMES[island];
  const R = REGIONS[ISLAND_REGIONS[island].mine];
  const MINE_ORIGIN = MINE_ORIGINS[island];
  const HALF_W = R.rect!.maxX - MINE_ORIGIN.x;
  const LENGTH = R.rect!.maxZ - MINE_ORIGIN.z;
  const WALL_X = 28.5;
  const WALL_H = 17;
  const LAVA_X = 25;
  const group = new THREE.Group();
  group.position.set(MINE_ORIGIN.x, 0, MINE_ORIGIN.z);
  const colliders: THREE.Object3D[] = [];
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const rand = rng(4242);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const e = new THREE.Euler();
  const col = new THREE.Color();

  // ---- Lights (the island lights are switched off while in the mine)
  const hemi = new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2]);
  const fill = new THREE.DirectionalLight(T.fill, 1.1);
  fill.position.set(-8, 30, 20);
  const lantern = new THREE.PointLight(T.lantern, 140, 40, 1.4);
  lantern.position.set(0, 3, 5);
  const bossGlow = new THREE.PointLight(T.bossGlow, 140, 55, 1.4);
  bossGlow.position.set(0, 7, 100);
  group.add(hemi, fill, lantern, bossGlow);

  // ---- Floor: a slab plus instanced varied tiles
  const floor = new THREE.Mesh(track(new THREE.BoxGeometry(HALF_W * 2 + 1.6, 1, LENGTH + 4)), track(new THREE.MeshStandardMaterial({ color: T.floorDark, flatShading: true, roughness: 1 })));
  floor.position.set(0, -0.5, LENGTH / 2);
  floor.receiveShadow = true;
  group.add(floor);
  const TILE = 4;
  const cols = Math.ceil((HALF_W * 2) / TILE);
  const rows = Math.ceil(LENGTH / TILE);
  const tiles = new THREE.InstancedMesh(track(new THREE.BoxGeometry(TILE - 0.14, 0.1, TILE - 0.14)), track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 })), cols * rows);
  let n = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      p.set(-HALF_W + TILE * (i + 0.5), 0.03 + rand() * 0.04, TILE * (j + 0.5));
      m.compose(p, q.identity(), s.set(1, 1, 1));
      tiles.setMatrixAt(n, m);
      tiles.setColorAt(n, col.setHex(T.floor).lerp(col.clone().setHex(T.floorDark), rand() * 0.8));
      n++;
    }
  }
  group.add(tiles);

  // ---- Boss arena: glowing ring and rune circle on the floor
  const ringMat = track(new THREE.MeshBasicMaterial({ color: T.lava, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  ringMat.forceSinglePass = true;
  const bossZ = (MINE_LAYER_Z[1] + LENGTH) / 2 + 2;
  const ring = new THREE.Mesh(track(new THREE.RingGeometry(12.2, 13, 40)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  // Tile tops vary from 0.08 to 0.12. Keep both runes clear of the tallest.
  ring.position.set(0, 0.14, bossZ);
  const ring2 = new THREE.Mesh(track(new THREE.RingGeometry(7.2, 7.6, 6)), ringMat);
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.set(0, 0.14, bossZ);
  group.add(ring, ring2);

  // ---- Walls (tall, so the camera never sees past them) with jagged rocks on the inside
  const wallMat = track(new THREE.MeshStandardMaterial({ color: T.wall, flatShading: true, roughness: 1 }));
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), wallMat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push(mesh);
    return mesh;
  };
  wall(8, WALL_H, LENGTH + 20, -WALL_X - 4, WALL_H / 2 - 1, LENGTH / 2);
  wall(8, WALL_H, LENGTH + 20, WALL_X + 4, WALL_H / 2 - 1, LENGTH / 2);
  wall(HALF_W * 2 + 20, WALL_H, 6, 0, WALL_H / 2 - 1, LENGTH + 4);
  // Entrance wall with an arch opening (the way out is the exit portal).
  wall(HALF_W * 2 + 20, WALL_H, 4, 0, WALL_H / 2 - 1, -4).visible = false;
  wall(18, WALL_H, 4, -13, WALL_H / 2 - 1, -2);
  wall(18, WALL_H, 4, 13, WALL_H / 2 - 1, -2);
  wall(8, WALL_H - 7, 4, 0, 7 + (WALL_H - 7) / 2 - 1, -2);
  colliders.pop(); // the hidden backing wall is not needed
  // A bright patch of daylight in the opening.
  const dayMat = track(new THREE.MeshBasicMaterial({ color: T.day }));
  const day = new THREE.Mesh(track(new THREE.PlaneGeometry(8, 6)), dayMat);
  day.position.set(0, 3, -3.8);
  group.add(day);
  const jag = new THREE.InstancedMesh(track(new THREE.DodecahedronGeometry(1, 0)), track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 })), 190);
  jag.castShadow = false;
  for (let i = 0; i < 190; i++) {
    const side = i % 2 ? 1 : -1;
    const z = rand() * (LENGTH + 4) - 2;
    const sz = 1.4 + rand() * 2.6;
    p.set(side * (WALL_X - 0.4 + rand() * 0.8), sz * 0.5 + rand() * 12, z);
    q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
    jag.setMatrixAt(i, m.compose(p, q, s.set(sz * 1.3, sz * (0.7 + rand() * 0.8), sz * 1.3)));
    jag.setColorAt(i, col.setHex(T.wall).lerp(col.clone().setHex(T.wallLight), rand()));
  }
  group.add(jag);

  // ---- Low lip between the walkway and the lava channels
  for (const side of [-1, 1]) {
    const lip = block(1, 1.3, LENGTH + 4, mat(0x4a3a52), side * (HALF_W + 0.5), 0.5, LENGTH / 2, 0.15);
    group.add(lip);
  }

  // ---- Lava rivers (scrolling) along both sides, plus pools in the boss chamber
  const lavaTex = track(lavaTexture(T.flow));
  lavaTex.repeat.set(1.4, (LENGTH + 10) / 14);
  const lavaMat = track(new THREE.MeshStandardMaterial({ map: lavaTex, emissive: 0xffffff, emissiveMap: lavaTex, emissiveIntensity: T.flowGlow, roughness: 0.6 }));
  for (const side of [-1, 1]) {
    const lava = new THREE.Mesh(track(new THREE.PlaneGeometry(5, LENGTH + 10)), lavaMat);
    lava.rotation.x = -Math.PI / 2;
    lava.position.set(side * LAVA_X, -0.35, LENGTH / 2);
    group.add(lava);
    const bed = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.6, LENGTH + 10)), mat(0x1c1420));
    bed.position.set(side * LAVA_X, -0.85, LENGTH / 2);
    group.add(bed);
  }
  const poolTex = lavaTex.clone();
  poolTex.needsUpdate = true;
  poolTex.repeat.set(2, 2);
  track(poolTex);
  const poolMat = track(new THREE.MeshStandardMaterial({ map: poolTex, emissive: 0xffffff, emissiveMap: poolTex, emissiveIntensity: T.flowGlow, roughness: 0.6 }));
  for (const [x, z, r] of [
    [-16, bossZ + 12, 4.5],
    [17, bossZ + 10, 5],
    [-17, bossZ - 14, 3.2],
    [16, bossZ - 15, 3.6],
  ] as const) {
    const pool = new THREE.Mesh(track(new THREE.CircleGeometry(r, 10)), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.13, z);
    group.add(pool);
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.4, 5, 10)), mat(0x4a3a52));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, 0.1, z);
    group.add(rim);
  }

  // ---- Rock walls and pillars from the shared layout (these are what players collide with)
  const obstacles = R.obstacles.map((o) => ({ x: o.x - MINE_ORIGIN.x, z: o.z - MINE_ORIGIN.z, r: o.r }));
  const pillars = obstacles.filter((o) => o.r >= 2.5);
  const rocks = obstacles.filter((o) => o.r < 2.5);
  const rockGeo = track(new THREE.IcosahedronGeometry(1, 0));
  const rockMat = track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, emissive: T.lavaHot }));
  // Cut branching seams into the facets themselves. Instance-local coordinates
  // follow the rock's rotation and the taper of each pillar all the way around.
  rockMat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStone;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vStone = position;
        #ifdef USE_INSTANCING
          vStone.y += fract(instanceMatrix[3].z * 0.137);
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStone;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float bend = abs(fract(vStone.y * 2.3) - 0.5) * 0.46
                   + abs(fract(vStone.y * 5.7) - 0.5) * 0.17;
        float seam = dot(vStone.xz, vec2(0.75, 0.66)) + bend - 0.21;
        float fork = abs(seam + vStone.y * 0.58 - 0.33) * 1.6 + max(abs(vStone.y - 0.57) - 0.45, 0.0);
        float veinDist = min(abs(seam), fork);
        float aa = max(0.006, fwidth(veinDist) * 0.5);
        float core = 1.0 - smoothstep(0.025 - aa, 0.025 + aa, veinDist);
        float halo = 1.0 - smoothstep(0.02, 0.105, veinDist);
        totalEmissiveRadiance *= 1.35 * core + 0.27 * halo;`);
  };
  rockMat.customProgramCacheKey = () => 'mine-veins';
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rocks.length * 2));
  let rn = 0;
  for (const o of rocks) {
    for (let k = 0; k < 2; k++) {
      const r = o.r * (k ? 0.75 : 1.08);
      p.set(o.x + (k ? (rand() - 0.5) * 1.2 : 0), r * 1.1 + (k ? 1.4 : 0), o.z + (k ? (rand() - 0.5) * 1.2 : 0));
      q.setFromEuler(e.set(0, rand() * 3, 0));
      rockMesh.setMatrixAt(rn, m.compose(p, q, s.set(r, r * (1.2 + rand() * 0.3), r)));
      rockMesh.setColorAt(rn, col.setHex(T.wall).lerp(col.clone().setHex(T.wallLight), rand() * 0.9));
      rn++;
    }
  }
  rockMesh.count = rn;
  rockMesh.castShadow = rockMesh.receiveShadow = true;
  group.add(rockMesh);
  const pillarGeo = track(new THREE.CylinderGeometry(0.7, 1, 1, 7));
  const pillarMesh = new THREE.InstancedMesh(pillarGeo, rockMat, Math.max(1, pillars.length));
  pillars.forEach((o, i) => {
    const h = 9 + rand() * 3;
    p.set(o.x, h / 2, o.z);
    q.setFromEuler(e.set(0, rand() * 3, 0));
    pillarMesh.setMatrixAt(i, m.compose(p, q, s.set(o.r * 1.0, h, o.r * 1.0)));
    pillarMesh.setColorAt(i, col.setHex(T.wallLight));
  });
  pillarMesh.count = pillars.length;
  group.add(pillarMesh);

  // ---- Crystals on the walls and around the boss chamber (three emissive colours)
  const crystalGeo = track(new THREE.OctahedronGeometry(0.5, 0));
  const crystalSets = [
    { color: T.crystals[0], count: 34 },
    { color: T.crystals[1], count: 30 },
    { color: T.crystals[2], count: 24 },
  ].map((c) => {
    const cm = track(new THREE.MeshStandardMaterial({ color: c.color, emissive: c.color, emissiveIntensity: 0.9, flatShading: true, roughness: 0.3 }));
    return { mat: cm, mesh: new THREE.InstancedMesh(crystalGeo, cm, c.count), count: c.count };
  });
  crystalSets.forEach((set, ci) => {
    for (let i = 0; i < set.count; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const bossArea = ci === 2 && i % 2 === 0;
      const z = bossArea ? MINE_LAYER_Z[1] + 4 + rand() * (LENGTH - MINE_LAYER_Z[1] - 8) : rand() * (LENGTH - 6) + 3;
      const x = side * (WALL_X - 1 - rand() * 1.2);
      const k = 0.8 + rand() * 1.4;
      p.set(x, 0.6 + rand() * 6, z);
      q.setFromEuler(e.set((rand() - 0.5) * 0.6, rand() * 3, side * (0.4 + rand() * 0.5)));
      set.mesh.setMatrixAt(i, m.compose(p, q, s.set(k * 0.8, k * 1.9, k * 0.8)));
    }
    group.add(set.mesh);
  });

  // ---- Torches along the walkway: a post, a bowl and an animated flame plus a soft glow sprite
  const TORCH_Z = [10, 24, 38, 52, 66, 80, 94, 108];
  const flameGeo = track(new THREE.OctahedronGeometry(0.3, 0));
  const flameMat = track(new THREE.MeshBasicMaterial({ color: T.lavaHot }));
  const flames = new THREE.InstancedMesh(flameGeo, flameMat, TORCH_Z.length * 2);
  const glowTex = track(glowTexture());
  const glowMat = track(new THREE.PointsMaterial({ size: 8, map: glowTex, color: T.glowSprite, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8 }));
  const torchPos: { x: number; z: number }[] = [];
  for (const z of TORCH_Z) {
    for (const side of [-1, 1]) {
      const x = side * (HALF_W - 0.3);
      group.add(block(0.3, 2.6, 0.3, mat(T.woodDark), x, 1.3, z, 0.06));
      group.add(block(0.8, 0.3, 0.8, mat(0x4d4651), x, 2.7, z, 0.08));
      group.add(block(0.54, 0.15, 0.54, mat(T.wood), x, 2.43, z));
      group.add(block(0.62, 0.25, 0.62, mat(T.wallLight), x, 0.2, z));
      torchPos.push({ x, z });
    }
  }
  const halos = track(new THREE.BufferGeometry().setFromPoints(torchPos.map(({ x, z }) => new THREE.Vector3(x, 3.2, z))));
  group.add(flames, new THREE.Points(halos, glowMat));

  // ---- Signs: arches over the two chokepoints, an entrance board and the PvP warning
  const sign = (tex: THREE.Texture, x: number, y: number, z: number, w = 5.6) => {
    const sm = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
    track(tex);
    group.add(block(w, w * 0.375, 0.2, mat(T.woodDark), x, y, z));
    const lettering = new THREE.Mesh(track(new THREE.PlaneGeometry(w, w * 0.375)), sm);
    lettering.position.set(x, y, z - 0.105);
    lettering.rotation.y = Math.PI;
    group.add(lettering);
  };
  const gapArch = (z: number, tex: THREE.Texture) => {
    // Tall arch so the follow camera passes underneath the sign instead of behind it.
    for (const x of [-3.9, 3.9]) group.add(block(0.6, 13, 0.6, mat(T.woodDark), x, 6.5, z, 0.1));
    group.add(block(8.8, 0.7, 0.8, mat(T.wood), 0, 13.2, z, 0.12));
    for (const x of [-2.5, 2.5]) group.add(block(0.12, 1.4, 0.12, mat(0x2a1a10), x, 12.15, z, 0.03));
    // Braced beams with iron collars and mineral inlays, clear of the camera.
    for (const side of [-1, 1]) {
      const brace = block(0.44, 3.9, 0.48, mat(T.wood), side * 2.65, 11.8, z + 0.16);
      brace.rotation.z = side * 0.78;
      group.add(brace);
      for (const y of [0.55, 3.5, 9.7, 12.95]) {
        group.add(block(0.83, 0.38, 0.84, mat(0x4c4451), side * 3.9, y, z));
        group.add(block(0.23, 0.18, 0.9, mat(T.lavaHot, 0.65), side * 3.9, y, z));
      }
      group.add(block(1.1, 0.8, 1.1, mat(T.wallLight), side * 3.9, 0.4, z));
    }
    sign(tex, 0, 10.8, z);
  };
  gapArch(MINE_LAYER_Z[0], signTexture(T.signs.l2, '#ffc83d'));
  gapArch(MINE_LAYER_Z[1], signTexture(T.signs.boss, '#ff5a4a', '💀'));
  // Entrance boards stand high and off to the sides, clear of the camera.
  sign(signTexture(T.signs.l1, '#7be07b'), -12, 8.6, 7, 4.8);
  sign(signTexture(T.signs.entrance, '#ff4d5e', '⚔️'), 12, 8.6, 7, 4.8);
  for (const x of [-12, 12]) group.add(block(0.3, 7.6, 0.3, mat(T.woodDark), x, 3.8, 7.2, 0.06));

  // ---- Exit arch at the entrance (the exit portal button hovers here)
  for (const x of [-3.2, 3.2]) group.add(block(1, 6.2, 1, mat(0x4a3a52), x, 3.1, 0.2, 0.15));
  group.add(block(7.4, 1.2, 1, mat(0x4a3a52), 0, 6.4, 0.2, 0.15));
  group.add(block(1.4, 0.4, 1.4, mat(0x6e5a78, 0.2), -3.2, 6.9, 0.2, 0.1));
  group.add(block(1.4, 0.4, 1.4, mat(0x6e5a78, 0.2), 3.2, 6.9, 0.2, 0.1));

  // ---- A skull heap and big crystals to dress the boss chamber
  const skullMat = mat(0xe8dcc4);
  for (let i = 0; i < 9; i++) {
    const x = (rand() - 0.5) * 8;
    const z = LENGTH - 5 - rand() * 5;
    group.add(block(0.7, 0.6, 0.7, skullMat, x, 0.3 + (i % 3) * 0.35, z, 0.18));
  }

  // ---- Themed dressing: roots, vines and amber with trapped bugs (Amber Mine); glowing mushrooms and
  // dripping water (Sunken Mine).
  const extraUpdates: ((time: number) => void)[] = [];
  const extraDispose: (() => void)[] = [];
  const inst = (geo: THREE.BufferGeometry, material: THREE.Material, count: number) => {
    const mesh = new THREE.InstancedMesh(track(geo), material, count);
    group.add(mesh);
    extraDispose.push(() => mesh.dispose());
    return mesh;
  };
  if (island === 'jungle') {
    const vineMat = track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }));
    const vines = inst(new THREE.BoxGeometry(0.14, 1, 0.14), vineMat, 70);
    const leaves = inst(new THREE.IcosahedronGeometry(0.5, 0), track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })), 70);
    for (let i = 0; i < 70; i++) {
      const side = i % 2 ? 1 : -1;
      const len = 3 + rand() * 9;
      const x = side * (WALL_X - 1.2 - rand() * 0.8);
      const z = rand() * LENGTH;
      p.set(x, WALL_H - len / 2, z);
      q.setFromEuler(e.set((rand() - 0.5) * 0.1, 0, (rand() - 0.5) * 0.1));
      vines.setMatrixAt(i, m.compose(p, q, s.set(1, len, 1)));
      vines.setColorAt(i, col.setHex(0x3f7a2e).lerp(col.clone().setHex(0x7fb040), rand()));
      p.y = WALL_H - len;
      leaves.setMatrixAt(i, m.compose(p, q.identity(), s.set(1 + rand() * 0.8, 0.6, 1 + rand() * 0.8)));
      leaves.setColorAt(i, col.setHex(0x4f9a38).lerp(col.clone().setHex(0xa8d65a), rand()));
    }
    // Thick roots along the walls.
    const roots = inst(new THREE.BoxGeometry(0.7, 1, 0.7), track(new THREE.MeshStandardMaterial({ color: 0x6a4a2a, flatShading: true, roughness: 1 })), 46);
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1;
      const len = 5 + rand() * 9;
      p.set(side * (WALL_X - 1.4 + rand() * 0.6), 2 + rand() * 9, rand() * LENGTH);
      q.setFromEuler(e.set(rand() * 0.8 - 0.4, rand() * 3, side * (0.3 + rand() * 0.6)));
      roots.setMatrixAt(i, m.compose(p, q, s.set(0.7 + rand() * 0.6, len, 0.7 + rand() * 0.6)));
      roots.setColorAt(i, col.setHex(0x6a4a2a).lerp(col.clone().setHex(0x3e2a16), rand()));
    }
    // Amber chunks with a bug inside.
    const amberMat = track(new THREE.MeshStandardMaterial({ color: 0xffa21a, emissive: 0xff9a10, emissiveIntensity: 0.7, transparent: true, opacity: 0.78, flatShading: true, roughness: 0.2, depthWrite: false }));
    const AMBER = 26;
    const amber = inst(new THREE.OctahedronGeometry(0.7, 0), amberMat, AMBER);
    const bugs = inst(new THREE.BoxGeometry(0.34, 0.2, 0.5), track(new THREE.MeshStandardMaterial({ color: 0x2a1708, flatShading: true })), AMBER);
    for (let i = 0; i < AMBER; i++) {
      const side = i % 2 ? 1 : -1;
      const k = 0.9 + rand() * 1.5;
      const x = side * (WALL_X - 0.8 - rand() * 1.5);
      const z = 4 + rand() * (LENGTH - 8);
      const y = 0.6 + rand() * 1.6;
      q.setFromEuler(e.set((rand() - 0.5) * 0.4, rand() * 3, side * (0.2 + rand() * 0.4)));
      amber.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(k, k * 1.5, k)));
      bugs.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, rand() * 6, 0)), s.set(k, k, k)));
    }
    extraUpdates.push((time) => {
      amberMat.emissiveIntensity = 0.55 + Math.sin(time * 1.9) * 0.18;
    });
  } else if (island === 'swamp') {
    const MUSH = 54;
    const capMat = track(new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 0.8, flatShading: true, roughness: 0.5 }));
    const stalks = inst(new THREE.CylinderGeometry(0.16, 0.22, 1, 6), track(new THREE.MeshStandardMaterial({ color: 0xcfe0c8, flatShading: true })), MUSH);
    const caps = inst(new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), capMat, MUSH);
    const MUSH_COLORS = [0x4fffd0, 0xff7ad0, 0xb48cff, 0xfff27a];
    for (let i = 0; i < MUSH; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const near = i % 3 === 0;
      const x = near ? side * (HALF_W - 1 - rand() * 1.5) : side * (WALL_X - 1.2 - rand() * 2.5);
      const z = rand() * (LENGTH - 4) + 2;
      const h = 0.5 + rand() * 1.2;
      const w = 0.7 + rand() * 1.1;
      stalks.setMatrixAt(i, m.compose(p.set(x, h / 2, z), q.identity(), s.set(w, h, w)));
      caps.setMatrixAt(i, m.compose(p.set(x, h, z), q.identity(), s.set(w * 1.5, w * 0.9, w * 1.5)));
      caps.setColorAt(i, col.setHex(MUSH_COLORS[i % MUSH_COLORS.length]!));
    }
    // Dripping water from the ceiling.
    const DROPS = 46;
    const dropPos = new Float32Array(DROPS * 3);
    const dropSpd = new Float32Array(DROPS);
    for (let i = 0; i < DROPS; i++) {
      dropPos[i * 3] = (rand() - 0.5) * (WALL_X * 1.8);
      dropPos[i * 3 + 1] = rand() * 14;
      dropPos[i * 3 + 2] = rand() * LENGTH;
      dropSpd[i] = 5 + rand() * 4;
    }
    const dropGeo = track(new THREE.BufferGeometry());
    const dropAttr = new THREE.BufferAttribute(dropPos, 3);
    dropGeo.setAttribute('position', dropAttr);
    const drops = new THREE.Points(dropGeo, track(new THREE.PointsMaterial({ color: 0xbff7ff, size: 0.28, transparent: true, opacity: 0.85, depthWrite: false })));
    drops.frustumCulled = false;
    group.add(drops);
    extraUpdates.push((time) => {
      capMat.emissiveIntensity = 0.7 + Math.sin(time * 1.6) * 0.25;
      const count = Math.round(DROPS * lod.density);
      dropGeo.setDrawRange(0, count);
      for (let i = 0; i < count; i++) {
        dropPos[i * 3 + 1]! -= dropSpd[i]! * dt;
        if (dropPos[i * 3 + 1]! < 0) dropPos[i * 3 + 1] = 14 + (i % 3);
      }
      dropAttr.needsUpdate = true;
    });
  }

  // ---- Floating embers, pollen or spores
  const EMBERS = 150;
  const emberPos = new Float32Array(EMBERS * 3);
  const emberSpd = new Float32Array(EMBERS);
  for (let i = 0; i < EMBERS; i++) {
    emberPos[i * 3] = (rand() - 0.5) * HALF_W * 2.6;
    emberPos[i * 3 + 1] = rand() * 14;
    emberPos[i * 3 + 2] = rand() * LENGTH;
    emberSpd[i] = 0.6 + rand() * 1.2;
  }
  const emberGeo = track(new THREE.BufferGeometry());
  const emberAttr = new THREE.BufferAttribute(emberPos, 3);
  emberGeo.setAttribute('position', emberAttr);
  const emberMat = track(new THREE.PointsMaterial({ map: glowTex, color: T.particle, size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  group.add(embers);

  const flameDummy = new THREE.Object3D();
  const trim = bakeStatic(group, isFlaggedStatic);
  if (trim) group.add(track(trim).group);
  let lastTime = 0;
  let dt = 0;
  group.visible = false;

  return {
    group,
    colliders,
    background: new THREE.Color(T.background),
    fog: new THREE.Fog(T.background, T.fogNear, T.fogFar),
    update(time, _camera, player) {
      dt = Math.max(0, Math.min(0.1, time - lastTime));
      lastTime = time;
      lavaTex.offset.y = -time * 0.05;
      poolTex.offset.set(time * 0.02, -time * 0.03);
      lavaMat.emissiveIntensity = T.flowGlow * (1 + Math.sin(time * 1.7) * 0.15);
      rockMat.emissiveIntensity = 0.96 + Math.sin(time * 2.1) * 0.19;
      poolMat.emissiveIntensity = lavaMat.emissiveIntensity;
      bossGlow.intensity = 130 + Math.sin(time * 2.1) * 25;
      ringMat.opacity = 0.6 + Math.sin(time * 2.6) * 0.25;
      glowMat.opacity = 0.65 + Math.sin(time * 9) * 0.08;
      for (const set of crystalSets) set.mat.emissiveIntensity = (island === 'swamp' ? 1.35 : 0.75) + Math.sin(time * 2.3 + set.count) * 0.25;
      for (let i = 0; i < torchPos.length; i++) {
        const t = torchPos[i]!;
        const f = 1 + Math.sin(time * 12 + i * 2.1) * 0.22 + Math.sin(time * 7.3 + i) * 0.12;
        flameDummy.position.set(t.x, 3.1 + f * 0.1, t.z);
        flameDummy.scale.set(f, 1.5 * f, f);
        flameDummy.rotation.y = time * 2 + i;
        flameDummy.updateMatrix();
        flames.setMatrixAt(i, flameDummy.matrix);
      }
      flames.instanceMatrix.needsUpdate = true;
      const count = Math.round(EMBERS * lod.density);
      emberGeo.setDrawRange(0, count);
      for (let i = 0; i < count; i++) {
        if (T.rise) {
          emberPos[i * 3 + 1]! += emberSpd[i]! * dt;
          emberPos[i * 3]! += Math.sin(time + i) * 0.24 * dt;
          if (emberPos[i * 3 + 1]! > 14) emberPos[i * 3 + 1] = 0;
        } else {
          // Pollen and spores bob and drift sideways instead of rising.
          emberPos[i * 3 + 1] = 1 + (i % 8) * 1.5 + Math.sin(time * 0.7 * emberSpd[i]! + i) * 0.6;
          emberPos[i * 3]! += Math.sin(time * 0.4 + i) * 0.36 * dt;
          emberPos[i * 3 + 2]! += Math.cos(time * 0.3 + i * 1.3) * 0.3 * dt;
        }
      }
      for (const f of extraUpdates) f(time);
      emberAttr.needsUpdate = true;
      if (player) {
        lantern.position.set(player.x - MINE_ORIGIN.x, 3.2, player.z - MINE_ORIGIN.z);
      }
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      for (const set of crystalSets) set.mesh.dispose();
      tiles.dispose();
      jag.dispose();
      rockMesh.dispose();
      pillarMesh.dispose();
      flames.dispose();
      for (const f of extraDispose) f();
    },
  };
}
