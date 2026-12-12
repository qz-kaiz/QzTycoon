import type * as THREE from 'three';
import type { BodyType, DinoDef } from '@qztycoon/shared';
import { hashId, mixColor, PartBuilder, rng } from './partBuilder';

/**
 * The 12 body builders. Each returns merged vertex-coloured geometries for the rigid parts of a
 * dino (torso, head, tail, legs, arms, wings) plus where each part pivots, in body-local space
 * (+z forward, +y up). The rig puts the dino on the ground automatically, so the numbers here only
 * need to be self-consistent. Units: blocks before the species scale.
 */
export type V3 = readonly [number, number, number];

export interface Limb {
  at: V3;
  geo: THREE.BufferGeometry;
  /** Walk-cycle phase offset in radians. */
  phase: number;
  /** +1 / -1 for wings and flippers. */
  side?: 1 | -1;
}

export interface Spec {
  torso: THREE.BufferGeometry;
  head?: { at: V3; geo: THREE.BufferGeometry };
  tail?: { at: V3; geo: THREE.BufferGeometry; tip?: { at: V3; geo: THREE.BufferGeometry } };
  legs: Limb[];
  arms: Limb[];
  wings: Limb[];
  /** Heads are drawn a little big on purpose (cute); 1 = as built. */
  headScale?: number;
  /** Max leg swing in radians. */
  stride: number;
  flyer?: boolean;
  swimmer?: boolean;
  /** Extra hover height for flyers (base units). */
  hover?: number;
}

export interface Pal {
  main: number;
  belly: number;
  accent: number;
  dark: number;
  cream: number;
  /** 0 plain, 1 spots, 2 stripes */
  pattern: 0 | 1 | 2;
  rand: () => number;
}

const CREAM = 0xf7ecd2;
const EYE_DARK = 0x1d1417;

/** Species colours plus a deterministic variation from a hash of the id. */
export function paletteFor(def: DinoDef): Pal {
  const h = hashId(def.id);
  const bellyFromAccent = (h >>> 3) & 1;
  const pat = h % 4;
  return {
    main: def.color,
    accent: def.accent,
    belly: bellyFromAccent ? mixColor(def.accent, CREAM, 0.55) : mixColor(def.color, CREAM, 0.62),
    dark: mixColor(def.color, 0x1d1417, 0.38),
    cream: CREAM,
    pattern: pat === 0 ? 0 : pat === 2 ? 2 : 1,
    rand: rng(h ^ 0x9e3779b9),
  };
}

function eyes(b: PartBuilder, y: number, z: number, spread: number, r: number): void {
  r *= 1.12;
  b.pair((s) => {
    b.ball(r, r * 1.08, r * 0.82, s * spread, y, z, 0xffffff);
    b.ball(r * 0.64, r * 0.73, r * 0.4, s * (spread + r * 0.14), y - r * 0.04, z + r * 0.62, EYE_DARK);
    b.ball(r * 0.23, r * 0.25, r * 0.17, s * (spread + r * 0.24), y + r * 0.26, z + r * 0.9, 0xffffff);
  });
}

/** Ellipsoid torso with a lighter belly and the species' spots or stripes. */
function torso(b: PartBuilder, p: Pal, rx: number, ry: number, rz: number, cy = 0, cz = 0): void {
  b.ball(rx, ry, rz, 0, cy, cz, p.main);
  b.ball(rx * 0.97, ry * 0.78, rz * 0.92, 0, cy - ry * 0.3, cz + rz * 0.05, p.belly);
  if (p.pattern === 1) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x = (p.rand() * 2 - 1) * rx * 0.62;
      const z = (p.rand() * 2 - 1) * rz * 0.7;
      const top = ry * Math.sqrt(Math.max(0.05, 1 - (x / rx) ** 2 - (z / rz) ** 2));
      const r = 0.07 + p.rand() * 0.07;
      b.ball(r, r * 0.6, r, x, cy + top * 0.97, cz + z, p.dark);
    }
  } else if (p.pattern === 2) {
    for (let i = 0; i < 5; i++) {
      const z = (-0.7 + i * 0.35) * rz;
      const k = Math.sqrt(1 - (z / rz) ** 2);
      b.ball(rx * k * 0.98, ry * k * 0.62, 0.05, 0, cy + ry * k * 0.42, cz + z, p.dark);
    }
  }
}

