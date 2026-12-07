import * as THREE from 'three';
import type { MonsterKind } from '@qztycoon/shared';
import { block, mat } from './blocks';

export interface Model {
  root: THREE.Group;
  /** Materials owned by this mob (flashed white when hit; disposed with it). */
  mats: THREE.MeshStandardMaterial[];
  /** Height of the top of the model (HP bar sits above it). */
  height: number;
  /** Animate: walk 0..1, attack 0..1 (1 = just started), time in seconds, bounce phase. */
  animate(walk: number, attack: number, time: number, phase: number, hop?: number): void;
  /** Free anything beyond the owned materials (shared rigs). */
  dispose?(): void;
}

export function ownMat(list: THREE.MeshStandardMaterial[], color: number, glow = 0, opacity = 1): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7 });
  if (glow > 0) {
    m.emissive.setHex(color);
    m.emissiveIntensity = glow;
  }
  if (opacity < 1) {
    m.transparent = true;
    m.opacity = opacity;
  }
  m.userData.glow = glow;
  m.userData.emissive = glow > 0 ? color : 0;
  list.push(m);
  return m;
}

export const WHITE = mat(0xffffff);
export const BLACK = mat(0x1a1014);

/** Cute but menacing eyes: white blocks, dark pupils, angled brows. Faces +z. */
export function addEyes(parent: THREE.Object3D, x: number, y: number, z: number, size: number, browMat: THREE.Material): void {
  for (const s of [-1, 1]) {
    parent.add(block(size, size * 1.15, size * 0.5, WHITE, s * x, y, z, size * 0.25));
    parent.add(block(size * 0.5, size * 0.6, size * 0.3, BLACK, s * x, y - size * 0.05, z + size * 0.25, size * 0.1));
    const brow = block(size * 1.3, size * 0.32, size * 0.5, browMat, s * x, y + size * 0.85, z + size * 0.05, size * 0.1);
    brow.rotation.z = -s * 0.5;
    parent.add(brow);
  }
}

const octa = new THREE.OctahedronGeometry(0.5, 0);
function gem(m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh {
  const mesh = new THREE.Mesh(octa, m);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  return mesh;
}

/** Crystal Beetle: a chunky beetle with a faceted crystal shell and six wiggling legs. */
export function buildBeetle(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const skin = ownMat(mats, 0x3b4a2a);
  const skinLight = ownMat(mats, 0x56703a);
  const crystalA = ownMat(mats, 0x4fe3c1, 0.8);
  const crystalB = ownMat(mats, 0xc78bff, 0.8);
  body.add(block(1.5, 0.8, 2.0, skin, 0, 0.75, 0, 0.3));
  body.add(block(1.2, 0.5, 1.5, skinLight, 0, 1.15, -0.1, 0.25));
  // Faceted shell: a ridge of crystals along its back.
  const shell = new THREE.Group();
  shell.add(gem(crystalA, 0, 1.55, -0.1, 1.6, 1.5, 2.2));
  shell.add(gem(crystalB, -0.55, 1.35, -0.55, 0.9, 1.3, 1.0));
  shell.add(gem(crystalB, 0.55, 1.35, -0.45, 0.9, 1.2, 1.0));
  shell.add(gem(crystalA, 0, 1.4, -0.95, 0.8, 1.1, 0.9));
  shell.add(gem(crystalA, 0.3, 1.75, 0.25, 0.6, 0.9, 0.6));
  body.add(shell);
  const head = new THREE.Group();
  head.position.set(0, 0.75, 1.0);
  head.add(block(1.0, 0.7, 0.8, skinLight, 0, 0, 0.1, 0.25));
  addEyes(head, 0.26, 0.12, 0.5, 0.26, skin);
  const jaws: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const j = block(0.2, 0.2, 0.7, mat(0xe8dcc4), s * 0.3, -0.22, 0.55, 0.05);
    head.add(j);
    jaws.push(j);
  }
  for (const s of [-1, 1]) {
    const horn = block(0.14, 0.14, 0.9, mat(0xe8dcc4), s * 0.22, 0.3, 0.6, 0.04);
    horn.rotation.x = -0.35;
    head.add(horn);
  }
  body.add(head);
  const legs: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const row = Math.floor(i / 2) - 1;
    const leg = new THREE.Group();
    leg.position.set(side * 0.7, 0.5, row * 0.65);
    const l = block(0.7, 0.14, 0.16, skin, side * 0.35, -0.05, 0, 0.05);
    l.rotation.z = side * 0.4;
    leg.add(l);
    body.add(leg);
    legs.push(leg);
  }
  root.add(body);
  return {
    root,
    mats,
    height: 2.2,
    animate(walk, attack, time, phase) {
      for (let i = 0; i < legs.length; i++) legs[i]!.rotation.y = Math.sin(phase * 1.5 + i * 2.1) * 0.5 * (0.2 + walk) * (i % 2 ? 1 : -1);
      body.position.y = Math.abs(Math.sin(phase)) * 0.06 * walk + Math.sin(time * 2) * 0.02;
      const a = attack > 0 ? Math.sin(attack * Math.PI) : 0;
      body.position.z = a * 0.6;
      head.rotation.x = a * 0.5;
      jaws[0]!.rotation.y = a * 0.5;
      jaws[1]!.rotation.y = -a * 0.5;
      shell.scale.setScalar(1 + a * 0.12);
    },
  };
}

