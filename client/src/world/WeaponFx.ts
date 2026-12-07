import * as THREE from 'three';
import { BOMB_RADIUS } from '@qztycoon/shared';
import type { Fx } from './Fx';

const FLIGHT_S = 0.5;
const ARC_HEIGHT = 3.6;
const SCORCH_S = 7;
const FLASH_S = 0.5;
const RING_S = 0.45;
const BOLT_S = 0.16;

const ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
const discGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
const ballGeo = new THREE.IcosahedronGeometry(1, 1);
const lavaGeo = new THREE.IcosahedronGeometry(0.34, 1);
const boltGeo = new THREE.BoxGeometry(0.15, 0.15, 1.2);
const boltTipGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3);

type Effect = { t: number; dur: number; update(k: number, dt: number): void; end(): void };

/**
 * Cosmetic weapon effects: the lava bomb's aiming reticle, its arc and explosion (flash, sparks,
 * smoke, a scorch mark that fades), the hammer's ground shockwave and the crossbow bolt. The server
 * decides damage; none of this affects the game.
 */
export class WeaponFx {
  readonly group = new THREE.Group();
  /** Camera shake request (magnitude in blocks, seconds) at a world spot; main decides if it is close enough. */
  onShake: ((x: number, z: number, magnitude: number, seconds: number) => void) | null = null;
  private readonly reticle = new THREE.Group();
  private readonly reticleRing: THREE.Mesh;
  private readonly reticleFill: THREE.Mesh;
  private readonly okMat = new THREE.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0.95, depthWrite: false });
  private readonly badMat = new THREE.MeshBasicMaterial({ color: 0xff3a4a, transparent: true, opacity: 0.95, depthWrite: false });
  private readonly okFill = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.2, depthWrite: false });
  private readonly badFill = new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.2, depthWrite: false });
  private readonly effects: Effect[] = [];
  private reticleOn = false;
  private clearing = false;

  constructor(private readonly fx: Fx) {
    this.reticleRing = new THREE.Mesh(ringGeo, this.okMat);
    this.reticleFill = new THREE.Mesh(discGeo, this.okFill);
    this.reticle.add(this.reticleFill, this.reticleRing);
    this.reticle.scale.setScalar(BOMB_RADIUS);
    this.reticle.visible = false;
    this.reticle.position.y = 0.08;
    this.reticleRing.renderOrder = this.reticleFill.renderOrder = 5;
    this.group.add(this.reticle);
  }

  /** Show the aiming ring at (x, z), red when out of range. */
  showReticle(x: number, z: number, valid: boolean, time: number): void {
    this.reticleOn = true;
    this.reticle.visible = true;
    this.reticle.position.set(x, 0.08, z);
    this.reticleRing.material = valid ? this.okMat : this.badMat;
    this.reticleFill.material = valid ? this.okFill : this.badFill;
    this.reticle.scale.setScalar(BOMB_RADIUS * (1 + Math.sin(time * 7) * 0.025));
    this.reticle.rotation.y = time * 0.6;
  }

  hideReticle(): void {
    if (!this.reticleOn) return;
    this.reticleOn = false;
    this.reticle.visible = false;
  }

  /** A glowing lava ball arcs from `from` to the ground at (x, z), then explodes. */
  bomb(fromX: number, fromY: number, fromZ: number, x: number, z: number): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0xff5a14, emissive: 0xff7a1a, emissiveIntensity: 1.6, flatShading: true, roughness: 0.5 });
    const ball = new THREE.Mesh(lavaGeo, mat);
    const core = new THREE.Mesh(lavaGeo, new THREE.MeshBasicMaterial({ color: 0xffe08a }));
    core.scale.setScalar(0.55);
    ball.add(core);
    ball.position.set(fromX, fromY, fromZ);
    this.group.add(ball);
    const dist = Math.hypot(x - fromX, z - fromZ);
    const dur = FLIGHT_S;
    let trail = 0;
    this.effects.push({
      t: 0,
      dur,
      update: (k, dt) => {
        const px = fromX + (x - fromX) * k;
        const pz = fromZ + (z - fromZ) * k;
        const base = fromY + (0.4 - fromY) * k;
        const py = base + 4 * (ARC_HEIGHT + Math.min(2, dist * 0.08)) * k * (1 - k);
        ball.position.set(px, py, pz);
        ball.rotation.x += dt * 9;
        ball.rotation.z += dt * 6;
        trail += dt;
        if (trail > 0.04) {
          trail = 0;
          this.fx.burst(px, py, pz, 0xff9a2a, 1, 0.8, 0.14, 0.4);
          this.fx.burst(px, py, pz, 0x6a5a58, 1, 0.5, 0.18, 0.6, 1.4);
        }
      },
      end: () => {
        ball.removeFromParent();
        mat.dispose();
        (core.material as THREE.Material).dispose();
        if (!this.clearing) this.explosion(x, z);
      },
    });
  }

  /** The fiery blast: flash, shock ring, sparks, smoke and a scorch mark that fades. */
  explosion(x: number, z: number): void {
    const R = BOMB_RADIUS;
    // Flash.
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
    const flash = new THREE.Mesh(ballGeo, flashMat);
    flash.position.set(x, 1.0, z);
    this.group.add(flash);
    this.effects.push({
      t: 0,
      dur: FLASH_S,
      update: (k) => {
        flash.scale.setScalar(0.5 + R * 1.1 * Math.sqrt(k));
        flashMat.opacity = (1 - k) * (1 - k) * 0.95;
        flashMat.color.setHex(k < 0.2 ? 0xfff1b0 : k < 0.5 ? 0xffa23a : 0xff6a1a);
      },
      end: () => {
        flash.removeFromParent();
        flashMat.dispose();
      },
    });
    // Shock ring on the ground.
    this.ring(x, z, R * 1.25, 0xffb04a, RING_S);
    // Scorch decal: dark mark with a glowing ember rim, fading slowly.
    const scorchMat = new THREE.MeshBasicMaterial({ color: 0x1e1210, transparent: true, opacity: 0.75, depthWrite: false });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.8, depthWrite: false });
    const scorch = new THREE.Mesh(discGeo, scorchMat);
    const ember = new THREE.Mesh(ringGeo, emberMat);
    scorch.position.set(x, 0.05, z);
    ember.position.set(x, 0.06, z);
    scorch.scale.setScalar(R * 0.85);
    ember.scale.setScalar(R * 0.85);
    this.group.add(scorch, ember);
    this.effects.push({
      t: 0,
      dur: SCORCH_S,
      update: (k) => {
        scorchMat.opacity = 0.75 * (1 - k * k);
        emberMat.opacity = 0.85 * Math.max(0, 1 - k * 3.2);
      },
      end: () => {
        scorch.removeFromParent();
        ember.removeFromParent();
        scorchMat.dispose();
        emberMat.dispose();
      },
    });
    // Particles.
    this.fx.burst(x, 0.8, z, 0xffd23f, 18, 7, 0.22, 0.8);
    this.fx.burst(x, 0.8, z, 0xff7a1a, 22, 5.5, 0.28, 0.9);
    this.fx.burst(x, 0.6, z, 0xff3a14, 12, 3.5, 0.34, 1.0);
    this.fx.burst(x, 0.9, z, 0xa89a90, 7, 2.2, 0.6, 1.4, 1.8);
    this.fx.burst(x, 1.1, z, 0xd9cabd, 6, 1.6, 0.5, 1.6, 2.2);
    this.onShake?.(x, z, 0.34, 0.45);
  }

  /** An expanding flat ring (hammer shockwave, bomb blast). */
  ring(x: number, z: number, radius: number, color: number, seconds = RING_S): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(ringGeo, mat);
    m.position.set(x, 0.1, z);
    this.group.add(m);
    this.effects.push({
      t: 0,
      dur: seconds,
      update: (k) => {
        const e = 1 - (1 - k) * (1 - k);
        m.scale.setScalar(0.3 + radius * e);
        mat.opacity = 0.9 * (1 - k);
      },
      end: () => {
        m.removeFromParent();
        mat.dispose();
      },
    });
  }

  /** The War Hammer's ground-pound: a shockwave ring, dust and a few flying chips. */
  smash(x: number, z: number): void {
    this.ring(x, z, 2.8, 0xffe4b0, 0.4);
    this.ring(x, z, 1.7, 0xffb04a, 0.28);
    this.fx.burst(x, 0.2, z, 0xd8c7ad, 12, 3.2, 0.24, 0.8, 1.2);
    this.fx.burst(x, 0.3, z, 0x8a7d78, 8, 4.2, 0.2, 0.55);
    this.fx.burst(x, 0.3, z, 0xffd23f, 5, 3.5, 0.14, 0.5);
    this.onShake?.(x, z, 0.12, 0.25);
  }

  /** A crossbow bolt flying between two points (world). */
  bolt(fx0: number, fy0: number, fz0: number, fx1: number, fy1: number, fz1: number): void {
    const g = new THREE.Group();
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0xd8c08a, flatShading: true, roughness: 0.7 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xff5a3a, emissive: 0xff3a1a, emissiveIntensity: 0.9, flatShading: true });
    const shaft = new THREE.Mesh(boltGeo, shaftMat);
    const tip = new THREE.Mesh(boltTipGeo, tipMat);
    tip.position.z = 0.7;
    g.add(shaft, tip);
    g.position.set(fx0, fy0, fz0);
    g.lookAt(fx1, fy1, fz1);
    this.group.add(g);
    this.effects.push({
      t: 0,
      dur: BOLT_S + Math.hypot(fx1 - fx0, fz1 - fz0) * 0.004,
      update: (k) => {
        g.position.set(fx0 + (fx1 - fx0) * k, fy0 + (fy1 - fy0) * k, fz0 + (fz1 - fz0) * k);
      },
      end: () => {
        g.removeFromParent();
        shaftMat.dispose();
        tipMat.dispose();
        this.fx.burst(fx1, fy1, fz1, 0xffe08a, 5, 2.6, 0.12, 0.35);
      },
    });
  }

  update(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i]!;
      e.t += dt;
      const k = Math.min(1, e.t / e.dur);
      e.update(k, dt);
      if (k >= 1) {
        e.end();
        this.effects.splice(i, 1);
      }
    }
  }

  /** Drop every running effect (region change, logout). */
  clear(): void {
    this.clearing = true;
    for (const e of this.effects) e.end();
    this.effects.length = 0;
    this.clearing = false;
    this.hideReticle();
  }

  dispose(): void {
    this.clear();
    this.okMat.dispose();
    this.badMat.dispose();
    this.okFill.dispose();
    this.badFill.dispose();
    this.group.removeFromParent();
  }
}