/** Accent spikes down the spine (small cones). */
function spine(b: PartBuilder, p: Pal, ry: number, rz: number, n: number, size: number, cy = 0, cz = 0, z0 = 0.65, z1 = -0.7): void {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const z = (z0 + (z1 - z0) * t) * rz;
    const top = ry * Math.sqrt(Math.max(0.1, 1 - (z / rz) ** 2));
    b.cone(size * 0.55, size * (1.15 - Math.abs(t - 0.4) * 0.5), 0, cy + top + size * 0.25, cz + z, p.accent, { rx: -0.25 });
  }
}

function claws(b: PartBuilder, x: number, y: number, z: number, n: number, gap: number, size: number): void {
  for (let i = 0; i < n; i++) b.cone(size * 0.45, size, x + (i - (n - 1) / 2) * gap, y, z, CREAM, { rx: Math.PI / 2 }, 4);
}

function biLegs(
  p: Pal,
  o: { x: number; y: number; z: number; thigh: number; shin: number; foot: number; footLen?: number },
): Limb[] {
  const footLen = o.footLen ?? 0.5;
  return ([1, -1] as const).map((s, i) => {
    const b = new PartBuilder();
    b.ball(o.thigh, o.thigh * 1.3, o.thigh * 1.1, 0, -o.thigh * 0.8, 0, p.main);
    b.box(o.shin * 1.7, o.shin * 2.2, o.shin * 1.8, 0, -o.thigh * 1.9, 0.02, p.main, undefined, 0.08);
    const fy = -(o.thigh * 1.9 + o.shin * 1.1 + o.foot * 0.4);
    b.box(o.foot * 2.4, o.foot, footLen, 0, fy, footLen * 0.28, p.accent, undefined, 0.07);
    claws(b, 0, fy - o.foot * 0.1, footLen * 0.28 + footLen / 2, 3, o.foot * 0.9, 0.16);
    return { at: [s * o.x, o.y, o.z] as V3, geo: b.build(), phase: i === 0 ? 0 : Math.PI };
  });
}

function pillarLegs(p: Pal, xs: number, zs: number, y: number, r: number, len: number, foot = true): Limb[] {
  const out: Limb[] = [];
  for (const [sx, sz, ph] of [
    [1, 1, 0],
    [-1, 1, Math.PI],
    [1, -1, Math.PI],
    [-1, -1, 0],
  ] as const) {
    const b = new PartBuilder();
    b.cyl(r * 1.05, r * 1.2, len, 0, -len / 2, 0, p.main);
    if (foot) b.box(r * 2.5, r * 0.6, r * 2.7, 0, -len, r * 0.2, p.accent, undefined, 0.06);
    out.push({ at: [sx * xs, y, sz * zs], geo: b.build(), phase: ph });
  }
  return out;
}

function tailTaper(p: Pal, fullLen: number, radius: number, accentTip = true): NonNullable<Spec['tail']> {
  const len = fullLen * 0.78;
  const r = radius * 1.1;
  const a = new PartBuilder();
  a.ball(r, r * 0.95, len * 0.5, 0, 0, -len * 0.38, p.main);
  a.ball(r * 0.85, r * 0.55, len * 0.42, 0, -r * 0.3, -len * 0.4, p.belly);
  const t = new PartBuilder();
  t.ball(r * 0.6, r * 0.58, len * 0.5, 0, 0, -len * 0.32, p.main);
  if (accentTip) t.cone(r * 0.35, len * 0.35, 0, 0, -len * 0.78, p.accent, { rx: -Math.PI / 2 });
  return { at: [0, 0, 0], geo: a.build(), tip: { at: [0, 0, -len * 0.75], geo: t.build() } };
}