/** Vine Creeper: a walking leafy plant on root legs that whips with two vine arms. */
export function buildCreeper(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const green = ownMat(mats, 0x3f8a35);
  const leaf = ownMat(mats, 0x6cc044);
  const stem = ownMat(mats, 0x7a5a30);
  const petal = ownMat(mats, 0xff6aa8, 0.5);
  body.add(block(0.9, 1.3, 0.9, green, 0, 1.15, 0, 0.3));
  body.add(block(0.7, 0.5, 0.2, leaf, 0, 1.0, 0.45, 0.08));
  // A leafy crown, with a bud for a face.
  const crown = new THREE.Group();
  crown.position.set(0, 1.9, 0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const l = block(0.35, 1.0, 0.12, i % 2 ? leaf : green, Math.cos(a) * 0.45, 0.2, Math.sin(a) * 0.45, 0.04);
    l.rotation.set(Math.sin(a) * 0.6, -a, -Math.cos(a) * 0.6);
    crown.add(l);
  }
  crown.add(block(0.55, 0.5, 0.55, petal, 0, 0.1, 0, 0.18));
  addEyes(crown, 0.16, 0.12, 0.28, 0.16, stem);
  body.add(crown);
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.3, 0.7, 0);
    leg.add(block(0.28, 0.9, 0.28, stem, 0, -0.35, 0, 0.08));
    leg.add(block(0.55, 0.12, 0.7, stem, 0, -0.8, 0.12, 0.05));
    body.add(leg);
    legs.push(leg);
  }
  // Vine whips: three-segment chains.
  const arms: THREE.Group[] = [];
  const tips: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.6, 1.5, 0);
    const mid = new THREE.Group();
    mid.position.set(s * 0.55, -0.1, 0.1);
    arm.add(block(0.2, 0.2, 0.7, green, s * 0.2, 0, 0.1, 0.06));
    mid.add(block(0.16, 0.16, 0.8, leaf, 0, 0, 0.35, 0.05));
    const tip = new THREE.Group();
    tip.position.set(0, 0, 0.8);
    tip.add(block(0.3, 0.3, 0.3, petal, 0, 0, 0.1, 0.1));
    mid.add(tip);
    arm.add(mid);
    body.add(arm);
    arms.push(arm);
    tips.push(tip);
  }
  root.add(body);
  return {
    root,
    mats,
    height: 2.8,
    animate(walk, attack, time, phase) {
      const step = Math.sin(phase * 0.9);
      legs[0]!.rotation.x = step * 0.6 * walk;
      legs[1]!.rotation.x = -step * 0.6 * walk;
      body.position.y = Math.abs(step) * 0.1 * walk;
      const sway = Math.sin(time * 2.2) * 0.1;
      const a = attack > 0 ? Math.sin(attack * Math.PI) : 0;
      // The whip winds back, then cracks forward.
      const crack = attack > 0 ? (attack > 0.5 ? -(attack - 0.5) * 2 * 1.6 : (0.5 - attack) * 2 * 1.2) : 0;
      arms[0]!.rotation.set(0.1 + sway + crack * 0.6, -0.4 + a * 0.5, 0.3);
      arms[1]!.rotation.set(0.1 - sway + crack * 0.6, 0.4 - a * 0.5, -0.3);
      tips[0]!.rotation.y = Math.sin(time * 5) * 0.3 * (1 + a * 2);
      tips[1]!.rotation.y = -Math.sin(time * 5) * 0.3 * (1 + a * 2);
      body.rotation.x = a * 0.25;
    },
  };
}

