import * as THREE from 'three';
import type { Rarity } from '@qztycoon/shared';
import { RingPool } from '../logic/pool';
import { revivePlan, sparkCount, damageScale } from '../logic/momentFx';
import type { Fx } from './Fx';
import { glowTexture } from './mine';

/**
 * The "moment" effects: shock rings, flashes, streaks, star swirls, level-up glows, build dust, revive
 * confetti. Everything is pooled (no allocation after construction) and thinned by `density`
 * (the quality setting). Cubes and text go through the shared Fx.
 */
const RINGS = 14;
const FLASHES = 8;
const STREAKS = 6;
const STAR_SETS = 5;
const ASH = 160;
const ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
const starGeo = new THREE.OctahedronGeometry(0.16, 0);

export class MomentFx {
  readonly group = new THREE.Group();
  density = 1;
  private readonly glow = glowTexture();
  // Rings
  private readonly ringPool = new RingPool(RINGS);
  private readonly rings: THREE.Mesh[] = [];
  private readonly ringMats: THREE.MeshBasicMaterial[] = [];
  private readonly ringDur = new Float32Array(RINGS);
  private readonly ringR = new Float32Array(RINGS);
  // Flashes
  private readonly flashPool = new RingPool(FLASHES);
  private readonly flashes: THREE.Sprite[] = [];
  private readonly flashDur = new Float32Array(FLASHES);
  private readonly flashSize = new Float32Array(FLASHES);
  // Streaks
  private readonly streakPool = new RingPool(STREAKS);
  private readonly streaks: THREE.Sprite[] = [];
  private readonly sFrom = new Float32Array(STREAKS * 3);
  private readonly sTo = new Float32Array(STREAKS * 3);
  private readonly sDur = new Float32Array(STREAKS);
  private readonly sColor = new Uint32Array(STREAKS);
  private readonly sTrail = new Float32Array(STREAKS);
  private readonly sEnd: (((x: number, y: number, z: number) => void) | null)[] = new Array(STREAKS).fill(null);
  // Star swirls
  private readonly starPool = new RingPool(STAR_SETS);
  private readonly starSets: THREE.Group[] = [];
  private readonly starDur = new Float32Array(STAR_SETS);
  private readonly starPos = new Float32Array(STAR_SETS * 3);
  private readonly _c = new THREE.Color();
  // Ash flakes falling around the camera (one Points draw call).
  private readonly ashPos = new Float32Array(ASH * 3);
  private readonly ashGeo = new THREE.BufferGeometry();
  private readonly ashMat = new THREE.PointsMaterial({ color: 0x4a403c, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false, fog: true });
  private readonly ash: THREE.Points;
  private ashSeeded = false;

  constructor(private readonly fx: Fx) {
    this.ashGeo.setAttribute('position', new THREE.BufferAttribute(this.ashPos, 3));
    this.ash = new THREE.Points(this.ashGeo, this.ashMat);
    this.ash.frustumCulled = false;
    this.ash.visible = false;
    this.group.add(this.ash);
    for (let i = 0; i < RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(ringGeo, mat);
      m.visible = false;
      m.frustumCulled = false;
      this.rings.push(m);
      this.ringMats.push(mat);
      this.group.add(m);
    }
    for (let i = 0; i < FLASHES; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.visible = false;
      s.renderOrder = 8;
      this.flashes.push(s);
      this.group.add(s);
    }
    for (let i = 0; i < STREAKS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.visible = false;
      s.renderOrder = 8;
      this.streaks.push(s);
      this.group.add(s);
    }
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
    for (let i = 0; i < STAR_SETS; i++) {
      const g = new THREE.Group();
      for (let k = 0; k < 3; k++) g.add(new THREE.Mesh(starGeo, starMat));
      g.visible = false;
      this.starSets.push(g);
      this.group.add(g);
    }
  }

  /** An expanding flat ring on the ground (or at height y). */
  ring(x: number, y: number, z: number, color: number, radius: number, dur = 0.6): void {
    const i = this.ringPool.next(dur);
    this.ringDur[i] = dur;
    this.ringR[i] = radius;
    const m = this.rings[i]!;
    m.visible = true;
    m.position.set(x, y, z);
    m.scale.setScalar(0.2);
    this.ringMats[i]!.color.setHex(color);
    this.ringMats[i]!.opacity = 0.9;
  }

  /** A soft glow that swells and fades. */
  flash(x: number, y: number, z: number, color: number, size: number, dur = 0.35): void {
    const i = this.flashPool.next(dur);
    this.flashDur[i] = dur;
    this.flashSize[i] = size;
    const s = this.flashes[i]!;
    s.visible = true;
    s.position.set(x, y, z);
    s.scale.setScalar(size * 0.3);
    (s.material as THREE.SpriteMaterial).color.setHex(color);
    (s.material as THREE.SpriteMaterial).opacity = 1;
  }