function hunter(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.58, 0.62, 0.9);
  spine(t, p, 0.62, 0.9, 5, 0.2);
  const h = new PartBuilder();
  h.ball(0.34, 0.38, 0.42, 0, 0, 0.05, p.main);
  h.box(0.88, 0.76, 0.85, 0, 0.32, 0.38, p.main, undefined, 0.22);
  h.box(0.64, 0.42, 0.6, 0, 0.14, 0.9, p.main, undefined, 0.14);
  h.box(0.6, 0.18, 0.78, 0, -0.1, 0.66, p.belly, undefined, 0.07);
  for (let i = 0; i < 4; i++) h.pair((s) => h.box(0.07, 0.1, 0.07, s * 0.24, -0.02, 0.62 + i * 0.16, CREAM, undefined, 0.02));
  h.pair((s) => {
    h.box(0.07, 0.06, 0.05, s * 0.13, 0.22, 1.2, p.dark, undefined, 0.02);
    h.box(0.24, 0.09, 0.34, s * 0.3, 0.7, 0.5, p.accent, { rz: s * -0.2 }, 0.04);
  });
  h.cone(0.11, 0.3, 0, 0.78, 0.12, p.accent, { rx: -0.3 });
  eyes(h, 0.48, 0.55, 0.43, 0.19);
  const arm = (s: 1 | -1, i: number): Limb => {
    const a = new PartBuilder();
    a.box(0.13, 0.4, 0.13, 0, -0.18, 0.06, p.main, { rx: 0.35 }, 0.05);
    claws(a, 0, -0.4, 0.2, 2, 0.08, 0.12);
    return { at: [s * 0.46, 0.05, 0.5], geo: a.build(), phase: i ? 0 : Math.PI };
  };
  return {
    torso: t.build(),
    head: { at: [0, 0.5, 0.72], geo: h.build() },
    tail: { ...tailTaper(p, 1.9, 0.42), at: [0, 0.1, -0.78] },
    legs: biLegs(p, { x: 0.4, y: -0.2, z: -0.05, thigh: 0.34, shin: 0.17, foot: 0.16, footLen: 0.62 }),
    arms: [arm(1, 0), arm(-1, 1)],
    wings: [],
    stride: 0.6,
  };
}

function raptor(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.32, 0.34, 0.62);
  spine(t, p, 0.34, 0.62, 4, 0.13);
  const h = new PartBuilder();
  h.ball(0.2, 0.22, 0.28, 0, 0, 0.05, p.main);
  h.ball(0.31, 0.3, 0.35, 0, 0.22, 0.19, p.main);
  h.box(0.3, 0.24, 0.46, 0, 0.1, 0.65, p.main, undefined, 0.09);
  h.box(0.28, 0.1, 0.5, 0, -0.04, 0.55, p.belly, undefined, 0.04);
  for (let i = 0; i < 3; i++) h.cone(0.07, 0.34 - i * 0.05, 0, 0.45, 0.06 - i * 0.12, p.accent, { rx: -0.6 });
  h.pair((s) => h.box(0.04, 0.04, 0.03, s * 0.07, 0.17, 0.89, p.dark, undefined, 0.01));
  eyes(h, 0.31, 0.435, 0.192, 0.125);
  const arm = (s: 1 | -1, i: number): Limb => {
    const a = new PartBuilder();
    a.box(0.09, 0.34, 0.09, 0, -0.1, 0.12, p.main, { rx: 1.0 }, 0.04);
    claws(a, 0, -0.18, 0.32, 3, 0.07, 0.14);
    return { at: [s * 0.3, 0.05, 0.42], geo: a.build(), phase: i ? 0 : Math.PI };
  };
  const legs = ([1, -1] as const).map((s, i) => {
    const b = new PartBuilder();
    b.ball(0.18, 0.26, 0.22, 0, -0.18, 0, p.main);
    b.box(0.14, 0.4, 0.16, 0, -0.46, 0.04, p.main, undefined, 0.05);
    b.box(0.22, 0.1, 0.36, 0, -0.68, 0.12, p.accent, undefined, 0.04);
    claws(b, 0, -0.69, 0.32, 2, 0.1, 0.13);
    b.cone(0.05, 0.22, 0, -0.62, 0.0, CREAM, { rx: 0.5 }, 4);
    return { at: [s * 0.24, -0.12, -0.05] as V3, geo: b.build(), phase: i ? Math.PI : 0 };
  });
  const tl = tailTaper(p, 1.6, 0.2, false);
  const fan = new PartBuilder();
  fan.ball(0.1, 0.1, 0.4, 0, 0, -0.35, p.main);
  fan.pair((s) => fan.ball(0.2, 0.03, 0.34, s * 0.14, 0, -0.62, p.accent, { ry: s * 0.4 }));
  return {
    torso: t.build(),
    head: { at: [0, 0.38, 0.6], geo: h.build() },
    tail: { at: [0, 0.1, -0.56], geo: tl.geo, tip: { at: tl.tip!.at, geo: fan.build() } },
    legs,
    arms: [arm(1, 0), arm(-1, 1)],
    wings: [],
    stride: 0.75,
  };
}

