import * as THREE from 'three';
import { DINO_BY_ID, DINO_BIG_LEVEL, PLOT_SIZE, PLOT_SLOTS, RARITY_INFO, dinoLevel } from '@qztycoon/shared';
import { DinoRig, type Pose } from '../entities/dino/DinoModel';
import { PLOT_AVOID, ROAM_MARGIN, angleDiff, pickRoamTarget, type RoamEntry } from '../logic/dinos';
import { BARN, barnDoor, pickSwap, splitHerd } from '../logic/barn';
import type { Fx } from './Fx';
import { lod, lodD2 } from '../logic/lod';
import { rarityGlow } from '../logic/momentFx';

/** Soft glow discs under rare-or-better dinos (one shared geometry, one material per colour). */
const glowGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const glowMats = new Map<number, THREE.MeshBasicMaterial>();
function glowMat(color: number, strength: number): THREE.MeshBasicMaterial {
  const key = color * 8 + Math.round(strength * 7);
  let m = glowMats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: strength * 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
    glowMats.set(key, m);
  }
  return m;
}

/** Beyond this distance from the camera a dino animates at a quarter of the frame rate. */
const NEAR = 45;
/** Beyond this it is hidden altogether (fog covers it anyway). */
const FAR = 130;
const REACT_RANGE = 6;
const HOP_TIME = 0.55;
const LAB = PLOT_SLOTS.fossil_lab!;

export interface DinoHit {
  rig: DinoRig;
  level: number;
  /** World position just above the dino's head, for the name tag. */
  tagWorld: THREE.Vector3;
  /** Distance from the ray origin. */
  t: number;
}

class Actor {
  x = 0;
  z = 0;
  heading = 0;
  state: 'idle' | 'walk' = 'idle';
  timer = 0;
  tx = 0;
  tz = 0;
  speed = 1.2;
  walk = 0;
  phase = 0;
  hopT = 0;
  hopCooldown = 0;
  spawnDelay = 0;
  glow: THREE.Mesh | null = null;
  acc = 0;
  camD2 = 0;
  look = NaN;
  /** Walking into the barn (a cosmetic swap with a resting dino). */
  toBarn = false;
  constructor(
    readonly id: string,
    readonly rig: DinoRig,
    public level: number,
  ) {}
}

/**
 * The dinos roaming one plot: the owner's strongest PLOT_ROAM_MAX. Purely cosmetic and client-side.
 * Dinos wander between random points (off the machines), idle, look around, and turn to greet the
 * owner when they come close.
 */
export class PlotDinos {
  private readonly actors = new Map<string, Actor>();
  private readonly spawnDelays = new Map<string, number>();
  private readonly target = { x: 0, z: 0 };
  private readonly v = new THREE.Vector3();
  private readonly sphere = new THREE.Sphere();
  private frame = 0;
  private herdKey = '';
  private roamList: RoamEntry[] = [];
  private resting: RoamEntry[] = [];
  private swapTimer = 4;
  private swapActive = false;
  /** The resting dinos changed (new collection, or a barn swap): strongest first. */
  onResting: ((list: readonly RoamEntry[]) => void) | null = null;
  /** Soft glow under rare-or-better dinos (off on Low quality). */
  static glowOn = true;
  /** A dino leveled up (a duplicate): world position of its feet and its rarity colour. */
  onLevelUp: ((x: number, y: number, z: number, color: number) => void) | null = null;
  private readonly half = PLOT_SIZE / 2 - ROAM_MARGIN;

  constructor(
    private readonly group: THREE.Group,
    private readonly fx: Fx,
  ) {}

  get count(): number {
    return this.actors.size;
  }

  /** The next dino with this id to appear pops out after `delay` seconds (revive animation). */
  expectPop(id: string, delay: number): void {
    const a = this.actors.get(id);
    if (a && a.spawnDelay > 0) a.spawnDelay = delay;
    else this.spawnDelays.set(id, delay);
  }

  /** Make a dino hop (level-up or happy moment). */
  celebrate(id: string): void {
    const a = this.actors.get(id);
    if (a) a.hopT = HOP_TIME;
  }

