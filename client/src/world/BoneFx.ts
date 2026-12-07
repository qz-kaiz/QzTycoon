import * as THREE from 'three';
import { PartBuilder } from '../entities/dino/partBuilder';

const BONE = 0xf4ead2;
const MAX = 24;

interface Bone {
  mesh: THREE.Mesh;
  t: number;
  life: number;
  mode: 'pop' | 'fly';
  from: THREE.Vector3;
  to: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  delay: number;
  done?: () => void;
}

/** Little cartoon bones: one pops out of a rock (arc and fall), or several fly together over the Fossil Lab. */
export class BoneFx {
  readonly group = new THREE.Group();
  private readonly geo: THREE.BufferGeometry;
  private readonly mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6, emissive: 0x6b5a30, emissiveIntensity: 0.25 });
  private readonly active: Bone[] = [];
  private readonly free: THREE.Mesh[] = [];

  constructor() {
    const b = new PartBuilder();
    b.box(0.5, 0.12, 0.12, 0, 0, 0, BONE, undefined, 0.04);
    for (const s of [-1, 1]) {
      b.ball(0.1, 0.1, 0.1, s * 0.26, 0.06, 0.0, BONE);
      b.ball(0.1, 0.1, 0.1, s * 0.26, -0.06, 0.0, BONE);
    }
    this.geo = b.build();
  }

  private take(): THREE.Mesh | null {
    if (this.active.length >= MAX) return null;
    const m = this.free.pop() ?? new THREE.Mesh(this.geo, this.mat);
    m.castShadow = true;
    this.group.add(m);
    return m;
  }

  /** A bone jumps out of a broken rock. */
  pop(x: number, y: number, z: number): void {
    const mesh = this.take();
    if (!mesh) return;
    const a = Math.random() * Math.PI * 2;
    this.active.push({
      mesh,
      t: 0,
      life: 1.15,
      mode: 'pop',
      from: new THREE.Vector3(x, y, z),
      to: new THREE.Vector3(),
      vel: new THREE.Vector3(Math.cos(a) * 1.4, 6.2, Math.sin(a) * 1.4),
      spin: new THREE.Vector3(8, 5, 6),
      delay: 0,
    });
    mesh.scale.setScalar(1.5);
  }

  /** `n` bones fly from around `center` into the point `to` (the lab table), then `done` runs. */
  gather(center: THREE.Vector3, to: THREE.Vector3, n: number, duration: number, done: () => void): void {
    let launched = 0;
    for (let i = 0; i < n; i++) {
      const mesh = this.take();
      if (!mesh) break;
      launched++;
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const r = 2.2 + Math.random() * 1.6;
      this.active.push({
        mesh,
        t: 0,
        life: duration,
        mode: 'fly',
        from: new THREE.Vector3(center.x + Math.cos(a) * r, center.y + 0.6 + Math.random() * 2.2, center.z + Math.sin(a) * r),
        to: to.clone(),
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(4 + Math.random() * 6, 3 + Math.random() * 5, 5),
        delay: i * 0.04,
        done: i === n - 1 ? done : undefined,
      });
      mesh.scale.setScalar(0.001);
    }
    if (launched === 0) done();
  }

  update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const b = this.active[i]!;
      if (b.delay > 0) {
        b.delay -= dt;
        continue;
      }
      b.t += dt;
      const k = Math.min(1, b.t / b.life);
      const m = b.mesh;
      if (b.mode === 'pop') {
        b.vel.y -= 16 * dt;
        b.from.addScaledVector(b.vel, dt);
        if (b.from.y < 0.15) {
          b.from.y = 0.15;
          b.vel.y = Math.abs(b.vel.y) * 0.35;
          b.vel.x *= 0.6;
          b.vel.z *= 0.6;
        }
        m.position.copy(b.from);
        m.scale.setScalar(k > 0.75 ? Math.max(0.001, 1.5 * (1 - (k - 0.75) / 0.25)) : 1.5);
      } else {
        const e = k * k * (3 - 2 * k);
        m.position.lerpVectors(b.from, b.to, e);
        m.position.y += Math.sin(k * Math.PI) * 1.2;
        m.scale.setScalar(Math.max(0.001, k < 0.15 ? k / 0.15 : k > 0.85 ? (1 - k) / 0.15 : 1) * 1.3);
      }
      m.rotation.x += b.spin.x * dt;
      m.rotation.y += b.spin.y * dt;
      m.rotation.z += b.spin.z * dt;
      if (k >= 1) {
        m.removeFromParent();
        this.free.push(m);
        this.active.splice(i, 1);
        b.done?.();
      }
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