function longneck(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.76, 0.64, 1.05);
  const h = new PartBuilder();
  const L = 1.9;
  const th = 0.5;
  h.cyl(0.16, 0.27, L, 0, (L / 2) * Math.cos(th), (L / 2) * Math.sin(th), p.main, { rx: th });
  h.ball(0.3, 0.3, 0.3, 0, 0.02, 0.0, p.main);
  const hx = L * Math.cos(th);
  const hz = L * Math.sin(th);
  h.ball(0.3, 0.26, 0.38, 0, hx, hz + 0.1, p.main);
  h.box(0.26, 0.2, 0.3, 0, hx - 0.07, hz + 0.45, p.belly, undefined, 0.08);
  h.pair((s) => h.box(0.04, 0.04, 0.03, s * 0.07, hx - 0.02, hz + 0.61, p.dark, undefined, 0.01));
  eyes(h, hx + 0.1, hz + 0.2, 0.22, 0.11);
  const tl = new PartBuilder();
  tl.ball(0.42, 0.4, 0.8, 0, 0, -0.5, p.main);
  const tp = new PartBuilder();
  tp.cone(0.26, 1.6, 0, 0, -0.75, p.main, { rx: -Math.PI / 2 }, 7);
  return {
    torso: t.build(),
    head: { at: [0, 0.3, 0.95], geo: h.build() },
    tail: { at: [0, 0.05, -0.95], geo: tl.build(), tip: { at: [0, 0, -1.2], geo: tp.build() } },
    legs: pillarLegs(p, 0.52, 0.66, -0.25, 0.23, 0.85),
    arms: [],
    wings: [],
    stride: 0.4,
  };
}

function horned(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.7, 0.6, 0.95);
  spine(t, p, 0.6, 0.95, 3, 0.1);
  const h = new PartBuilder();
  h.ball(0.4, 0.38, 0.48, 0, 0, 0.35, p.main);
  h.box(0.3, 0.26, 0.38, 0, -0.06, 0.86, p.cream, undefined, 0.1);
  h.cone(0.1, 0.4, 0, 0.2, 0.82, p.cream, { rx: 0.45 });
  h.pair((s) => {
    h.cone(0.08, 0.7, s * 0.28, 0.42, 0.46, p.cream, { rx: 0.85, rz: s * -0.15 });
    h.box(0.04, 0.04, 0.03, s * 0.08, 0.1, 1.05, p.dark, undefined, 0.01);
  });
  const th = -0.5;
  h.ball(0.8, 0.7, 0.07, 0, 0.55, -0.05, p.main, { rx: th });
  h.ball(0.62, 0.52, 0.1, 0, 0.56, -0.04, p.accent, { rx: th });
  for (let i = 0; i < 9; i++) {
    const a = -1.45 + i * 0.36;
    const ly = Math.cos(a) * 0.72;
    h.ball(0.075, 0.075, 0.075, Math.sin(a) * 0.82, 0.55 + ly * Math.cos(th), -0.05 + ly * Math.sin(th), p.cream);
  }
  eyes(h, 0.2, 0.62, 0.36, 0.12);
  const tl = tailTaper(p, 1.3, 0.3);
  return {
    torso: t.build(),
    head: { at: [0, 0.1, 0.95], geo: h.build() },
    tail: { ...tl, at: [0, 0, -0.9] },
    legs: pillarLegs(p, 0.48, 0.58, -0.25, 0.2, 0.7),
    arms: [],
    wings: [],
    stride: 0.5,
  };
}

