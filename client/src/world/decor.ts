import * as THREE from 'three';
import { lod } from '../logic/lod';

/** Small deterministic PRNG so every client sees the same islands. */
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

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _end = new THREE.Color();

/** Collects things to dispose when a world piece is removed. */
export class Tracker {
  readonly items: { dispose(): void }[] = [];
  track<T extends { dispose(): void }>(d: T): T {
    this.items.push(d);
    return d;
  }
  dispose(): void {
    for (const d of this.items) d.dispose();
    this.items.length = 0;
  }
}

/** An InstancedMesh you fill with `add(...)`. One draw call for any number of repeated props. */
export class Inst {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    readonly cap: number,
    parent: THREE.Object3D,
    tracker: Tracker,
    shadow = false,
  ) {
    tracker.track(geo);
    this.mesh = new THREE.InstancedMesh(geo, material, cap);
    // These batches are static once filled. Three can cull both camera and shadow passes.
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    parent.add(this.mesh);
    tracker.track({ dispose: () => this.mesh.dispose() });
  }
  get count(): number {
    return this.n;
  }
  get full(): boolean {
    return this.n >= this.cap;
  }
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, color?: number, rx = 0, rz = 0): void {
    if (this.n >= this.cap) return;
    _q.setFromEuler(_e.set(rx, ry, rz));
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.n, _m);
    if (color !== undefined) this.mesh.setColorAt(this.n, _c.setHex(color));
    this.n++;
  }
  /** Colour between two hex colours (t 0..1). */
  addMix(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, c1: number, c2: number, t: number, rx = 0, rz = 0): void {
    if (this.n >= this.cap) return;
    _q.setFromEuler(_e.set(rx, ry, rz));
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.n, _m);
    this.mesh.setColorAt(this.n, _c.setHex(c1).lerp(_end.setHex(c2), t));
    this.n++;
  }
  done(): void {
    this.mesh.count = this.n;
    this.mesh.computeBoundingSphere();
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Bend just the tips of the shared low-poly leaf, leaving every root in place.
 * The instances' different orientations and scales vary the direction of the sway. */
export function leafBreeze(batch: Inst, amount: number): (time: number) => void {
  const position = batch.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const rest = position.clone();
  position.setUsage(THREE.DynamicDrawUsage);
  const affected: number[] = [];
  for (let i = 0; i < position.count; i++) if (position.getY(i) > 0) affected.push(i);
  if (batch.mesh.boundingSphere) batch.mesh.boundingSphere.radius += amount * 2;
  let last = -Infinity;
  return time => {
    if (time >= last && time - last < 1 / (12 + 18 * lod.density)) return;
    last = time;
    const bend = amount * (0.7 * Math.sin(time * 1.8) + 0.3 * Math.sin(time * 3.2));
    for (const i of affected) position.setX(i, rest.getX(i) + bend * rest.getY(i));
    position.needsUpdate = true;
  };
}

export interface Circle2 {
  x: number;
  z: number;
  r: number;
}

/** Soft round glow sprite texture (for fireflies and pollen). */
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

export interface Motes {
  points: THREE.Points;
  update(time: number): void;
}

/**
 * A cloud of drifting glow points (fireflies, pollen) inside a disc of `radius` around the origin.
 * Positions are animated on the CPU for a few hundred points only.
 */
export function createMotes(tracker: Tracker, parent: THREE.Object3D, opts: { count: number; radius: number; color: number; size: number; minY: number; maxY: number; seed: number; blink?: boolean }): Motes {
  const r = rng(opts.seed);
  const base = new Float32Array(opts.count * 3);
  const pos = new Float32Array(opts.count * 3);
  const ph = new Float32Array(opts.count);
  for (let i = 0; i < opts.count; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * opts.radius;
    base[i * 3] = Math.cos(a) * d;
    base[i * 3 + 1] = opts.minY + r() * (opts.maxY - opts.minY);
    base[i * 3 + 2] = Math.sin(a) * d;
    ph[i] = r() * 100;
  }
  const geo = tracker.track(new THREE.BufferGeometry());
  const attr = new THREE.BufferAttribute(pos, 3);
  geo.setAttribute('position', attr);
  const tex = tracker.track(glowTexture());
  const mat = tracker.track(new THREE.PointsMaterial({ map: tex, color: opts.color, size: opts.size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  parent.add(points);
  return {
    points,
    update(time) {
      const count = Math.round(opts.count * lod.density);
      geo.setDrawRange(0, count);
      for (let i = 0; i < count; i++) {
        const t = time * 0.35 + ph[i]!;
        pos[i * 3] = base[i * 3]! + Math.sin(t * 1.3) * 1.6;
        pos[i * 3 + 1] = base[i * 3 + 1]! + Math.sin(t * 0.9 + 1.7) * 0.7;
        pos[i * 3 + 2] = base[i * 3 + 2]! + Math.cos(t * 1.1) * 1.6;
      }
      attr.needsUpdate = true;
      mat.opacity = opts.blink ? 0.55 + Math.sin(time * 2.1) * 0.3 : 0.85;
    },
  };
}