  /** World position of the Fossil Lab's table top (for effects). */
  labWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.group.localToWorld(out.set(LAB.x, 1.6, LAB.z));
  }

  /**
   * Sync to the owner's whole collection (strongest first): the strongest PLOT_ROAM_MAX roam, the rest rest in the barn.
   * Sending the same collection again changes nothing.
   */
  setHerd(ranked: readonly RoamEntry[], animate: boolean): void {
    const key = ranked.map((e) => `${e.id}:${e.copies}`).join(',');
    if (key === this.herdKey) return;
    this.herdKey = key;
    const { roam, resting } = splitHerd(ranked);
    this.roamList = roam;
    this.resting = resting;
    this.swapActive = false;
    this.swapTimer = 3 + Math.random() * 3;
    this.setDinos(roam, animate);
    this.onResting?.(this.resting);
  }

  private swapEvery = 1;

  /** Dev preview: swap about every 2 seconds. */
  speedUpSwaps(): void {
    this.swapEvery = 0.3;
    this.swapTimer = 1;
  }

  /** Every few seconds one roaming dino walks into the barn and a resting one walks out (cosmetic only). */
  private updateSwap(dt: number): void {
    if (this.resting.length === 0) return;
    this.swapTimer -= dt;
    if (this.swapTimer > 0 || this.swapActive) return;
    const swap = pickSwap(this.roamList, this.resting, Math.random);
    this.swapTimer = (6 + Math.random() * 5) * this.swapEvery;
    if (!swap) return;
    const a = this.actors.get(this.roamList[swap.inIndex]!.id);
    if (!a || a.spawnDelay > 0 || !a.rig.root.visible) return;
    barnDoor(this.target);
    a.toBarn = true;
    a.tx = this.target.x;
    a.tz = this.target.z;
    a.state = 'walk';
    this.swapActive = true;
  }

  /** The dino reached the barn: it goes in, and the chosen resting dino comes out. */
  private finishSwap(a: Actor): void {
    this.swapActive = false;
    const inIdx = this.roamList.findIndex((e) => e.id === a.id);
    if (inIdx < 0 || this.resting.length === 0) {
      a.toBarn = false;
      return;
    }
    const swap = pickSwap(this.roamList, this.resting, Math.random);
    const outIdx = swap ? swap.outIndex : 0;
    const going = this.roamList[inIdx]!;
    const coming = this.resting[outIdx]!;
    this.roamList[inIdx] = coming;
    this.resting[outIdx] = going;
    this.resting.sort((x, y) => y.power - x.power || (x.id < y.id ? -1 : 1));
    this.roamList.sort((x, y) => y.power - x.power || (x.id < y.id ? -1 : 1));
    a.rig.dispose();
    this.actors.delete(a.id);
    this.setDinos(this.roamList, false);
    const n = this.actors.get(coming.id);
    if (n) {
      // setDinos also uses the target scratch point. Exit at the door, not that random point.
      barnDoor(this.target);
      n.x = this.target.x;
      n.z = this.target.z;
      n.heading = BARN.rotY;
      n.rig.root.position.set(n.x, 0, n.z);
      n.rig.startPop();
      n.hopT = HOP_TIME;
      n.timer = 0;
    }
    this.onResting?.(this.resting);
  }

  /** Sync to the owner's collection. `animate` is false for the first list after joining (plain appearance, no pop). */
  setDinos(list: readonly RoamEntry[], animate: boolean): void {
    const want = new Map(list.map((e) => [e.id, e]));
    for (const [id, a] of this.actors) {
      if (want.has(id)) continue;
      a.rig.dispose();
      this.actors.delete(id);
    }
    const r = Math.random;
    for (const e of list) {
      const cur = this.actors.get(e.id);
      const def = DINO_BY_ID.get(e.id);
      if (!def) continue;
      const level = dinoLevel(e.copies);
      if (cur) {
        if (cur.level !== level) {
          cur.level = level;
          cur.rig.setLevel(level);
          cur.hopT = HOP_TIME;
          if (this.onLevelUp && def) {
            const p = this.v.set(cur.x, 0.1, cur.z);
            this.group.localToWorld(p);
            this.onLevelUp(p.x, p.y, p.z, RARITY_INFO[def.rarity].color);
          }
        }
        continue;
      }
      const rig = new DinoRig(def, level);
      const a = new Actor(e.id, rig, level);
      pickRoamTarget(r, PLOT_SIZE / 2, ROAM_MARGIN, PLOT_AVOID, this.target);
      a.heading = r() * Math.PI * 2;
      if (animate) {
        // Pops out in front of the Fossil Lab once the bones have flown together.
        a.x = LAB.x - 1.5 + r() * 0.6;
        a.z = LAB.z + 2.6;
        a.spawnDelay = this.spawnDelays.get(e.id) ?? 0.2;
        this.spawnDelays.delete(e.id);
        rig.root.visible = false;
      } else {
        a.x = this.target.x;
        a.z = this.target.z;
      }
      a.timer = r() * 3;
      a.speed = 1.0 + r() * 0.5;
      rig.root.position.set(a.x, 0, a.z);
      rig.root.rotation.y = a.heading;
      const glow = rarityGlow(def.rarity);
      if (glow > 0) {
        const disc = new THREE.Mesh(glowGeo, glowMat(RARITY_INFO[def.rarity].color, glow));
        disc.position.y = 0.04;
        disc.scale.setScalar(0.9 + Math.min(2.4, rig.length) * 0.9);
        disc.renderOrder = 2;
        disc.userData.noBake = true;
        a.glow = disc;
        rig.root.add(disc);
      }
      rig.root.userData.noBake = true;
      rig.root.userData.kind = "dino";
      this.group.add(rig.root);
      this.actors.set(e.id, a);
    }
  }

  /**
   * `camera` is the world camera position, `owner` the plot owner's position in plot-local space
   * (or null when they are away).
   */
  update(dt: number, time: number, camera: THREE.Vector3, owner: { x: number; z: number } | null): void {
    this.frame++;
    this.updateSwap(dt);
    this.group.getWorldPosition(this.v);
    const gx = this.v.x;
    const gz = this.v.z;
    const plotD2 = (camera.x - gx) ** 2 + (camera.z - gz) ** 2;
    const farPlot = plotD2 > (FAR + 14) ** 2;
    let i = 0;
    for (const a of this.actors.values()) {
      i++;
      const rig = a.rig;
      if (a.spawnDelay > 0) {
        a.spawnDelay -= dt;
        if (a.spawnDelay > 0) continue;
        rig.root.visible = true;
        rig.startPop();
        a.hopT = HOP_TIME;
        const p = this.v.set(a.x, 0.4, a.z);
        this.group.localToWorld(p);
        this.fx.burst(p.x, p.y, p.z, RARITY_INFO[DINO_BY_ID.get(a.id)!.rarity].color, 14, 2.4, 0.2, 0.7);
        this.fx.burst(p.x, p.y, p.z, 0xffffff, 8, 1.2, 0.3, 0.8, 1.5);
      }
      a.camD2 = plotD2;
      if (farPlot) {
        rig.root.visible = false;
        continue;
      }
      // The rig's matrixWorld is one frame old (identity on spawn). Transform
      // the current local position through the plot instead.
      this.v.copy(rig.root.position).applyMatrix4(this.group.matrixWorld);
      a.camD2 = lodD2(this.v.x, this.v.z);
      // Quality sets how far dinos are drawn at all (2.5 times the distance they are posed at); the fog hides them anyway.
      if (lod.enabled && a.camD2 > (lod.dinoDist * 2.5) ** 2) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      rig.lod(a.camD2, lod.dinoDist);
      if (a.glow) a.glow.visible = PlotDinos.glowOn && !rig.isFrozen;
      a.acc += dt;
      const far = a.camD2 > NEAR * NEAR;
      if (far && (this.frame + i) % 4 !== 0) continue;
      const step = Math.min(a.acc, 0.25);
      a.acc = 0;
      this.step(a, step, time, owner);
    }
  }

  private step(a: Actor, dt: number, time: number, owner: { x: number; z: number } | null): void {
    const sizeK = 0.7 + Math.min(1.4, a.rig.length) * 0.15;
    // Greeting the owner.
    let ownerD = Infinity;
    a.look = NaN;
    if (owner) {
      const dx = owner.x - a.x;
      const dz = owner.z - a.z;
      ownerD = Math.hypot(dx, dz);
      if (ownerD < REACT_RANGE) {
        const toOwner = Math.atan2(dx, dz);
        const rel = angleDiff(a.heading, toOwner);
        a.look = Math.max(-0.9, Math.min(0.9, rel));
        if (a.state === 'idle') a.heading += rel * Math.min(1, dt * 2.5);
        a.hopCooldown -= dt;
        if (ownerD < REACT_RANGE * 0.7 && a.hopCooldown <= 0 && a.hopT <= 0) {
          a.hopT = HOP_TIME;
          a.hopCooldown = 8 + Math.random() * 8;
        }
      }
    }
    if (a.toBarn) {
      const bd = Math.hypot(BARN.x - a.x, BARN.z - a.z);
      if (bd < BARN.r + 0.9 + a.rig.radius * 0.4) {
        this.finishSwap(a);
        return;
      }
    }
    if (a.state === 'idle') {
      a.timer -= dt;
      if (a.timer <= 0 && ownerD > 3) {
        this.chooseTarget(a);
        a.state = 'walk';
      }
    } else {
      const dx = a.tx - a.x;
      const dz = a.tz - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.35) {
        a.state = 'idle';
        a.timer = 1.5 + Math.random() * 4;
      } else {
        const want = Math.atan2(dx, dz);
        a.heading += angleDiff(a.heading, want) * Math.min(1, dt * 4);
        const sp = a.speed * sizeK * Math.max(0.25, 1 - Math.abs(angleDiff(a.heading, want)));
        a.x += Math.sin(a.heading) * sp * dt;
        a.z += Math.cos(a.heading) * sp * dt;
        a.phase += dt * sp * 4.2 / sizeK;
      }
    }
    // Stay off the machines and inside the walls; give other dinos a little room.
    for (const c of PLOT_AVOID) {
      const dx = a.x - c.x;
      const dz = a.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + a.rig.radius * 0.4;
      if (d < min && d > 1e-4) {
        a.x = c.x + (dx / d) * min;
        a.z = c.z + (dz / d) * min;
      }
    }
    if (a.camD2 < NEAR * NEAR) {
      for (const o of this.actors.values()) {
        if (o === a || o.spawnDelay > 0) continue;
        const dx = a.x - o.x;
        const dz = a.z - o.z;
        const d = Math.hypot(dx, dz);
        const min = (a.rig.radius + o.rig.radius) * 0.7;
        if (d < min && d > 1e-4) {
          const push = (min - d) * 0.35;
          a.x += (dx / d) * push;
          a.z += (dz / d) * push;
        }
      }
    }
    a.x = Math.max(-this.half - 0.4, Math.min(this.half + 0.4, a.x));
    a.z = Math.max(-this.half - 0.4, Math.min(this.half + 0.4, a.z));
    // Smooth walk amount; hop arc.
    const target = a.state === 'walk' ? 1 : 0;
    a.walk += (target - a.walk) * (1 - Math.exp(-dt * 8));
    let hop = 0;
    if (a.hopT > 0) {
      const k = 1 - a.hopT / HOP_TIME;
      hop = 4 * 0.55 * k * (1 - k) * (a.level >= DINO_BIG_LEVEL ? 1.2 : 1);
      a.hopT = Math.max(0, a.hopT - dt);
    }
    a.rig.root.position.set(a.x, 0, a.z);
    a.rig.root.rotation.y = a.heading;
    _pose.walk = a.walk;
    _pose.phase = a.phase;
    _pose.time = time;
    _pose.look = a.look;
    _pose.hop = hop;
    a.rig.pose(_pose, dt);
  }

  /** Pick the roomiest of a few random spots, so the herd spreads out instead of piling up. */
  private chooseTarget(a: Actor): void {
    if (a.toBarn) {
      barnDoor(this.target);
      a.tx = this.target.x;
      a.tz = this.target.z;
      return;
    }
    let bestScore = Infinity;
    for (let k = 0; k < 4; k++) {
      pickRoamTarget(Math.random, PLOT_SIZE / 2, ROAM_MARGIN, PLOT_AVOID, this.target);
      let crowd = 0;
      for (const o of this.actors.values()) {
        if (o === a) continue;
        const d = Math.hypot(o.x - this.target.x, o.z - this.target.z);
        const t = o.state === 'walk' ? Math.hypot(o.tx - this.target.x, o.tz - this.target.z) : Infinity;
        if (d < 2.6) crowd += 2.6 - d;
        if (t < 2.6) crowd += 2.6 - t;
      }
      if (crowd < bestScore) {
        bestScore = crowd;
        a.tx = this.target.x;
        a.tz = this.target.z;
      }
    }
  }

  /** The dino under a world-space ray (hover tags). */
  pick(ray: THREE.Ray, maxDist: number): DinoHit | null {
    let best: DinoHit | null = null;
    let bestT = Infinity;
    for (const a of this.actors.values()) {
      if (!a.rig.root.visible || a.camD2 > maxDist * maxDist) continue;
      a.rig.root.getWorldPosition(this.v);
      const r = Math.max(0.7, a.rig.radius * 1.5);
      this.sphere.set(this.v.set(this.v.x, this.v.y + a.rig.tagHeight * 0.45, this.v.z), r);
      const hit = ray.intersectSphere(this.sphere, _hit);
      if (!hit) continue;
      const t = hit.distanceTo(ray.origin);
      if (t < bestT) {
        bestT = t;
        best = { rig: a.rig, level: a.level, t, tagWorld: new THREE.Vector3(this.v.x, this.v.y - a.rig.tagHeight * 0.45 + a.rig.tagHeight, this.v.z) };
      }
    }
    return best;
  }

  /** Dev hook: where everyone is, in plot-local space. */
  positions(): { id: string; x: number; z: number; state: string }[] {
    return [...this.actors.values()].map((a) => ({ id: a.id, x: +a.x.toFixed(1), z: +a.z.toFixed(1), state: a.state }));
  }

  clear(): void {
    this.herdKey = '';
    this.roamList = [];
    this.resting = [];
    this.swapActive = false;
    for (const a of this.actors.values()) a.rig.dispose();
    this.actors.clear();
    this.spawnDelays.clear();
  }

  dispose(): void {
    this.clear();
  }
}

const _hit = new THREE.Vector3();
const _pose: Pose = { walk: 0, phase: 0, time: 0, look: 0, hop: 0 };
