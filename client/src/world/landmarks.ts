import * as THREE from 'three';
import { block, cyl, mat } from './blocks';
import { Inst, Tracker, rng } from './decor';
import { signTexture } from './signs';

export interface Landmark {
  /** Local to the island centre. */
  group: THREE.Group;
  /** Meshes the follow camera may not pass through. */
  colliders: THREE.Object3D[];
  update(time: number): void;
  dispose(): void;
}

function lamp(tracker: Tracker, color: number, emissive: number): THREE.MeshStandardMaterial {
  return tracker.track(new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 1.5, flatShading: true }));
}

/**
 * The Giant Tree (Jungle Isle): a huge twisted trunk with buttress roots, a wide layered canopy,
 * glowing amber sap and a root-framed cave mouth on its north (+z) side.
 */
export function createGiantTree(): Landmark {
  const group = new THREE.Group();
  const tracker = new Tracker();
  const colliders: THREE.Object3D[] = [];
  const rand = rng(909);
  const bark = tracker.track(new THREE.MeshStandardMaterial({ color: 0x6f4d2e, flatShading: true, roughness: 1 }));
  const barkDark = mat(0x4a3220);

  // Twisted trunk: stacked, slightly offset and rotated segments (wide at the base).
  const SEG = 6;
  const SEG_H = 4.6;
  for (let i = 0; i < SEG; i++) {
    const rBot = 6.9 - i * 0.62 - (i === 0 ? 0 : 0.1);
    const rTop = 6.9 - (i + 1) * 0.62;
    const mesh = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(rTop, rBot, SEG_H, 9, 1)), bark);
    mesh.position.set(Math.sin(i * 0.9) * 0.35 * i, SEG_H * i + SEG_H / 2, Math.cos(i * 1.3) * 0.25 * i);
    mesh.rotation.y = i * 0.55;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push(mesh);
  }
  const topY = SEG * SEG_H;

  // Buttress roots sweeping out of the base (not across the cave on the north side).
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.55) continue;
    const root = new THREE.Group();
    root.position.set(Math.cos(a) * 5.4, 1.6, Math.sin(a) * 5.4);
    root.rotation.y = Math.PI / 2 - a;
    const r = block(1.7 + rand() * 0.7, 1.5, 4.4, bark, 0, 0, 1.2, 0.35);
    r.rotation.x = -0.42;
    root.add(r);
    const knee = block(1.1, 2.4, 1.6, barkDark, 0, 1.2, -0.2, 0.3);
    root.add(knee);
    group.add(root);
    colliders.push(r);
  }

  // Layered canopy of flat leafy blobs.
  const canopy = new THREE.Group();
  const leafMat = tracker.track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }));
  const blobs = new Inst(new THREE.IcosahedronGeometry(1, 1), leafMat, 40, canopy, tracker, true);
  const layers: [number, number, number][] = [
    [topY - 3.5, 15, 3.6],
    [topY - 0.5, 11.5, 3.2],
    [topY + 2.3, 7.5, 2.8],
  ];
  for (const [y, r, h] of layers) blobs.addMix(0, y, 0, r, h, r, rand() * 3, 0x2f7a3a, 0x58a84a, rand());
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    const d = 9 + rand() * 7;
    const s = 3.8 + rand() * 3.2;
    blobs.addMix(Math.cos(a) * d, topY - 5.5 - rand() * 3, Math.sin(a) * d, s, s * 0.55, s, rand() * 3, 0x2a6e34, 0x6cb84e, rand());
  }
  blobs.done();
  group.add(canopy);
  // Vines hanging from the canopy edge.
  const vines = new Inst(new THREE.BoxGeometry(0.18, 1, 0.18), tracker.track(new THREE.MeshStandardMaterial({ flatShading: true })), 54, group, tracker);
  for (let i = 0; i < 54; i++) {
    const a = rand() * Math.PI * 2;
    const d = 8 + rand() * 9;
    const len = 3 + rand() * 8;
    vines.addMix(Math.cos(a) * d, topY - 7 - len / 2 + rand() * 1.5, Math.sin(a) * d, 1, len, 1, 0, 0x3f7a2e, 0x8fc447, rand());
  }
  vines.done();

  // Glowing amber sap: drips down the trunk and sticky blobs at their ends.
  const sapMat = lamp(tracker, 0xffb52e, 0xff9a10);
  const drips = new Inst(new THREE.BoxGeometry(0.22, 1, 0.22), sapMat, 30, group, tracker);
  const drops = new Inst(new THREE.SphereGeometry(0.3, 7, 5), sapMat, 30, group, tracker);
  for (let i = 0; i < 30; i++) {
    let a = rand() * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.7) a += 1.6;
    const y = 6 + rand() * (topY - 9);
    const rr = 6.9 - (y / topY) * 3.7 * 1.0 + 0.1;
    const len = 1.2 + rand() * 3.2;
    drips.add(Math.cos(a) * rr, y - len / 2, Math.sin(a) * rr, 1, len, 1, -a);
    drops.add(Math.cos(a) * (rr + 0.05), y - len, Math.sin(a) * (rr + 0.05), 1, 1.3, 1);
  }
  drips.done();
  drops.done();
  for (let i = 0; i < 6; i++) {
    const a = 0.4 + i * 1.0;
    const y = 5 + i * 3.2;
    const rr = 6.9 - (y / topY) * 3.7 + 0.15;
    const knot = block(1.6, 0.9, 0.3, sapMat, Math.cos(a) * rr, y, Math.sin(a) * rr, 0.1);
    knot.rotation.y = -a + Math.PI / 2;
    group.add(knot);
  }

  // ---- The cave mouth in the tree's base, north side. The portal button floats just in front.
  const dark = mat(0x0e0a08);
  const glow = lamp(tracker, 0xffa21a, 0xff8a10);
  group.add(block(4.8, 5.4, 1.6, dark, 0, 2.7, 6.7, 0.1));
  group.add(block(3.4, 3.8, 0.12, glow, 0, 2.2, 6.0, 0.04));
  group.add(block(3.6, 0.26, 1.7, glow, 0, 0.14, 6.9, 0.05));
  for (const s of [-1, 1]) {
    const post = block(1.2, 6.4, 1.3, bark, s * 3.0, 3.1, 7.2, 0.35);
    post.rotation.z = -s * 0.07;
    group.add(post);
    const curl = block(0.8, 3.4, 0.9, barkDark, s * 2.3, 6.2, 7.2, 0.3);
    curl.rotation.z = -s * 0.85;
    group.add(curl);
    group.add(block(0.7, 1.6, 0.8, bark, s * 4.2, 0.8, 7.7, 0.25));
  }
  group.add(block(5.2, 1.1, 1.4, bark, 0, 6.2, 7.2, 0.35));
  // Lanterns on little posts.
  const lampMat = lamp(tracker, 0xffd36a, 0xffa21a);
  for (const s of [-1, 1]) {
    group.add(block(0.2, 2.2, 0.2, barkDark, s * 5.4, 1.1, 8.8, 0.04));
    const l = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(0.5, 0.5, 0.5)), lampMat);
    l.position.set(s * 5.4, 2.5, 8.8);
    group.add(l);
  }
  // Sign board above the arch, facing out.
  const tex = tracker.track(signTexture(['Amber Mine', 'PvP zone'], '#ffb53a', '⚔️'));
  const signMat = tracker.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
  const board = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(5.2, 1.95, 0.2)), [barkDark, barkDark, barkDark, barkDark, signMat, barkDark]);
  board.position.set(0, 8.6, 7.25);
  board.castShadow = true;
  group.add(board);
  for (const s of [-1, 1]) group.add(block(0.2, 1.8, 0.2, barkDark, s * 2.0, 7.0, 7.2, 0.04));
  const light = new THREE.PointLight(0xffa83a, 50, 18, 1.6);
  light.position.set(0, 2.8, 8.6);
  group.add(light);
  // Mossy boulders at the roots.
  const moss = mat(0x5a7a3a);
  for (const [x, z, k] of [[-8.4, 3, 1.1], [8.2, 2.4, 1.3], [-6.5, -6.5, 0.9], [6.8, -6.2, 1.0]] as const) {
    const b = block(k * 1.8, k * 1.3, k * 1.6, moss, x, k * 0.6, z, 0.35);
    b.rotation.y = x;
    group.add(b);
  }

  return {
    group,
    colliders,
    update(time) {
      sapMat.emissiveIntensity = 1.2 + Math.sin(time * 1.8) * 0.35;
      glow.emissiveIntensity = 1.3 + Math.sin(time * 2.3) * 0.3;
      lampMat.emissiveIntensity = 1.5 + Math.sin(time * 9) * 0.2;
      light.intensity = 46 + Math.sin(time * 3.1) * 7;
      canopy.rotation.y = Math.sin(time * 0.15) * 0.02;
    },
    dispose() {
      group.removeFromParent();
      light.dispose();
      tracker.dispose();
    },
  };
}

