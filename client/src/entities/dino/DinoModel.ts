import * as THREE from 'three';
import { DINO_BIG_LEVEL, DINO_SHINY_LEVEL, type DinoDef } from '@qztycoon/shared';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSpec, type Limb, type Spec } from './dinoBodies';
import { isFar } from '../../logic/lod';

/** World blocks per model unit at species scale 1 (a dwarf is about 2 blocks tall). */
export const DINO_WORLD_SCALE = 0.29;
export const BIG_SCALE = 1.2;

/** Shared across every dino: vertex colours carry the species look. */
const dinoMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.62, metalness: 0.02 });
/** Level-10 shimmer: same look plus a warm emissive pulse (animated by tickShiny). */
const shinyMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.4,
  metalness: 0.15,
  emissive: 0xffd36a,
  emissiveIntensity: 0.2,
});
const blobGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x1b1210, transparent: true, opacity: 0.28, depthWrite: false });
const sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });

export function tickShiny(time: number): void {
  shinyMat.emissiveIntensity = 0.16 + (Math.sin(time * 3) * 0.5 + 0.5) * 0.22;
}

interface CachedSpec {
  spec: Spec;
  refs: number;
  /** Rest-pose offset so the lowest point touches y = 0, and the model's size. */
  groundY: number;
  length: number;
  height: number;
  /** The whole dino in its rest pose as one geometry (built the first time a rig of this species is drawn far away). */
  frozen: THREE.BufferGeometry | null;
}
const cache = new Map<string, CachedSpec>();

function allGeos(spec: Spec): THREE.BufferGeometry[] {
  const out = [spec.torso];
  if (spec.head) out.push(spec.head.geo);
  if (spec.tail) {
    out.push(spec.tail.geo);
    if (spec.tail.tip) out.push(spec.tail.tip.geo);
  }
  for (const l of [...spec.legs, ...spec.arms, ...spec.wings]) out.push(l.geo);
  return out;
}

function acquire(def: DinoDef): CachedSpec {
  let c = cache.get(def.id);
  if (!c) {
    const spec = buildSpec(def);
    // Measure the rest pose: put it on the ground and note its size.
    const probe = new THREE.Group();
    addParts(probe, spec, dinoMat, []);
    probe.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(probe);
    c = { spec, refs: 0, groundY: -box.min.y, length: box.max.z - box.min.z, height: box.max.y - box.min.y, frozen: null };
    cache.set(def.id, c);
  }
  c.refs++;
  return c;
}

function release(id: string): void {
  const c = cache.get(id);
  if (!c) return;
  if (--c.refs > 0) return;
  for (const g of allGeos(c.spec)) g.dispose();
  c.frozen?.dispose();
  cache.delete(id);
}

interface PartRefs {
  body: THREE.Group;
  head: THREE.Group | null;
  tail: THREE.Group | null;
  tailTip: THREE.Group | null;
  legs: THREE.Group[];
  arms: THREE.Group[];
  wings: THREE.Group[];
}

function pivotWith(geo: THREE.BufferGeometry, mat: THREE.Material, at: readonly [number, number, number]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(at[0], at[1], at[2]);
  g.add(new THREE.Mesh(geo, mat));
  return g;
}

function addParts(parent: THREE.Group, spec: Spec, mat: THREE.Material, wings: number[]): PartRefs {
  const body = new THREE.Group();
  parent.add(body);
  body.add(new THREE.Mesh(spec.torso, mat));
  const refs: PartRefs = { body, head: null, tail: null, tailTip: null, legs: [], arms: [], wings: [] };
  if (spec.head) {
    body.add((refs.head = pivotWith(spec.head.geo, mat, spec.head.at)));
    refs.head.scale.setScalar(spec.headScale ?? 1.22);
  }
  if (spec.tail) {
    body.add((refs.tail = pivotWith(spec.tail.geo, mat, spec.tail.at)));
    if (spec.tail.tip) refs.tail.add((refs.tailTip = pivotWith(spec.tail.tip.geo, mat, spec.tail.tip.at)));
  }
  const limbs = (src: Limb[], dst: THREE.Group[]) => {
    for (const l of src) {
      const g = pivotWith(l.geo, mat, l.at);
      body.add(g);
      dst.push(g);
    }
  };
  limbs(spec.legs, refs.legs);
  limbs(spec.arms, refs.arms);
  limbs(spec.wings, refs.wings);
  void wings;
  return refs;
}