  /** A glowing streak that arcs from one point to another, shedding sparks; `onEnd` runs on arrival. */
  streak(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, color: number, dur = 0.7, onEnd?: (x: number, y: number, z: number) => void): void {
    const i = this.streakPool.next(dur);
    this.sDur[i] = dur;
    this.sColor[i] = color;
    this.sTrail[i] = 0;
    this.sEnd[i] = onEnd ?? null;
    this.sFrom.set([from.x, from.y, from.z], i * 3);
    this.sTo.set([to.x, to.y, to.z], i * 3);
    const s = this.streaks[i]!;
    s.visible = true;
    s.position.set(from.x, from.y, from.z);
    s.scale.setScalar(1.4);
    (s.material as THREE.SpriteMaterial).color.setHex(color);
    (s.material as THREE.SpriteMaterial).opacity = 1;
  }

  /** Knocked-out stars circling a head for `seconds`. */
  stars(x: number, y: number, z: number, seconds = 2.2): void {
    const i = this.starPool.next(seconds);
    this.starDur[i] = seconds;
    this.starPos.set([x, y, z], i * 3);
    this.starSets[i]!.visible = true;
  }

  /** A little dust puff (footsteps, a machine landing). */
  dust(x: number, y: number, z: number, big = false): void {
    this.fx.burst(x, y, z, 0xcdbfa8, big ? 7 : 2, big ? 2.2 : 0.9, big ? 0.34 : 0.2, big ? 0.7 : 0.4, 1.3);
  }

  /** A dino leveled up: a glow ring, a flash and rising sparkles in its rarity colour. */
  levelUp(x: number, y: number, z: number, color: number): void {
    this.ring(x, y + 0.1, z, color, 2.6, 0.8);
    this.ring(x, y + 0.5, z, 0xffffff, 1.7, 0.6);
    this.flash(x, y + 1.2, z, color, 3.2, 0.5);
    this.fx.burst(x, y + 0.4, z, color, 14, 2.4, 0.16, 0.9);
    this.fx.burst(x, y + 0.4, z, 0xfff1a8, 8, 1.6, 0.12, 1.1);
  }

  /** Sparkles and a floating label where a new dropper drops its first block. */
  firstOre(x: number, y: number, z: number, color: number, label: string): void {
    this.flash(x, y, z, color, 2.2, 0.45);
    this.ring(x, y - 0.2, z, color, 1.6, 0.5);
    this.fx.burst(x, y, z, color, 12, 3, 0.14, 0.8);
    this.fx.burst(x, y, z, 0xfff1a8, 8, 2.2, 0.1, 0.9);
    this.fx.text(label, '#' + color.toString(16).padStart(6, '0'), x, y + 0.9, z, 1.25);
  }

  /** The finish of a revive: flash, shock rings, then confetti in the rarity colour (bigger for Legendary and Mythic). */
  reviveBurst(x: number, y: number, z: number, color: number, rarity: Rarity): void {
    const plan = revivePlan(rarity);
    this.flash(x, y + 0.8, z, 0xffffff, 4 + plan.rings * 1.2, 0.5);
    for (let r = 0; r < plan.rings; r++) this.ring(x, y - 0.4 + r * 0.08, z, r % 2 === 0 ? color : 0xffffff, plan.ringRadius * (1 + r * 0.45), 0.6 + r * 0.12);
    this.fx.burst(x, y + 0.2, z, color, plan.confetti, 3.4 + plan.rings * 0.5, 0.2, 1.0 + plan.waves * 0.1);
    this.fx.burst(x, y + 0.4, z, 0xfff1a8, plan.sparkles, 2.4, 0.13, 1.2);
    this.fx.burst(x, y + 0.2, z, 0xffffff, 8, 1.4, 0.36, 0.9, 1.6);
    // Later waves (Epic and better): more confetti, spread over a second or so.
    for (let w = 1; w < plan.waves; w++) {
      setTimeout(() => {
        this.fx.burst(x, y + 0.6, z, color, Math.round(plan.confetti * 0.4), 3, 0.2, 1.1);
        this.fx.burst(x, y + 0.9, z, w % 2 ? 0xffd23f : 0xffffff, Math.round(plan.sparkles * 0.5), 2.2, 0.14, 1.1);
      }, w * 260);
    }
  }

  /** Hit sparks sized by the damage. */
  hitSparks(x: number, y: number, z: number, color: number, damage: number): void {
    const sc = damageScale(damage);
    this.fx.burst(x, y, z, color, sparkCount(damage, 1), 2.4 + sc * 1.2, 0.12 + sc * 0.06, 0.4 + sc * 0.12);
  }

