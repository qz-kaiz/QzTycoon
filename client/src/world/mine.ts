import * as THREE from 'three';
import { MINE_LAYER_Z, MINE_ORIGIN, REGIONS } from '@qztycoon/shared';
import { block, mat } from './blocks';
import { signTexture } from './signs';

/** Colours of the mine: dark rock, glowing cracks, lava, crystals. */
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

const R = REGIONS.volcano_mine;
const HALF_W = R.rect!.maxX - MINE_ORIGIN.x;
const LENGTH = R.rect!.maxZ - MINE_ORIGIN.z;
const WALL_X = 28.5;
const WALL_H = 17;
const LAVA_X = 25;

export interface Mine {
  /** Everything, positioned at the mine origin. Hidden while the player is on the surface. */
  group: THREE.Group;
  /** Meshes the camera may not pass through. */
  colliders: THREE.Object3D[];
  update(time: number, camera: THREE.Camera, player: THREE.Vector3 | null): void;
  dispose(): void;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lavaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff5a14';
  g.fillRect(0, 0, 128, 128);
  const rand = rng(77);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = rand() > 0.5 ? '#ffb347' : '#ff7a1a';
    g.beginPath();
    g.ellipse(rand() * 128, rand() * 128, 6 + rand() * 16, 4 + rand() * 9, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 9; i++) {
    g.fillStyle = '#7a1c0a';
    g.beginPath();
    g.ellipse(rand() * 128, rand() * 128, 5 + rand() * 9, 3 + rand() * 5, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture(): THREE.CanvasTexture {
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
export function createMine(): Mine {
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
  const hemi = new THREE.HemisphereLight(0xffd0b0, 0x4a2a30, 1.9);
  const fill = new THREE.DirectionalLight(0xff9a60, 1.1);
  fill.position.set(-8, 30, 20);
  const lantern = new THREE.PointLight(0xffb070, 140, 40, 1.4);
  lantern.position.set(0, 3, 5);
  const bossGlow = new THREE.PointLight(0xff5a14, 140, 55, 1.4);
  bossGlow.position.set(0, 7, 100);
  group.add(hemi, fill, lantern, bossGlow);

  // ---- Floor: a slab plus instanced varied tiles
  const floor = new THREE.Mesh(track(new THREE.BoxGeometry(HALF_W * 2 + 1.6, 1, LENGTH + 4)), track(new THREE.MeshStandardMaterial({ color: MINE_COLORS.floorDark, flatShading: true, roughness: 1 })));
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
      tiles.setColorAt(n, col.setHex(MINE_COLORS.floor).lerp(col.clone().setHex(MINE_COLORS.floorDark), rand() * 0.8));
      n++;
    }
  }
  group.add(tiles);

  // ---- Boss arena: glowing ring and rune circle on the floor
  const ringMat = track(new THREE.MeshBasicMaterial({ color: MINE_COLORS.lava, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  const bossZ = (MINE_LAYER_Z[1] + LENGTH) / 2 + 2;
  const ring = new THREE.Mesh(track(new THREE.RingGeometry(12.2, 13, 40)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.09, bossZ);
  const ring2 = new THREE.Mesh(track(new THREE.RingGeometry(7.2, 7.6, 6)), ringMat);
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.set(0, 0.09, bossZ);
  group.add(ring, ring2);

  // ---- Walls (tall, so the camera never sees past them) with jagged rocks on the inside
  const wallMat = track(new THREE.MeshStandardMaterial({ color: MINE_COLORS.wall, flatShading: true, roughness: 1 }));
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
  const dayMat = track(new THREE.MeshBasicMaterial({ color: 0xcfe6dc }));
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
    jag.setColorAt(i, col.setHex(MINE_COLORS.wall).lerp(col.clone().setHex(MINE_COLORS.wallLight), rand()));
  }
  group.add(jag);

  // ---- Low lip between the walkway and the lava channels
  for (const side of [-1, 1]) {
    const lip = block(1, 1.3, LENGTH + 4, mat(0x4a3a52), side * (HALF_W + 0.5), 0.5, LENGTH / 2, 0.15);
    group.add(lip);
  }

  // ---- Lava rivers (scrolling) along both sides, plus pools in the boss chamber
  const lavaTex = track(lavaTexture());
  lavaTex.repeat.set(1.4, (LENGTH + 10) / 14);
  const lavaMat = track(new THREE.MeshStandardMaterial({ map: lavaTex, emissive: 0xffffff, emissiveMap: lavaTex, emissiveIntensity: 1.1, roughness: 0.6 }));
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
  const poolMat = track(new THREE.MeshStandardMaterial({ map: poolTex, emissive: 0xffffff, emissiveMap: poolTex, emissiveIntensity: 1.1, roughness: 0.6 }));
  for (const [x, z, r] of [
    [-16, bossZ + 12, 4.5],
    [17, bossZ + 10, 5],
    [-17, bossZ - 14, 3.2],
    [16, bossZ - 15, 3.6],
  ] as const) {
    const pool = new THREE.Mesh(track(new THREE.CircleGeometry(r, 10)), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.07, z);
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
  const rockMat = track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 }));
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rocks.length * 2));
  let rn = 0;
  for (const o of rocks) {
    for (let k = 0; k < 2; k++) {
      const r = o.r * (k ? 0.75 : 1.08);
      p.set(o.x + (k ? (rand() - 0.5) * 1.2 : 0), r * 1.1 + (k ? 1.4 : 0), o.z + (k ? (rand() - 0.5) * 1.2 : 0));
      q.setFromEuler(e.set(0, rand() * 3, 0));
      rockMesh.setMatrixAt(rn, m.compose(p, q, s.set(r, r * (1.2 + rand() * 0.3), r)));
      rockMesh.setColorAt(rn, col.setHex(MINE_COLORS.wall).lerp(col.clone().setHex(MINE_COLORS.wallLight), rand() * 0.9));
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
    pillarMesh.setColorAt(i, col.setHex(MINE_COLORS.wallLight));
  });
  pillarMesh.count = pillars.length;
  group.add(pillarMesh);
  // Glowing cracks on every rock and pillar.
  const crackGeo = track(new THREE.BoxGeometry(0.1, 1, 0.1));
  const crackMat = track(new THREE.MeshBasicMaterial({ color: MINE_COLORS.lavaHot }));
  const allSolids = [...rocks.map((o) => ({ ...o, h: o.r * 2.2 })), ...pillars.map((o) => ({ ...o, h: 8 }))];
  const cracks = new THREE.InstancedMesh(crackGeo, crackMat, allSolids.length * 3);
  let cn = 0;
  for (const o of allSolids) {
    for (let k = 0; k < 3; k++) {
      const a = rand() * Math.PI * 2;
      const len = 1.2 + rand() * (o.h * 0.5);
      p.set(o.x + Math.cos(a) * o.r * 0.9, 0.8 + rand() * (o.h * 0.6), o.z + Math.sin(a) * o.r * 0.9);
      q.setFromEuler(e.set((rand() - 0.5) * 0.5, -a, (rand() - 0.5) * 0.6));
      cracks.setMatrixAt(cn++, m.compose(p, q, s.set(1, len, 1)));
    }
  }
  group.add(cracks);

  // ---- Crystals on the walls and around the boss chamber (three emissive colours)
  const crystalGeo = track(new THREE.OctahedronGeometry(0.5, 0));
  const crystalSets = [
    { color: 0x7af3ff, count: 34 },
    { color: 0xb072ff, count: 30 },
    { color: 0xff3b6b, count: 24 },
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
  const flameMat = track(new THREE.MeshBasicMaterial({ color: MINE_COLORS.lavaHot }));
  const flames = new THREE.InstancedMesh(flameGeo, flameMat, TORCH_Z.length * 2);
  const glowTex = track(glowTexture());
  const glowMat = track(new THREE.SpriteMaterial({ map: glowTex, color: 0xff9a40, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8 }));
  const torchPos: { x: number; z: number }[] = [];
  for (const z of TORCH_Z) {
    for (const side of [-1, 1]) {
      const x = side * (HALF_W - 0.3);
      group.add(block(0.3, 2.6, 0.3, mat(MINE_COLORS.woodDark), x, 1.3, z, 0.06));
      group.add(block(0.8, 0.3, 0.8, mat(0x4d4651), x, 2.7, z, 0.08));
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(4.5, 4.5, 1);
      glow.position.set(x, 3.2, z);
      group.add(glow);
      torchPos.push({ x, z });
    }
  }
  group.add(flames);

  // ---- Signs: arches over the two chokepoints, an entrance board and the PvP warning
  const sign = (tex: THREE.Texture, x: number, y: number, z: number, w = 5.6) => {
    const sm = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
    track(tex);
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(w, w * 0.375, 0.2)), [mat(MINE_COLORS.woodDark), mat(MINE_COLORS.woodDark), mat(MINE_COLORS.woodDark), mat(MINE_COLORS.woodDark), sm, mat(MINE_COLORS.woodDark)]);
    board.position.set(x, y, z);
    board.castShadow = true;
    // Face -z (toward players walking in): the textured face is +z, so turn the board around.
    board.rotation.y = Math.PI;
    group.add(board);
  };
  const gapArch = (z: number, tex: THREE.Texture) => {
    // Tall arch so the follow camera passes underneath the sign instead of behind it.
    for (const x of [-3.9, 3.9]) group.add(block(0.6, 13, 0.6, mat(MINE_COLORS.woodDark), x, 6.5, z, 0.1));
    group.add(block(8.8, 0.7, 0.8, mat(MINE_COLORS.wood), 0, 13.2, z, 0.12));
    for (const x of [-2.5, 2.5]) group.add(block(0.12, 1.4, 0.12, mat(0x2a1a10), x, 12.15, z, 0.03));
    sign(tex, 0, 10.8, z);
  };
  gapArch(MINE_LAYER_Z[0], signTexture(['Layer 2', 'Cave Bats and Slimes'], '#ffc83d'));
  gapArch(MINE_LAYER_Z[1], signTexture(['Boss Chamber', 'Lava Golem'], '#ff5a4a', '💀'));
  // Entrance boards stand high and off to the sides, clear of the camera.
  sign(signTexture(['Layer 1', 'Magma Slimes'], '#7be07b'), -12, 8.6, 7, 4.8);
  sign(signTexture(['Volcano Mine', 'PvP is on: stay alert!'], '#ff4d5e', '⚔️'), 12, 8.6, 7, 4.8);
  for (const x of [-12, 12]) group.add(block(0.3, 7.6, 0.3, mat(MINE_COLORS.woodDark), x, 3.8, 7.2, 0.06));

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