function armored(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.8, 0.5, 1.0);
  const shell = mixColor(p.main, p.dark, 0.4);
  t.ball(0.84, 0.46, 1.04, 0, 0.14, -0.02, shell);
  for (let i = 0; i < 4; i++) {
    for (let j = -1; j <= 1; j++) {
      const z = 0.62 - i * 0.42;
      const x = j * 0.38;
      const top = 0.14 + 0.46 * Math.sqrt(Math.max(0.1, 1 - (x / 0.84) ** 2 - (z / 1.04) ** 2));
      t.box(0.24, 0.14, 0.24, x, top, z, p.accent, undefined, 0.06);
    }
  }
  t.pair((s) => {
    for (let i = 0; i < 4; i++) t.cone(0.07, 0.3, s * 0.86, 0.1, 0.6 - i * 0.42, p.cream, { rz: s * -1.2 }, 4);
  });
  const h = new PartBuilder();
  h.ball(0.3, 0.26, 0.36, 0, 0, 0.18, p.main);
  h.box(0.26, 0.2, 0.3, 0, -0.07, 0.5, p.cream, undefined, 0.08);
  eyes(h, 0.1, 0.34, 0.24, 0.11);
  const tl = new PartBuilder();
  tl.ball(0.32, 0.28, 0.62, 0, 0, -0.4, p.main);
  const club = new PartBuilder();
  club.cyl(0.14, 0.2, 0.7, 0, 0, -0.3, p.main, { rx: Math.PI / 2 });
  club.ball(0.42, 0.34, 0.44, 0, 0, -0.85, shell);
  for (const [x, y, z, rz] of [
    [0.4, 0, -0.85, -1.57],
    [-0.4, 0, -0.85, 1.57],
    [0, 0.33, -0.85, 0],
  ] as const) club.cone(0.1, 0.26, x, y, z, p.accent, { rz }, 5);
  return {
    torso: t.build(),
    head: { at: [0, -0.02, 0.95], geo: h.build() },
    tail: { at: [0, 0, -0.95], geo: tl.build(), tip: { at: [0, 0, -0.75], geo: club.build() } },
    legs: pillarLegs(p, 0.52, 0.6, -0.2, 0.2, 0.5),
    arms: [],
    wings: [],
    stride: 0.45,
  };
}

function plated(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.6, 0.62, 1.0);
  t.ball(0.6, 0.66, 0.55, 0, 0.12, -0.5, p.main);
  for (let i = 0; i < 7; i++) {
    const z = 0.7 - i * 0.28;
    const k = 1 - Math.abs(i - 3) * 0.13;
    const top = 0.62 * Math.sqrt(Math.max(0.1, 1 - (z / 1.0) ** 2)) + (z < 0 ? 0.12 : 0);
    t.box(0.09, 0.62 * k, 0.62 * k, 0, top + 0.18 * k, z, i % 2 ? mixColor(p.accent, p.cream, 0.25) : p.accent, { rx: Math.PI / 4 }, 0.04);
  }
  const h = new PartBuilder();
  h.ball(0.24, 0.22, 0.34, 0, 0, 0.2, p.main);
  h.box(0.17, 0.17, 0.3, 0, -0.05, 0.5, p.cream, undefined, 0.06);
  eyes(h, 0.08, 0.34, 0.2, 0.1);
  const tl = new PartBuilder();
  tl.ball(0.3, 0.3, 0.7, 0, 0, -0.45, p.main);
  const tp = new PartBuilder();
  tp.ball(0.2, 0.2, 0.55, 0, 0, -0.3, p.main);
  tp.pair((s) => {
    tp.cone(0.07, 0.55, s * 0.14, 0.1, -0.35, p.cream, { rx: -1.2, rz: s * 0.3 }, 4);
    tp.cone(0.06, 0.45, s * 0.14, 0.1, -0.6, p.cream, { rx: -1.2, rz: s * 0.3 }, 4);
  });
  return {
    torso: t.build(),
    head: { at: [0, -0.15, 0.95], geo: h.build() },
    tail: { at: [0, 0.1, -1.0], geo: tl.build(), tip: { at: [0, 0, -0.95], geo: tp.build() } },
    legs: pillarLegs(p, 0.46, 0.62, -0.25, 0.19, 0.78),
    arms: [],
    wings: [],
    stride: 0.45,
  };
}