interface GolemStyle {
  rock: number;
  rockLight: number;
  glow: number;
  /** Translucent bodies (amber). */
  opacity: number;
  /** 1 = normal build; > 1 = broader and shorter. */
  wide: number;
  /** Seconds-ish multiplier of the walk and attack animations (slower = heavier). */
  slow: number;
  /** Add decorations to the torso (and arms). */
  decorate(torso: THREE.Group, arms: THREE.Group[], mats: THREE.MeshStandardMaterial[], matSet: { rock: THREE.MeshStandardMaterial; light: THREE.MeshStandardMaterial; glow: THREE.MeshStandardMaterial }): ((time: number, walk: number, attack: number) => void) | void;
}

/** A big blocky golem or titan: torso with head, two long arms that slam, two stumpy legs. */
function buildGolemLike(style: GolemStyle): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const rock = ownMat(mats, style.rock, 0, style.opacity);
  const rockLight = ownMat(mats, style.rockLight, 0, style.opacity);
  const glow = ownMat(mats, style.glow, 1.4);
  const w = style.wide;
  const body = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 3.1;
  torso.add(block(3.8 * w, 3.2, 2.6 * w, rock, 0, 0.6, 0, 0.4));
  torso.add(block(4.5 * w, 1.0, 3.1 * w, rockLight, 0, 2.0, 0, 0.35));
  // Glowing core in the chest.
  torso.add(block(1.5, 1.3, 0.3, glow, 0, 0.5, 1.3 * w, 0.14));
  torso.add(block(1.5, 1.3, 0.3, glow, 0, 0.5, -1.3 * w, 0.14));
  // Head.
  torso.add(block(1.8 * w, 1.4, 1.6 * w, rockLight, 0, 3.0, 0.25, 0.3));
  for (const s of [-1, 1]) {
    torso.add(block(0.5, 0.35, 0.2, glow, s * 0.5, 3.05, 1.05 * w, 0.08));
    const brow = block(0.85, 0.24, 0.3, rock, s * 0.5, 3.42, 1.05 * w, 0.06);
    brow.rotation.z = -s * 0.45;
    torso.add(brow);
  }
  torso.add(block(0.9, 0.2, 0.15, BLACK, 0, 2.55, 1.05 * w, 0.05));
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 2.55 * w, 1.7, 0);
    arm.add(block(1.2 * w, 3.0, 1.3 * w, rock, 0, -1.2, 0, 0.35));
    arm.add(block(1.8 * w, 1.6, 1.8 * w, rockLight, 0, -3.0, 0, 0.35));
    arm.add(block(1.2 * w, 0.2, 1.2 * w, glow, 0, -2.2, 0, 0.05));
    torso.add(arm);
    arms.push(arm);
  }
  const extra = style.decorate(torso, arms, mats, { rock, light: rockLight, glow });
  body.add(torso);
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 1.0 * w, 3.0, 0);
    leg.add(block(1.6 * w, 3.0, 1.7 * w, rock, 0, -1.5, 0, 0.35));
    leg.add(block(1.9 * w, 0.5, 2.2 * w, rockLight, 0, -2.85, 0.2, 0.15));
    body.add(leg);
    legs.push(leg);
  }
  root.add(body);
  return {
    root,
    mats,
    height: 7.4,
    animate(walk, attack, time, phase) {
      const step = Math.sin(phase * 0.55 * style.slow);
      legs[0]!.rotation.x = step * 0.45 * walk;
      legs[1]!.rotation.x = -step * 0.45 * walk;
      body.position.y = Math.abs(step) * 0.28 * walk + Math.sin(time * 1.5) * 0.04;
      body.rotation.z = step * 0.05 * walk;
      let raise = 0;
      if (attack > 0) {
        const t = 1 - attack;
        raise = t < 0.5 ? (t / 0.5) * 2.6 : 2.6 - ((t - 0.5) / 0.5) * 3.2;
      }
      const swing = step * 0.4 * walk;
      arms[0]!.rotation.x = -raise + swing;
      arms[1]!.rotation.x = -raise - swing;
      torso.rotation.x = attack > 0 ? Math.max(0, Math.sin(attack * Math.PI)) * 0.2 : 0;
      extra?.(time, walk, attack);
    },
  };
}