export interface Pose {
  /** Walk amount 0..1 (0 = standing). */
  walk: number;
  /** Walk-cycle phase in radians, advanced by the caller from distance walked. */
  phase: number;
  /** Seconds, for idle motion. */
  time: number;
  /** Where to look, as a yaw relative to the body (radians); NaN = wander the gaze. */
  look: number;
  /** Hop height in blocks (0 = on the ground). */
  hop: number;
}

/**
 * One dino in the world. Static parts share merged geometry with every dino of the species; the
 * rig is a handful of pivot groups animated with plain transforms (no skinning).
 */
export class DinoRig {
  /** Position and yaw this. */
  readonly root = new THREE.Group();
  readonly def: DinoDef;
  /** Radius for hover picking and spacing, in blocks. */
  readonly radius: number;
  /** Height of the head top, for name tags. */
  readonly tagHeight: number;
  readonly length: number;
  private readonly inner = new THREE.Group();
  private readonly refs: PartRefs;
  private readonly cached: CachedSpec;
  private readonly spec: Spec;
  private readonly seed: number;
  private readonly blink?: number[];
  private readonly sparks: THREE.Mesh[] = [];
  private readonly blob: THREE.Mesh;
  private readonly baseScale: number;
  private level = 1;
  private popT = 1;
  private disposed = false;
  private frozenMesh: THREE.Mesh | null = null;
  private frozen = false;

  constructor(def: DinoDef, level = 1) {
    this.def = def;
    this.cached = acquire(def);
    this.spec = this.cached.spec;
    this.seed = (def.id.charCodeAt(0) * 7 + def.id.length * 13) % 100;
    const shiny = level >= DINO_SHINY_LEVEL;
    this.refs = addParts(this.inner, this.spec, shiny ? shinyMat : dinoMat, []);
    this.blink = (this.refs.head?.children[0] as THREE.Mesh | undefined)?.morphTargetInfluences;
    this.refs.body.position.y = this.cached.groundY + (this.spec.hover ?? 0);
    this.root.add(this.inner);
    this.baseScale = DINO_WORLD_SCALE * def.scale;
    this.length = this.cached.length * this.baseScale * (level >= DINO_BIG_LEVEL ? BIG_SCALE : 1);
    this.radius = Math.max(0.5, Math.min(this.cached.length, this.cached.height * 1.2) * 0.45 * this.baseScale);
    this.tagHeight = (this.cached.height + (this.spec.hover ?? 0)) * this.baseScale * 1.08 + 0.4;
    this.blob = new THREE.Mesh(blobGeo, blobMat);
    this.blob.position.y = 0.03;
    this.blob.scale.set(this.cached.length * 0.2 * this.baseScale, 1, this.cached.length * 0.3 * this.baseScale);
    this.root.add(this.blob);
    this.setLevel(level);
    this.pose({ walk: 0, phase: 0, time: 0, look: 0, hop: 0 });
  }

  /** World scale of the rig (species scale and level size). */
  get worldScale(): number {
    return this.popBase;
  }

  /** The body's box in model units (for placing a saddle) and how far the body is lifted off the ground. */
  get torsoBox(): { minY: number; maxY: number; minZ: number; maxZ: number } {
    const g = this.spec.torso;
    g.computeBoundingBox();
    const b = g.boundingBox!;
    return { minY: b.min.y, maxY: b.max.y, minZ: b.min.z, maxZ: b.max.z };
  }
  get bodyLift(): number {
    return this.cached.groundY + (this.spec.hover ?? 0);
  }

  /** Far away: draw the rest pose as one mesh (one draw call instead of ~9) and skip the animation. */
  get isFrozen(): boolean {
    return this.frozen;
  }

  /** Call with the squared camera distance; freezes beyond `dist` (with hysteresis) and thaws when closer. Returns whether the rig is frozen. */
  lod(d2: number, dist: number): boolean {
    const want = isFar(this.frozen, d2, dist);
    if (want !== this.frozen) this.setFrozen(want);
    return this.frozen;
  }