function duckbill(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.5, 0.56, 0.9);
  const h = new PartBuilder();
  h.ball(0.28, 0.32, 0.38, 0, 0, 0.05, p.main);
  h.ball(0.31, 0.3, 0.4, 0, 0.26, 0.3, p.main);
  h.box(0.5, 0.12, 0.5, 0, 0.16, 0.78, p.accent, undefined, 0.05);
  h.box(0.42, 0.08, 0.46, 0, 0.04, 0.76, p.belly, undefined, 0.03);
  h.cyl(0.07, 0.09, 0.6, 0, 0.62, 0.0, p.accent, { rx: -0.8 });
  h.ball(0.12, 0.12, 0.12, 0, 0.84, -0.24, p.accent);
  h.pair((s) => h.box(0.05, 0.04, 0.03, s * 0.12, 0.2, 1.03, p.dark, undefined, 0.01));
  eyes(h, 0.36, 0.36, 0.27, 0.12);
  const arm = (s: 1 | -1, i: number): Limb => {
    const a = new PartBuilder();
    a.box(0.14, 0.5, 0.14, 0, -0.22, 0.08, p.main, { rx: 0.3 }, 0.05);
    a.ball(0.1, 0.1, 0.12, 0, -0.5, 0.14, p.accent);
    return { at: [s * 0.5, 0.0, 0.45], geo: a.build(), phase: i ? 0 : Math.PI };
  };
  return {
    torso: t.build(),
    head: { at: [0, 0.5, 0.78], geo: h.build() },
    tail: { ...tailTaper(p, 1.6, 0.32), at: [0, 0.1, -0.8] },
    legs: biLegs(p, { x: 0.36, y: -0.18, z: -0.05, thigh: 0.27, shin: 0.12, foot: 0.13, footLen: 0.5 }),
    arms: [arm(1, 0), arm(-1, 1)],
    wings: [],
    stride: 0.55,
  };
}

function domehead(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.52, 0.56, 0.8);
  spine(t, p, 0.56, 0.8, 4, 0.12);
  const h = new PartBuilder();
  h.ball(0.28, 0.3, 0.32, 0, 0, 0.05, p.main);
  h.ball(0.4, 0.38, 0.46, 0, 0.28, 0.3, p.main);
  h.ball(0.34, 0.3, 0.36, 0, 0.62, 0.28, p.cream);
  h.box(0.34, 0.26, 0.32, 0, 0.14, 0.72, p.main, undefined, 0.1);
  for (let i = 0; i < 6; i++) {
    const a = -1.1 + i * 0.44;
    h.cone(0.07, 0.2, Math.sin(a) * 0.45, 0.4, 0.05 - Math.abs(Math.sin(a)) * 0.1, p.accent, { rz: -a * 0.9 }, 4);
  }
  h.pair((s) => h.box(0.05, 0.04, 0.03, s * 0.1, 0.2, 0.89, p.dark, undefined, 0.01));
  eyes(h, 0.34, 0.5, 0.33, 0.13);
  const arm = (s: 1 | -1, i: number): Limb => {
    const a = new PartBuilder();
    a.box(0.12, 0.4, 0.12, 0, -0.18, 0.08, p.main, { rx: 0.4 }, 0.05);
    claws(a, 0, -0.4, 0.18, 3, 0.07, 0.1);
    return { at: [s * 0.48, 0.0, 0.45], geo: a.build(), phase: i ? 0 : Math.PI };
  };
  return {
    torso: t.build(),
    head: { at: [0, 0.45, 0.66], geo: h.build() },
    tail: { ...tailTaper(p, 1.5, 0.3), at: [0, 0.1, -0.7] },
    legs: biLegs(p, { x: 0.36, y: -0.18, z: -0.05, thigh: 0.26, shin: 0.12, foot: 0.13, footLen: 0.5 }),
    arms: [arm(1, 0), arm(-1, 1)],
    wings: [],
    stride: 0.55,
  };
}

