import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Builds one merged, vertex-coloured geometry out of beveled boxes, balls and cones. A dino part
 * (torso, head, a leg...) is one of these, so a whole dino is only a handful of draw calls and
 * every dino of a species shares the same geometry.
 */
export interface Rot {
  rx?: number;
  ry?: number;
  rz?: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

export class PartBuilder {
  private readonly geos: THREE.BufferGeometry[] = [];
  private eyelids?: { from: number; to: number; y: number };

  /** Mark the eye vertices while the components are still separate. A single
   * morph target on the merged head lets each instance blink independently. */
  eyes(y: number, build: () => void): void {
    const from = this.geos.length;
    build();
    this.eyelids = { from, to: this.geos.length, y };
  }

  private add(src: THREE.BufferGeometry, x: number, y: number, z: number, color: number, rot?: Rot, sx = 1, sy = 1, sz = 1): this {
    let g = src;
    if (g.index) {
      g = g.toNonIndexed();
      src.dispose();
    }
    _e.set(rot?.rx ?? 0, rot?.ry ?? 0, rot?.rz ?? 0, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    _c.setHex(color);
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    this.geos.push(g);
    return this;
  }

  /** Beveled box centred at (x, y, z). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rot?: Rot, bevel = 0.07): this {
    const r = Math.min(bevel, w / 2.2, h / 2.2, d / 2.2);
    return this.add(new RoundedBoxGeometry(w, h, d, 1, r), x, y, z, color, rot);
  }

  /** Ellipsoid with radii (rx, ry, rz). */
  ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, color: number, rot?: Rot): this {
    return this.add(new THREE.SphereGeometry(1, 8, 6), x, y, z, color, rot, rx, ry, rz);
  }

  /** Cone pointing +y (rotate to aim). */
  cone(r: number, h: number, x: number, y: number, z: number, color: number, rot?: Rot, seg = 5): this {
    return this.add(new THREE.ConeGeometry(r, h, seg), x, y, z, color, rot);
  }

  /** Round capsule-ish limb along y. */
  cyl(rTop: number, rBottom: number, h: number, x: number, y: number, z: number, color: number, rot?: Rot, seg = 8): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), x, y, z, color, rot);
  }

  /** Mirror helper: calls fn for x and -x. */
  pair(fn: (side: 1 | -1) => void): this {
    fn(1);
    fn(-1);
    return this;
  }

  build(): THREE.BufferGeometry {
    const out = mergeGeometries(this.geos, false);
    if (out && this.eyelids) {
      const { from, to, y } = this.eyelids;
      const closed = out.getAttribute('position').clone();
      let offset = 0;
      for (let i = 0; i < to; i++) {
        const end = offset + this.geos[i]!.getAttribute('position').count;
        if (i >= from) {
          for (let j = offset; j < end; j++) closed.setY(j, y + (closed.getY(j) - y) * 0.06);
        }
        offset = end;
      }
      out.morphAttributes.position = [closed];
      this.eyelids = undefined;
    }
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    if (!out) throw new Error('empty dino part');
    return out;
  }
}

/** Blend two hex colours. */
export function mixColor(a: number, b: number, t: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}

/** Stable 32-bit hash of a string (FNV-1a). */
export function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Tiny deterministic PRNG from a seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