/** Amber Golem (Amber Mine boss): glowing amber blocks with fossils inside and a molten core. */
export function buildAmberGolem(): Model {
  const fossilMat = mat(0x2a1708);
  const crystal = mat(0xffd36a, 0.9);
  return buildGolemLike({
    rock: 0xe39a1c,
    rockLight: 0xffbe4a,
    glow: 0xfff0a0,
    opacity: 0.88,
    wide: 1,
    slow: 1,
    decorate(torso, arms) {
      // Fossils trapped inside: tiny beetles, ribs and a leaf pressed against the surface.
      torso.add(block(0.9, 0.35, 0.12, fossilMat, -1.1, 1.3, 1.34, 0.04));
      torso.add(block(0.3, 0.7, 0.12, fossilMat, -1.5, 0.3, 1.34, 0.04));
      for (let i = 0; i < 4; i++) torso.add(block(0.16, 0.8, 0.12, fossilMat, 0.9 + i * 0.28, 1.0, 1.34, 0.03)).rotation.z = 0.25;
      torso.add(block(0.5, 0.3, 0.12, fossilMat, 1.2, 0.0, 1.34, 0.04));
      torso.add(block(0.8, 0.35, 0.12, fossilMat, 0.6, 1.9, -1.34, 0.04));
      // Amber shards on the shoulders and a crown of crystals.
      for (const s of [-1, 1]) {
        torso.add(gem(crystal, s * 2.4, 2.9, 0, 0.9, 2.0, 0.9)).rotation.z = -s * 0.3;
        torso.add(gem(crystal, s * 1.3, 3.9, -0.2, 0.6, 1.4, 0.6)).rotation.z = -s * 0.2;
      }
      torso.add(gem(crystal, 0, 4.2, -0.2, 0.7, 1.6, 0.7));
      // Mossy vines draped over an arm.
      const moss = mat(0x4f8a35);
      arms[1]!.add(block(1.3, 0.3, 1.4, moss, 0, -0.3, 0, 0.1));
    },
  });
}

/** Mud Titan (Sunken Mine boss): a hulking mud body with mossy shoulders and a dripping slow stomp. */
export function buildMudTitan(): Model {
  const moss = mat(0x5f9a3a);
  const drips: THREE.Mesh[] = [];
  const dripMat = mat(0x6b5a38);
  return buildGolemLike({
    rock: 0x6b5a38,
    rockLight: 0x867048,
    glow: 0xd8ff5a,
    opacity: 1,
    wide: 1.2,
    slow: 0.6,
    decorate(torso, arms) {
      for (const s of [-1, 1]) {
        torso.add(block(2.4, 0.7, 2.2, moss, s * 2.7, 2.3, 0, 0.3));
        torso.add(block(1.2, 0.5, 1.1, moss, s * 3.0, 2.8, 0.2, 0.25));
        arms[s < 0 ? 0 : 1]!.add(block(1.3, 0.5, 1.4, moss, 0, -0.1, 0, 0.2));
      }
      torso.add(block(2.0, 0.4, 1.6, moss, 0, 3.8, 0.2, 0.2));
      for (let i = 0; i < 7; i++) {
        const d = block(0.22, 0.7, 0.22, dripMat, -2.2 + i * 0.75, 0.5, 1.6 + (i % 2) * 0.05, 0.06);
        torso.add(d);
        drips.push(d);
      }
      return (time, _walk, attack) => {
        drips.forEach((d, i) => {
          const f = (time * 0.7 + i * 0.37) % 1;
          d.position.y = 0.9 - f * 2.2;
          d.scale.y = 0.4 + f * 1.1;
        });
        // A slow stomp: the whole body sinks, then drops.
        void attack;
      };
    },
  });
}