function sailback(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.55, 0.6, 1.0);
  t.ball(0.045, 0.95, 0.95, 0, 0.9, -0.05, p.accent);
  for (let i = 0; i < 8; i++) {
    const z = 0.7 - i * 0.2;
    const k = Math.sqrt(Math.max(0.05, 1 - ((z + 0.05) / 0.95) ** 2));
    t.box(0.08, 0.95 * k + 0.1, 0.07, 0, 0.55 + (0.95 * k) / 2 + 0.2, z, mixColor(p.accent, p.dark, 0.35), undefined, 0.03);
  }
  const h = new PartBuilder();
  h.ball(0.3, 0.32, 0.38, 0, 0, 0.05, p.main);
  h.ball(0.35, 0.33, 0.4, 0, 0.22, 0.25, p.main);
  h.box(0.3, 0.26, 0.9, 0, 0.1, 0.72, p.main, undefined, 0.1);
  h.box(0.28, 0.1, 0.85, 0, -0.07, 0.66, p.belly, undefined, 0.04);
  for (let i = 0; i < 4; i++) h.pair((s) => h.box(0.05, 0.08, 0.05, s * 0.13, -0.04, 0.6 + i * 0.16, CREAM, undefined, 0.02));
  h.pair((s) => h.box(0.05, 0.04, 0.03, s * 0.08, 0.2, 1.17, p.dark, undefined, 0.01));
  eyes(h, 0.38, 0.35, 0.34, 0.13);
  const arm = (s: 1 | -1, i: number): Limb => {
    const a = new PartBuilder();
    a.box(0.14, 0.5, 0.14, 0, -0.22, 0.1, p.main, { rx: 0.5 }, 0.05);
    claws(a, 0, -0.5, 0.26, 3, 0.08, 0.13);
    return { at: [s * 0.5, 0.0, 0.55], geo: a.build(), phase: i ? 0 : Math.PI };
  };
  const tl = tailTaper(p, 1.8, 0.36);
  return {
    torso: t.build(),
    head: { at: [0, 0.45, 0.8], geo: h.build() },
    tail: { ...tl, at: [0, 0.1, -0.85] },
    legs: biLegs(p, { x: 0.38, y: -0.2, z: -0.05, thigh: 0.28, shin: 0.13, foot: 0.13, footLen: 0.55 }),
    arms: [arm(1, 0), arm(-1, 1)],
    wings: [],
    stride: 0.55,
  };
}

function flyer(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.34, 0.3, 0.55);
  const h = new PartBuilder();
  h.ball(0.1, 0.12, 0.14, 0, 0, 0.0, p.main);
  h.ball(0.22, 0.21, 0.28, 0, 0.1, 0.12, p.main);
  h.cone(0.1, 0.85, 0, 0.04, 0.66, p.cream, { rx: Math.PI / 2 }, 6);
  h.cone(0.06, 0.7, 0, 0.3, -0.18, p.accent, { rx: -1.0 }, 5);
  eyes(h, 0.16, 0.18, 0.18, 0.1);
  const wing = (s: 1 | -1): Limb => {
    const w = new PartBuilder();
    w.ball(0.78, 0.035, 0.42, s * 0.8, 0, -0.08, p.accent, { ry: s * -0.15 });
    w.box(1.45, 0.07, 0.11, s * 0.72, 0.03, 0.2, p.main, { ry: s * -0.12 }, 0.03);
    w.ball(0.16, 0.05, 0.2, s * 1.5, 0, 0.1, p.main);
    return { at: [s * 0.28, 0.14, 0.05], geo: w.build(), phase: 0, side: s };
  };
  const tl = new PartBuilder();
  tl.box(0.1, 0.08, 0.5, 0, 0, -0.25, p.main, undefined, 0.03);
  tl.ball(0.1, 0.03, 0.18, 0, 0, -0.6, p.accent);
  const legs = ([1, -1] as const).map((s, i) => {
    const b = new PartBuilder();
    b.cyl(0.04, 0.05, 0.36, 0, -0.18, 0, p.main);
    claws(b, 0, -0.37, 0.05, 3, 0.06, 0.1);
    return { at: [s * 0.14, -0.2, -0.1] as V3, geo: b.build(), phase: i ? Math.PI : 0 };
  });
  return {
    torso: t.build(),
    head: { at: [0, 0.18, 0.5], geo: h.build() },
    tail: { at: [0, 0, -0.5], geo: tl.build() },
    legs,
    arms: [],
    wings: [wing(1), wing(-1)],
    stride: 0.2,
    flyer: true,
    hover: 1.5,
  };
}