/**
 * The Sunken Temple (Swamp Isle): a mossy stepped stone temple half sunk in the bog, glowing
 * moonstone runes, a floating moonstone orb on top and a cave entrance at the foot of its north
 * (+z) stairs.
 */
export function createSunkenTemple(): Landmark {
  const group = new THREE.Group();
  const tracker = new Tracker();
  const colliders: THREE.Object3D[] = [];
  const rand = rng(515);
  const stone = tracker.track(new THREE.MeshStandardMaterial({ color: 0x6d7a68, flatShading: true, roughness: 1 }));
  const stoneDark = mat(0x4b574f);
  const mossMat = tracker.track(new THREE.MeshStandardMaterial({ color: 0x4c7a3a, flatShading: true, roughness: 1 }));
  const runeMat = lamp(tracker, 0xb9c7ff, 0x8fa6ff);
  const mud = tracker.track(new THREE.MeshStandardMaterial({ color: 0x3f3a28, flatShading: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));

  // Mud ring and murky pools around the base.
  const ring = new THREE.Mesh(tracker.track(new THREE.CircleGeometry(10.5, 18)), mud);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.receiveShadow = true;
  group.add(ring);

  // Octagonal tiers (radius = vertex radius). Turned so one face points north (+z).
  const R = [6.9, 5.6, 4.3, 3.0];
  const H = [2.6, 2.4, 2.2, 2.0];
  let y = -0.9;
  const tops: number[] = [];
  const apothem = (r: number) => r * Math.cos(Math.PI / 8);
  R.forEach((r, i) => {
    const tier = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(r * 0.97, r, H[i]!, 8)), stone);
    tier.position.set(i === 0 ? 0.15 : 0, y + H[i]! / 2, 0);
    tier.rotation.y = Math.PI / 8;
    if (i === 0) tier.rotation.z = 0.025;
    if (i === 1) tier.rotation.x = -0.02;
    tier.castShadow = tier.receiveShadow = true;
    group.add(tier);
    colliders.push(tier);
    // Moss cap on top.
    const cap = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(r * 0.9, r * 0.95, 0.24, 8)), mossMat);
    cap.position.set(tier.position.x, y + H[i]! + 0.04, 0);
    cap.rotation.y = Math.PI / 8;
    group.add(cap);
    // A darker plinth line.
    const band = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(r * 1.0, r * 1.02, 0.3, 8)), stoneDark);
    band.position.set(tier.position.x, y + 0.5, 0);
    band.rotation.y = Math.PI / 8;
    group.add(band);
    y += H[i]!;
    tops.push(y);
  });

  // Moss blobs creeping over the stone.
  const mossBlobs = new Inst(new THREE.DodecahedronGeometry(0.6, 0), mossMat, 70, group, tracker);
  for (let i = 0; i < 70; i++) {
    const t = Math.floor(rand() * 3);
    const a = rand() * Math.PI * 2;
    const rr = R[t]! * (0.7 + rand() * 0.3);
    mossBlobs.addMix(Math.cos(a) * rr, tops[t]! - rand() * H[t]! * 0.6, Math.sin(a) * rr, 0.6 + rand() * 0.9, 0.3 + rand() * 0.4, 0.6 + rand() * 0.9, rand() * 3, 0x3f6d2f, 0x7aa84a, rand());
  }
  mossBlobs.done();

  // Moonstone runes on every face of every tier: a bar, a crossbar and a dot.
  const runes = new Inst(new THREE.BoxGeometry(1, 1, 1), runeMat, 140, group, tracker);
  R.forEach((r, i) => {
    const base = (i === 0 ? -0.9 : tops[i - 1]!) + H[i]! * 0.5;
    for (let k = 0; k < 8; k++) {
      const theta = (k * Math.PI) / 4; // face direction (0 = +z)
      if (i === 0 && k === 0) continue; // the entrance
      const d = apothem(r) * 0.985 + 0.05;
      const cx = Math.sin(theta) * d;
      const cz = Math.cos(theta) * d;
      const glyph = k % 3;
      runes.add(cx, base, cz, 0.18, 1.1, 0.12, theta);
      if (glyph !== 1) runes.add(cx + Math.cos(theta) * 0.35, base + 0.2, cz - Math.sin(theta) * 0.35, 0.7, 0.16, 0.12, theta);
      if (glyph !== 0) runes.add(cx - Math.cos(theta) * 0.45, base - 0.3, cz + Math.sin(theta) * 0.45, 0.2, 0.2, 0.12, theta);
    }
  });
  runes.done();

  // Stairs up the north face of the upper tiers.
  for (let i = 0; i < 9; i++) {
    const step = block(3.2 - i * 0.12, 0.5, 1.0, stone, 0, 1.5 + i * 0.62, apothem(R[1]!) + 1.0 - i * 0.55, 0.1);
    group.add(step);
  }
  // Top shrine: four pillars and a roof slab around a floating moonstone orb.
  const topY = tops[3]!;
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]] as const) {
    group.add(block(0.7, 3.6, 0.7, stoneDark, x, topY + 1.8, z, 0.18));
    group.add(block(0.9, 0.3, 0.9, mossMat, x, topY + 3.7, z, 0.1));
  }
  group.add(block(4.4, 0.5, 4.4, stone, 0, topY + 4.05, 0, 0.2));
  group.add(block(3.6, 0.3, 3.6, mossMat, 0, topY + 4.4, 0, 0.15));
  const orbMat = lamp(tracker, 0xdfe6ff, 0x9fb4ff);
  const orb = new THREE.Mesh(tracker.track(new THREE.IcosahedronGeometry(0.75, 1)), orbMat);
  orb.position.set(0, topY + 2.0, 0);
  group.add(orb);
  const orbLight = new THREE.PointLight(0x9fb4ff, 70, 34, 1.5);
  orbLight.position.set(0, topY + 2.4, 0);
  group.add(orbLight);

  // Entrance: a stone archway with a glowing frame at the foot of the north face.
  const ap = apothem(R[0]!);
  group.add(block(3.8, 3.2, 0.9, mat(0x0a1210), 0, 1.2, ap + 0.05, 0.1));
  group.add(block(3.0, 0.2, 1.4, runeMat, 0, 0.06, ap + 0.6, 0.04));
  for (const s of [-1, 1]) {
    group.add(block(0.8, 3.7, 1.1, stone, s * 2.25, 1.2, ap + 0.15, 0.2));
    group.add(block(0.22, 2.4, 0.14, runeMat, s * 2.25, 1.4, ap + 0.74, 0.04));
  }
  group.add(block(5.2, 0.9, 1.2, stone, 0, 3.4, ap + 0.15, 0.2));
  group.add(block(2.6, 0.2, 0.14, runeMat, 0, 3.4, ap + 0.78, 0.04));
  // Steps leading to the door.
  for (let i = 0; i < 3; i++) group.add(block(3.8 + i * 0.5, 0.18, 0.6, stone, 0, 0.1 + 0.02 * i, ap + 1.1 + i * 0.5, 0.05));
  // Sign on posts, left of the way in.
  const woodDark = mat(0x3b4430);
  const tex = tracker.track(signTexture(['Sunken Mine', 'PvP zone'], '#9fe0c8', '⚔️'));
  const signMat = tracker.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
  const board = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(5.2, 1.95, 0.2)), [woodDark, woodDark, woodDark, woodDark, signMat, woodDark]);
  board.position.set(-5.6, 3.6, 9.8);
  board.rotation.y = 0.25;
  board.castShadow = true;
  group.add(board);
  for (const dx of [-2.2, 2.2]) group.add(block(0.25, 3.0, 0.25, woodDark, -5.6 + dx, 1.5, 9.8 - dx * 0.25, 0.05));
  // Lanterns of moonstone.
  const lampMat = lamp(tracker, 0xdfe6ff, 0x9fb4ff);
  for (const s of [-1, 1]) {
    group.add(block(0.22, 2.2, 0.22, woodDark, s * 4.4, 1.1, 9.0, 0.04));
    const l = new THREE.Mesh(tracker.track(new THREE.BoxGeometry(0.5, 0.5, 0.5)), lampMat);
    l.position.set(s * 4.4, 2.5, 9.0);
    group.add(l);
  }
  const doorLight = new THREE.PointLight(0x9fb4ff, 35, 14, 1.6);
  doorLight.position.set(0, 2.4, ap + 1.8);
  group.add(doorLight);
  // Broken pillars and a few fallen blocks.
  for (const [x, z, h] of [[-8.2, 4.4, 2.6], [8.0, 5.2, 1.7], [-7.4, -6.8, 2.1], [7.8, -5.8, 3.0]] as const) {
    group.add(block(1.1, h, 1.1, stone, x, h / 2 - 0.2, z, 0.2));
    group.add(block(1.3, 0.25, 1.3, mossMat, x, h - 0.1, z, 0.1));
  }
  void cyl;

  return {
    group,
    colliders,
    update(time) {
      runeMat.emissiveIntensity = 1.2 + Math.sin(time * 1.7) * 0.5;
      lampMat.emissiveIntensity = 1.4 + Math.sin(time * 2.4) * 0.2;
      orbMat.emissiveIntensity = 1.5 + Math.sin(time * 2.1) * 0.4;
      orb.position.y = topY + 2.0 + Math.sin(time * 1.3) * 0.25;
      orb.rotation.y = time * 0.8;
      orbLight.intensity = 62 + Math.sin(time * 2.1) * 14;
      doorLight.intensity = 32 + Math.sin(time * 1.6) * 6;
    },
    dispose() {
      group.removeFromParent();
      orbLight.dispose();
      doorLight.dispose();
      tracker.dispose();
    },
  };
}