  setFrozen(on: boolean): void {
    if (on === this.frozen) return;
    if (on) {
      if (this.popT < 1) return; // popping in: scale is animating
      if (!this.frozenMesh) {
        const geo = this.frozenGeometry();
        if (!geo) return;
        this.frozenMesh = new THREE.Mesh(geo, this.level >= DINO_SHINY_LEVEL ? shinyMat : dinoMat);
        this.frozenMesh.castShadow = this.refs.body.children[0] ? (this.refs.body.children[0] as THREE.Mesh).castShadow : false;
        this.inner.add(this.frozenMesh);
      }
    }
    this.frozen = on;
    if (!on && this.frozenMesh) {
      this.frozenMesh.position.y = 0;
      this.frozenMesh.rotation.z = 0;
    }
    this.refs.body.visible = !on;
    if (this.frozenMesh) this.frozenMesh.visible = on;
    this.blob.visible = !on;
    for (const sp of this.sparks) sp.visible = !on;
  }

  /** The rest pose merged into one geometry in `inner` space, shared by every rig of the species. */
  private frozenGeometry(): THREE.BufferGeometry | null {
    if (this.cached.frozen) return this.cached.frozen;
    this.pose({ walk: 0, phase: 0, time: 0, look: 0, hop: 0 });
    this.inner.updateMatrix();
    this.inner.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(this.inner.matrixWorld).invert();
    const geos: THREE.BufferGeometry[] = [];
    this.refs.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone();
      // A frozen pose is always bright-eyed and has no animated vertices.
      g.morphAttributes = {};
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      geos.push(g);
    });
    const merged = geos.length ? mergeGeometries(geos, false) : null;
    for (const g of geos) g.dispose();
    this.cached.frozen = merged;
    return merged;
  }

  setBlobVisible(v: boolean): void {
    this.blob.visible = v;
  }

  get currentLevel(): number {
    return this.level;
  }

  /** Update size (level 5+ is bigger) and shimmer (level 10). Materials swap in place. */
  setLevel(level: number): void {
    const wasShiny = this.level >= DINO_SHINY_LEVEL;
    this.level = level;
    const shiny = level >= DINO_SHINY_LEVEL;
    if (shiny !== wasShiny || this.sparks.length === 0 && shiny) {
      if (this.frozenMesh) this.frozenMesh.material = shiny ? shinyMat : dinoMat;
      this.inner.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m !== this.blob) m.material = shiny ? shinyMat : dinoMat;
      });
    }
    if (shiny && this.sparks.length === 0) {
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(sparkGeo, sparkMat);
        s.visible = !this.frozen;
        this.sparks.push(s);
        this.root.add(s);
      }
    } else if (!shiny) {
      for (const s of this.sparks) s.removeFromParent();
      this.sparks.length = 0;
    }
    const k = this.baseScale * (level >= DINO_BIG_LEVEL ? BIG_SCALE : 1);
    this.inner.scale.setScalar(k);
    this.popBase = k;
  }
  private popBase = 1;

  /** Start the pop-in (scale from 0 with overshoot). */
  startPop(): void {
    this.setFrozen(false);
    this.popT = 0;
    this.inner.scale.setScalar(0.001);
  }

  pose(p: Pose, dt = 0): void {
    if (this.frozen) {
      // Only the body lift of a hop is kept; the rest of the animation is skipped while frozen.
      // A cheap stand-in for the walk: bob and sway the whole mesh.
      if (this.frozenMesh) {
        const f = this.frozenMesh;
        const lift = p.hop / (this.baseScale * (this.level >= DINO_BIG_LEVEL ? BIG_SCALE : 1));
        f.position.y = lift + Math.abs(Math.sin(p.phase)) * 0.07 * p.walk;
        f.rotation.z = Math.sin(p.phase) * 0.035 * p.walk;
      }
      return;
    }
    const r = this.refs;
    const sp = this.spec;
    const w = p.walk;
    const idle = 1 - w;
    const t = p.time + this.seed;
    if (this.popT < 1) {
      this.popT = Math.min(1, this.popT + dt / 0.45);
      const k = this.popT - 1;
      this.inner.scale.setScalar(Math.max(0.001, this.popBase * (1 + 2.6 * k * k * k + 1.6 * k * k)));
    }
    const baseY = this.cached.groundY + (sp.hover ?? 0);
    const bounce = Math.sin(p.phase);
    const tuck = Math.min(1, p.hop * 2.4);
    const breath = Math.sin(t * 2.3) * idle;
    const stretch = 0.016 * breath + tuck * 0.045;
    r.body.scale.set(1 - stretch * 0.4, 1 + stretch, 1 - stretch * 0.4);
    let y = baseY + this.cached.groundY * stretch;
    if (sp.flyer) {
      y += Math.sin(t * 2.2) * 0.12 + 0.1 + w * 0.1;
    } else {
      y += Math.abs(bounce) * 0.115 * w + breath * 0.014;
    }
    r.body.position.y = y + p.hop / (this.baseScale * (this.level >= DINO_BIG_LEVEL ? BIG_SCALE : 1));
    r.body.rotation.z = sp.swimmer ? Math.sin(p.phase) * 0.14 * w + Math.sin(t * 1.2) * 0.03 : Math.sin(p.phase) * 0.035 * w;
    r.body.rotation.x = sp.flyer ? 0.12 * w : Math.sin(p.phase * 2) * 0.028 * w - tuck * 0.075;
    r.body.rotation.y = (sp.swimmer ? 0.125 : 0.035) * bounce * w;
    // Legs and arms swing.
    for (let i = 0; i < r.legs.length; i++) {
      const l = sp.legs[i]!;
      const step = p.phase + l.phase;
      const leg = r.legs[i]!;
      leg.rotation.x = Math.sin(step) * sp.stride * w + (sp.flyer ? 0.5 : 0) + tuck * 0.35;
      leg.position.y = l.at[1] + 0.11 * Math.max(0, Math.cos(step)) * w;
    }
    for (let i = 0; i < r.arms.length; i++) {
      const l = sp.arms[i]!;
      r.arms[i]!.rotation.x = Math.sin(p.phase + l.phase) * sp.stride * 0.6 * w + Math.sin(t * 2.4 + i) * 0.08 * idle - tuck * 0.6;
    }
    // Wings flap (fast while hovering, slower on a glide).
    for (let i = 0; i < r.wings.length; i++) {
      const s = sp.wings[i]!.side ?? 1;
      r.wings[i]!.rotation.z = s * (Math.sin(t * 9 + p.phase * 0.48) * 0.55 + 0.1);
    }
    if (r.tail) {
      const sway = Math.sin(t * 1.6) * 0.14 * idle + Math.sin(p.phase * 0.5 + 1) * 0.3 * w;
      r.tail.rotation.y = sway;
      r.tail.rotation.x = sp.swimmer ? Math.sin(t * 1.4) * 0.05 : -0.04 + Math.sin(p.phase) * 0.04 * w;
      if (r.tailTip) r.tailTip.rotation.y = sway * 0.5 + Math.sin(p.phase * 0.5 + 0.28) * 0.26 * w + Math.sin(t * 2.3 - 0.8) * 0.12 * idle;
    }
    if (r.head) {
      if (this.blink) {
        const period = 3.6 + (this.seed % 8) * 0.22;
        const k = Math.abs((t % period) - 1.65) / 0.105;
        this.blink[0] = p.time > 0 && k < 1 ? 1 - k * k * (3 - 2 * k) : 0;
      }
      const gaze = Number.isNaN(p.look) ? Math.sin(t * 0.7) * 0.45 * idle + Math.sin(t * 1.9) * 0.1 : p.look;
      r.head.rotation.y = Math.max(-1.0, Math.min(1.0, gaze));
      const curious = Math.max(0, Math.sin(t * 0.95)) ** 6 * idle;
      r.head.rotation.z = 0.16 * curious * Math.sin(t * 1.45) - bounce * 0.035 * w;
      const sniff = Math.max(0, -Math.sin(t * 0.95)) ** 8 * idle * (1 - tuck);
      r.head.rotation.x = Math.sin(t * 1.1 + 2) * 0.05 - tuck * 0.28 + Math.sin(p.phase * 2 - 0.75) * 0.055 * w
        - curious * 0.095 + sniff * (0.2 + 0.07 * Math.sin(t * 13));
    }
    if (this.sparks.length) {
      for (let i = 0; i < this.sparks.length; i++) {
        const a = p.time * 1.8 + (i * Math.PI * 2) / 3;
        const rad = this.radius * 1.1 + 0.2;
        this.sparks[i]!.position.set(Math.cos(a) * rad, this.tagHeight * 0.45 + Math.sin(p.time * 3 + i * 2) * 0.25 + i * 0.12, Math.sin(a) * rad);
        this.sparks[i]!.rotation.set(p.time * 2, p.time * 3, 0);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    release(this.def.id);
  }
}

/** Rest-pose size of a species at scale 1 (before DINO_WORLD_SCALE), for fitting pedestals and thumbnails. */
export function speciesSize(def: DinoDef): { length: number; height: number } {
  const c = acquire(def);
  const out = { length: c.length, height: c.height + (c.spec.hover ?? 0) };
  release(def.id);
  return out;
}