/** Bog Lurker: a squat swampy blob-frog with glowing eyes on stalks and a wide mouth. */
export function buildLurker(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const skin = ownMat(mats, 0x4a5a2a);
  const belly = ownMat(mats, 0x8a9a52);
  const glow = ownMat(mats, 0xe8ff4a, 1.4);
  const mouthMat = ownMat(mats, 0x5a1a22);
  body.add(block(2.0, 1.2, 1.9, skin, 0, 0.8, 0, 0.45));
  body.add(block(1.5, 0.6, 1.5, belly, 0, 0.35, 0.2, 0.3));
  for (const [x, z, k] of [[-0.6, -0.4, 0.45], [0.5, -0.5, 0.38], [0, -0.7, 0.5]] as const) body.add(block(k, k * 0.7, k, ownMat(mats, 0x6a7a38), x, 1.45, z, 0.15));
  // Eyes on top bumps.
  for (const s of [-1, 1]) {
    body.add(block(0.5, 0.45, 0.5, skin, s * 0.55, 1.5, 0.45, 0.18));
    body.add(block(0.34, 0.34, 0.2, glow, s * 0.55, 1.58, 0.72, 0.08));
    body.add(block(0.12, 0.26, 0.1, BLACK, s * 0.55, 1.58, 0.84, 0.03));
  }
  const mouth = block(1.4, 0.18, 0.2, mouthMat, 0, 0.7, 0.95, 0.05);
  body.add(mouth);
  const jaw = block(1.5, 0.35, 0.8, skin, 0, 0.5, 0.65, 0.18);
  body.add(jaw);
  const legs: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const l = block(0.7, 0.5, 1.0, skin, s * 1.0, 0.3, -0.3, 0.2);
    body.add(l);
    legs.push(l);
  }
  root.add(body);
  return {
    root,
    mats,
    height: 2.3,
    animate(walk, attack, time, phase) {
      const hop = Math.abs(Math.sin(phase * 0.45)) * walk;
      const jig = Math.sin(time * 2.4) * 0.03 * (1 - walk);
      let sy = 1 + hop * 0.22 + jig;
      let sx = 1 / Math.sqrt(sy);
      body.position.y = hop * 0.8;
      const a = attack > 0 ? Math.sin(attack * Math.PI) : 0;
      body.position.z = a * 0.8;
      sy *= 1 - a * 0.2;
      sx *= 1 + a * 0.2;
      body.scale.set(sx, sy, sx);
      jaw.rotation.x = a * 0.8;
      mouth.scale.y = 1 + a * 2;
      glow.emissiveIntensity = 1.2 + Math.sin(time * 4) * 0.3 + a;
      legs[0]!.rotation.x = -hop * 0.5;
      legs[1]!.rotation.x = -hop * 0.5;
    },
  };
}

/** Will-o'-Wisp: a glowing orb with a little face, hovering at head height with a trail of sparks. */
export function buildWisp(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const orb = new THREE.Group();
  const core = ownMat(mats, 0xd6fff4, 1.8);
  const halo = ownMat(mats, 0x6ff0d0, 1.0, 0.55);
  const sparkMat = ownMat(mats, 0xb8fff0, 1.6);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), core);
  const haloMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 1), halo);
  orb.add(ball, haloMesh);
  orb.add(block(0.12, 0.2, 0.1, BLACK, -0.17, 0.08, 0.46, 0.03));
  orb.add(block(0.12, 0.2, 0.1, BLACK, 0.17, 0.08, 0.46, 0.03));
  orb.add(block(0.22, 0.06, 0.08, BLACK, 0, -0.14, 0.47, 0.02));
  // A flame-like tail pointing back.
  const tail = block(0.35, 0.35, 1.0, halo, 0, 0, -0.9, 0.12);
  orb.add(tail);
  const sparks: THREE.Mesh[] = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.1, 0);
  for (let i = 0; i < 7; i++) {
    const sp = new THREE.Mesh(sparkGeo, sparkMat);
    sparks.push(sp);
    root.add(sp);
  }
  root.add(orb);
  return {
    root,
    mats,
    height: 3.0,
    animate(walk, attack, time) {
      const a = attack > 0 ? Math.sin(attack * Math.PI) : 0;
      orb.position.y = 1.9 + Math.sin(time * 2.4) * 0.22;
      orb.position.z = a * 1.0;
      const s = 1 + Math.sin(time * 7) * 0.05 + a * 0.35;
      orb.scale.setScalar(s);
      haloMesh.scale.setScalar(1 + Math.sin(time * 3) * 0.08);
      orb.rotation.z = Math.sin(time * 1.7) * 0.15;
      tail.scale.z = 1 + walk * 0.8 + a;
      for (let i = 0; i < sparks.length; i++) {
        const k = i / sparks.length;
        const back = -0.5 - k * (1.6 + walk * 1.2);
        const sp = sparks[i]!;
        sp.position.set(Math.sin(time * 5 + i * 1.9) * 0.3 * (1 - k * 0.4), orb.position.y + Math.sin(time * 4 + i) * 0.25, back);
        sp.scale.setScalar(Math.max(0.2, 1 - k * 0.8));
      }
    },
  };
}

/** Death-poof sparkle colour for each monster. */
export const DEATH_COLOR: Record<MonsterKind, number> = {
  magma_slime: 0xffc247,
  cave_bat: 0xffc247,
  lava_golem: 0xff6a1f,
  crystal_beetle: 0x7af3ff,
  vine_creeper: 0x7be07b,
  amber_golem: 0xffb53a,
  bog_lurker: 0xd8ff5a,
  will_o_wisp: 0xb8fff0,
  mud_titan: 0x9acd5a,
};