function swimmer(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.62, 0.46, 1.0);
  spine(t, p, 0.46, 1.0, 3, 0.1);
  const h = new PartBuilder();
  const L = 1.1;
  const th = 0.75;
  h.cyl(0.14, 0.24, L, 0, (L / 2) * Math.cos(th), (L / 2) * Math.sin(th), p.main, { rx: th });
  const hx = L * Math.cos(th);
  const hz = L * Math.sin(th);
  h.ball(0.28, 0.24, 0.38, 0, hx + 0.02, hz + 0.12, p.main);
  h.box(0.24, 0.16, 0.42, 0, hx - 0.06, hz + 0.5, p.belly, undefined, 0.07);
  h.pair((s) => h.box(0.04, 0.04, 0.03, s * 0.07, hx - 0.01, hz + 0.72, p.dark, undefined, 0.01));
  for (let i = 0; i < 3; i++) h.pair((s) => h.box(0.04, 0.07, 0.04, s * 0.1, hx - 0.13, hz + 0.42 + i * 0.1, CREAM, undefined, 0.01));
  eyes(h, hx + 0.1, hz + 0.24, 0.22, 0.11);
  const tl = new PartBuilder();
  tl.ball(0.3, 0.28, 0.7, 0, 0, -0.45, p.main);
  const tp = new PartBuilder();
  tp.ball(0.2, 0.18, 0.5, 0, 0, -0.3, p.main);
  tp.ball(0.045, 0.42, 0.34, 0, 0.1, -0.62, p.accent);
  const flip = (s: 1 | -1, z: number, ph: number): Limb => {
    const f = new PartBuilder();
    f.ball(0.5, 0.07, 0.24, s * 0.4, -0.05, 0, p.accent, { rz: s * -0.3 });
    return { at: [s * 0.5, -0.2, z], geo: f.build(), phase: ph };
  };
  return {
    torso: t.build(),
    head: { at: [0, 0.3, 0.85], geo: h.build() },
    tail: { at: [0, 0, -0.95], geo: tl.build(), tip: { at: [0, 0, -0.85], geo: tp.build() } },
    legs: [flip(1, 0.55, 0), flip(-1, 0.55, Math.PI), flip(1, -0.45, Math.PI), flip(-1, -0.45, 0)],
    arms: [],
    wings: [],
    stride: 0.5,
    swimmer: true,
  };
}

function croc(p: Pal): Spec {
  const t = new PartBuilder();
  torso(t, p, 0.52, 0.36, 1.05);
  for (let i = 0; i < 6; i++) t.box(0.34, 0.1, 0.22, 0, 0.35, 0.7 - i * 0.3, p.dark, undefined, 0.04);
  const h = new PartBuilder();
  h.ball(0.3, 0.26, 0.38, 0, 0.02, 0.05, p.main);
  h.box(0.4, 0.2, 1.0, 0, 0.0, 0.7, p.main, undefined, 0.09);
  h.box(0.36, 0.1, 0.95, 0, -0.15, 0.68, p.belly, undefined, 0.04);
  for (let i = 0; i < 4; i++) h.pair((s) => h.box(0.05, 0.08, 0.05, s * 0.18, -0.08, 0.4 + i * 0.2, CREAM, undefined, 0.02));
  h.pair((s) => {
    h.ball(0.11, 0.1, 0.12, s * 0.2, 0.26, 0.15, p.main);
    h.ball(0.08, 0.08, 0.06, s * 0.2, 0.29, 0.25, 0xffffff);
    h.ball(0.045, 0.05, 0.03, s * 0.2, 0.3, 0.3, EYE_DARK);
    h.box(0.05, 0.04, 0.03, s * 0.1, 0.1, 1.21, p.dark, undefined, 0.01);
  });
  const tl = tailTaper(p, 2.0, 0.34);
  const legs: Limb[] = [];
  for (const [sx, sz, ph] of [
    [1, 1, 0],
    [-1, 1, Math.PI],
    [1, -1, Math.PI],
    [-1, -1, 0],
  ] as const) {
    const b = new PartBuilder();
    b.cyl(0.11, 0.13, 0.36, sx * 0.1, -0.15, 0, p.main, { rz: sx * 0.5 });
    b.box(0.28, 0.08, 0.34, sx * 0.2, -0.33, 0.06, p.accent, undefined, 0.04);
    legs.push({ at: [sx * 0.5, -0.1, sz * 0.62], geo: b.build(), phase: ph });
  }
  return {
    torso: t.build(),
    head: { at: [0, 0.0, 0.95], geo: h.build() },
    tail: { ...tl, at: [0, 0, -1.0] },
    legs,
    arms: [],
    wings: [],
    stride: 0.5,
  };
}

const BUILDERS: Record<BodyType, (p: Pal) => Spec> = {
  hunter,
  raptor,
  longneck,
  horned,
  armored,
  plated,
  duckbill,
  domehead,
  sailback,
  flyer,
  swimmer,
  croc,
};

export function buildSpec(def: DinoDef): Spec {
  return BUILDERS[def.body](paletteFor(def));
}