  // ---- Floating embers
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
  const emberMat = track(new THREE.PointsMaterial({ map: glowTex, color: 0xffa040, size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  group.add(embers);

  const flameDummy = new THREE.Object3D();
  group.visible = false;

  return {
    group,
    colliders,
    update(time, _camera, player) {
      lavaTex.offset.y = -time * 0.05;
      poolTex.offset.set(time * 0.02, -time * 0.03);
      lavaMat.emissiveIntensity = 0.95 + Math.sin(time * 1.7) * 0.15;
      poolMat.emissiveIntensity = lavaMat.emissiveIntensity;
      bossGlow.intensity = 130 + Math.sin(time * 2.1) * 25;
      ringMat.opacity = 0.6 + Math.sin(time * 2.6) * 0.25;
      glowMat.opacity = 0.65 + Math.sin(time * 9) * 0.08;
      for (const set of crystalSets) set.mat.emissiveIntensity = 0.75 + Math.sin(time * 2.3 + set.count) * 0.25;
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
      for (let i = 0; i < EMBERS; i++) {
        emberPos[i * 3 + 1]! += emberSpd[i]! * 0.016;
        emberPos[i * 3]! += Math.sin(time + i) * 0.004;
        if (emberPos[i * 3 + 1]! > 14) emberPos[i * 3 + 1] = 0;
      }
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
      cracks.dispose();
      flames.dispose();
    },
  };
}