  /** Ash falling in a box around `cam` (level 0..1 = how many flakes); hidden at 0. */
  updateAsh(dt: number, cam: THREE.Vector3, level: number): void {
    const n = Math.round(ASH * Math.max(0, Math.min(1, level)) * this.density);
    this.ash.visible = n > 0;
    if (n <= 0) return;
    const R = 22;
    const a = this.ashPos;
    if (!this.ashSeeded) {
      for (let i = 0; i < ASH; i++) {
        a[i * 3] = cam.x + (Math.random() - 0.5) * 2 * R;
        a[i * 3 + 1] = cam.y + Math.random() * 16 - 4;
        a[i * 3 + 2] = cam.z + (Math.random() - 0.5) * 2 * R;
      }
      this.ashSeeded = true;
    }
    for (let i = 0; i < ASH; i++) {
      let x = a[i * 3]!;
      let y = a[i * 3 + 1]! - dt * (1.1 + (i % 5) * 0.28);
      let z = a[i * 3 + 2]!;
      x += dt * (0.5 + Math.sin(y * 0.6 + i) * 0.4);
      if (y < cam.y - 8 || y > cam.y + 14 || Math.abs(x - cam.x) > R || Math.abs(z - cam.z) > R) {
        x = cam.x + (Math.random() - 0.5) * 2 * R;
        y = cam.y + 8 + Math.random() * 6;
        z = cam.z + (Math.random() - 0.5) * 2 * R;
      }
      a[i * 3] = x;
      a[i * 3 + 1] = y;
      a[i * 3 + 2] = z;
    }
    this.ashGeo.setDrawRange(0, n);
    (this.ashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number): void {
    this.ringPool.tick(dt, (i) => {
      this.rings[i]!.visible = false;
    });
    for (let i = 0; i < RINGS; i++) {
      const left = this.ringPool.life[i]!;
      if (left <= 0) continue;
      const k = 1 - left / this.ringDur[i]!;
      const e = 1 - (1 - k) * (1 - k);
      this.rings[i]!.scale.setScalar(0.2 + this.ringR[i]! * e);
      this.ringMats[i]!.opacity = 0.9 * (1 - k * k);
    }
    this.flashPool.tick(dt, (i) => {
      this.flashes[i]!.visible = false;
    });
    for (let i = 0; i < FLASHES; i++) {
      const left = this.flashPool.life[i]!;
      if (left <= 0) continue;
      const k = 1 - left / this.flashDur[i]!;
      const s = this.flashes[i]!;
      s.scale.setScalar(this.flashSize[i]! * (0.3 + 0.9 * Math.sqrt(k)));
      (s.material as THREE.SpriteMaterial).opacity = 1 - k;
    }
    this.streakPool.tick(dt, (i) => {
      const s = this.streaks[i]!;
      s.visible = false;
      this.sEnd[i]?.(this.sTo[i * 3]!, this.sTo[i * 3 + 1]!, this.sTo[i * 3 + 2]!);
      this.sEnd[i] = null;
    });
    for (let i = 0; i < STREAKS; i++) {
      const left = this.streakPool.life[i]!;
      if (left <= 0) continue;
      const k = 1 - left / this.sDur[i]!;
      const e = k * k * (3 - 2 * k);
      const s = this.streaks[i]!;
      const fx = this.sFrom[i * 3]!;
      const fy = this.sFrom[i * 3 + 1]!;
      const fz = this.sFrom[i * 3 + 2]!;
      s.position.set(fx + (this.sTo[i * 3]! - fx) * e, fy + (this.sTo[i * 3 + 1]! - fy) * e + Math.sin(k * Math.PI) * 2.2, fz + (this.sTo[i * 3 + 2]! - fz) * e);
      s.scale.setScalar(1.4 * (1 - k * 0.5));
      this.sTrail[i]! += dt;
      if (this.sTrail[i]! > 0.04) {
        this.sTrail[i] = 0;
        this._c.setHex(this.sColor[i]!);
        this.fx.burst(s.position.x, s.position.y, s.position.z, this.sColor[i]!, 2, 0.8, 0.14, 0.45);
      }
    }
    this.starPool.tick(dt, (i) => {
      this.starSets[i]!.visible = false;
    });
    for (let i = 0; i < STAR_SETS; i++) {
      const left = this.starPool.life[i]!;
      if (left <= 0) continue;
      const g = this.starSets[i]!;
      const t = this.starDur[i]! - left;
      g.position.set(this.starPos[i * 3]!, this.starPos[i * 3 + 1]! + Math.sin(t * 3) * 0.06, this.starPos[i * 3 + 2]!);
      const fade = Math.min(1, left / 0.3);
      for (let k = 0; k < 3; k++) {
        const a = t * 4.2 + (k * Math.PI * 2) / 3;
        const c = g.children[k]!;
        c.position.set(Math.cos(a) * 0.62, Math.sin(t * 5 + k) * 0.05, Math.sin(a) * 0.62);
        c.rotation.set(t * 3, t * 4, 0);
        c.scale.setScalar(fade);
      }
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of this.ringMats) m.dispose();
    for (const s of this.flashes) (s.material as THREE.Material).dispose();
    for (const s of this.streaks) (s.material as THREE.Material).dispose();
    this.ashGeo.dispose();
    this.ashMat.dispose();
    this.glow.dispose();
  }
}
