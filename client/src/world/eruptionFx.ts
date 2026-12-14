import * as THREE from 'three';
import type { EruptionPhase, LavaDrop } from '@qztycoon/shared';
import { flightProgress, newDrops } from '../logic/endgame';
import type { Fx } from './Fx';
import { glowTexture } from './mine';

const CRATER_TOP = { x: 0, y: 17.2, z: 0 };
const SMOKE = 30;
const FOUNTAIN = 70;
const SCORCH = 26;
const SCORCH_S = 7;
const GRAVITY = 16;
const UP = new THREE.Vector3(0, 1, 0);

interface Flight {
  drop: LavaDrop;
  mesh: THREE.Mesh;
  trail: number;
}
interface Scorch {
  x: number;
  z: number;
  t: number;
}

/** One transparent draw with independent tint and fade per puff or ground mark. */
class FadeBatch {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;

  constructor(geometry: THREE.BufferGeometry, capacity: number, color: number, map: THREE.Texture | null = null) {
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.tint.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', this.tint);
    const material = new THREE.MeshBasicMaterial({ map, color, vertexColors: true, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  add(matrix: THREE.Matrix4, alpha: number, color?: THREE.Color): void {
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, matrix);
    this.tint.setXYZW(i, color?.r ?? 1, color?.g ?? 1, color?.b ?? 1, alpha);
  }

  upload(): void {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

/**
 * The eruption show on Volcano Island, driven only by the synced phase and cycle: a smoke plume that
 * thickens and glows during the warning, a lava fountain and the lava rain while the crater is open
 * (each drop: a glowing rock arcing from the crater top, then a splash and a scorch mark that fades).
 * Cosmetic only; the push on the local player is applied by the caller through `onLand`.
 */
export class EruptionFx {
  readonly group = new THREE.Group();
  /** Called when a drop lands (world x/z). */
  onLand: ((d: LavaDrop) => void) | null = null;
  private readonly glowTex = glowTexture();
  private readonly smoke = new FadeBatch(new THREE.PlaneGeometry(), SMOKE, 0xffffff, this.glowTex);
  private smokePhase = 0;
  private readonly fountain: THREE.InstancedMesh;
  private readonly fv = new Float32Array(FOUNTAIN * 3);
  private readonly fp = new Float32Array(FOUNTAIN * 3);
  private readonly fLife = new Float32Array(FOUNTAIN);
  private readonly flights: Flight[] = [];
  private readonly freeFlights: Flight[] = [];
  private readonly scorches: Scorch[] = Array.from({ length: SCORCH }, () => ({ x: 0, z: 0, t: Infinity }));
  private nextScorch = 0;
  private readonly light = new THREE.PointLight(0xff5a1a, 0, 70, 1.4);
  private level = 0;
  private prevElapsed: number | null = null;
  private lastCycle = -1;
  private readonly rockGeo = new THREE.IcosahedronGeometry(0.7, 0);
  private readonly rockMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  private readonly coreMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private readonly fountainMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
  private readonly marks = new FadeBatch(new THREE.CircleGeometry(1.5, 12).rotateX(-Math.PI / 2), SCORCH, 0x120a08);
  private readonly rings = new FadeBatch(new THREE.RingGeometry(0.7, 1, 18).rotateX(-Math.PI / 2), SCORCH, 0xff7a1a);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly col = new THREE.Color();

  constructor(private readonly fx: Fx) {
    this.smoke.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(7, 33, 2), 36);
    this.smoke.mesh.frustumCulled = true;
    this.rings.mesh.renderOrder = 1;
    this.group.add(this.smoke.mesh, this.marks.mesh, this.rings.mesh);
    this.fountain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), this.fountainMat, FOUNTAIN);
    this.fountain.frustumCulled = false;
    this.fountain.count = 0;
    this.group.add(this.fountain);
    this.light.position.set(CRATER_TOP.x, CRATER_TOP.y + 3, CRATER_TOP.z);
    this.group.add(this.light);
  }

  private clearFlights(): void {
    this.prevElapsed = null;
    while (this.flights.length) {
      const f = this.flights.pop()!;
      f.mesh.visible = false;
      this.freeFlights.push(f);
    }
  }

  private startFlight(d: LavaDrop): void {
    let f = this.freeFlights.pop();
    if (!f) {
      const mesh = new THREE.Mesh(this.rockGeo, this.rockMat);
      this.group.add(mesh);
      f = { drop: d, mesh, trail: 0 };
    }
    f.drop = d;
    f.trail = 0;
    f.mesh.visible = true;
    this.flights.push(f);
  }

  /** 0..1 share of the splash effects and scorch marks drawn (graphics quality). The rocks and their pushes stay the same. */
  density = 1;

  private land(d: LavaDrop): void {
    if (this.density < 1 && d.i % 10 >= Math.ceil(this.density * 10)) {
      this.onLand?.(d);
      return;
    }
    this.fx.burst(d.x, 0.4, d.z, 0xff7a1a, 12, 4.5, 0.26, 0.7);
    this.fx.burst(d.x, 0.5, d.z, 0xffd27a, 6, 3, 0.16, 0.5);
    this.fx.burst(d.x, 0.3, d.z, 0x3a2e2a, 5, 1.6, 0.4, 1.0, 1.5);
    const sc = this.scorches[this.nextScorch]!;
    this.nextScorch = (this.nextScorch + 1) % SCORCH;
    sc.t = 0;
    sc.x = d.x;
    sc.z = d.z;
    this.onLand?.(d);
  }

  /** `elapsedOpenMs`: ms since the crater opened (only meaningful in the open phase). */
  update(dt: number, time: number, phase: EruptionPhase, cycle: number, elapsedOpenMs: number, visible: boolean, camera: THREE.Camera): void {
    if (cycle !== this.lastCycle || (!visible && this.group.visible)) {
      this.lastCycle = cycle;
      this.clearFlights();
      this.fLife.fill(0);
      for (const sc of this.scorches) sc.t = Infinity;
    }
    this.group.visible = visible;
    if (!visible) return;
    const target = phase === 'open' ? 1 : phase === 'warning' ? 0.6 : 0.1;
    this.level += (target - this.level) * (1 - Math.exp(-dt * 1.2));
    const lv = this.level;

    // Smoke plume: puffs rise from the crater, swell and drift on the wind; thicker and glowing near the top.
    this.smoke.mesh.count = 0;
    this.smokePhase = (this.smokePhase + dt * (0.05 + lv * 0.08)) % 1;
    camera.getWorldQuaternion(this.q);
    // Draw the high, cool puffs first, then the glowing underside.
    const start = SMOKE - 1 - Math.floor(this.smokePhase * SMOKE);
    for (let n = 0; n < SMOKE; n++) {
      const i = (start - n + SMOKE) % SMOKE;
      if (((i * 7) % SMOKE) / SMOKE >= (0.2 + lv * 0.8) * this.density) continue;
      const k = (this.smokePhase + i / SMOKE) % 1;
      const y = CRATER_TOP.y + k * (14 + lv * 18);
      this.p.set(Math.sin(i * 2.3) * 1.6 + k * k * 14, y, Math.cos(i * 1.7) * 1.6 + k * 4);
      this.s.setScalar(5 + k * (10 + lv * 9));
      const opacity = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (0.35 + lv * 0.5);
      // Dark ash high up, a hot orange underside near the vent while it rumbles.
      this.col.setHex(0x8a7a72).lerp(this.rockMat.color, Math.max(0, 1 - k * 2.2) * lv);
      this.smoke.add(this.m.compose(this.p, this.q, this.s), opacity, this.col);
    }
    this.smoke.upload();
    this.light.intensity = lv > 0.2 ? (lv - 0.1) * (150 + Math.sin(time * 9) * 35) : 0;

    if (phase === 'warning' && Math.random() < dt * 4) {
      this.fx.burst(CRATER_TOP.x + (Math.random() - 0.5) * 3, CRATER_TOP.y, CRATER_TOP.z + (Math.random() - 0.5) * 3, 0xffa13a, 3, 4, 0.2, 0.9);
    }

    // Fountain.
    const open = phase === 'open';
    let live = 0;
    for (let i = 0; i < FOUNTAIN; i++) {
      if (this.fLife[i]! <= 0) {
        if (open && i < FOUNTAIN * this.density && Math.random() < dt * 30) {
          const a = Math.random() * Math.PI * 2;
          const sp = 1 + Math.random() * 5;
          this.fp[i * 3] = CRATER_TOP.x;
          this.fp[i * 3 + 1] = CRATER_TOP.y;
          this.fp[i * 3 + 2] = CRATER_TOP.z;
          this.fv[i * 3] = Math.cos(a) * sp;
          this.fv[i * 3 + 1] = 15 + Math.random() * 11;
          this.fv[i * 3 + 2] = Math.sin(a) * sp;
          this.fLife[i] = 1.4 + Math.random() * 0.8;
        } else continue;
      }
      this.fLife[i]! -= dt;
      this.fv[i * 3 + 1]! -= GRAVITY * dt;
      this.fp[i * 3]! += this.fv[i * 3]! * dt;
      this.fp[i * 3 + 1]! += this.fv[i * 3 + 1]! * dt;
      this.fp[i * 3 + 2]! += this.fv[i * 3 + 2]! * dt;
      if (this.fp[i * 3 + 1]! < CRATER_TOP.y - 1) this.fLife[i] = 0;
      if (this.fLife[i]! <= 0) continue;
      // Stretch hot jets along their arc, cool to red and taper at the tips.
      const rise = this.fv[i * 3 + 1]!;
      const sz = (0.62 + (i % 5) * 0.15) * Math.min(1, this.fLife[i]! * 3);
      this.q.setFromAxisAngle(UP, i + time * 1.7);
      this.s.set(sz, sz * (1 + Math.abs(rise) * 0.12), sz);
      this.m.compose(this.p.fromArray(this.fp, i * 3), this.q, this.s);
      this.fountain.setColorAt(live, this.col.setHex(0xff4925).lerp(this.coreMat.color, Math.max(0, rise / 26)));
      this.fountain.setMatrixAt(live++, this.m);
    }
    this.fountain.count = live;
    this.fountain.visible = live > 0;
    if (live) {
      this.fountain.instanceMatrix.needsUpdate = true;
      this.fountain.instanceColor!.needsUpdate = true;
      this.fountainMat.color.setScalar(1.65 + Math.sin(time * 14) * 0.25);
    }

    // Lava rain.
    if (open) {
      if (this.prevElapsed !== null) {
        if (Math.abs(elapsedOpenMs - this.prevElapsed) > 2500) this.clearFlights();
        else elapsedOpenMs = Math.max(this.prevElapsed, elapsedOpenMs);
      }
      for (const d of newDrops(cycle, this.prevElapsed, elapsedOpenMs)) this.startFlight(d);
      this.prevElapsed = elapsedOpenMs;
    } else this.prevElapsed = null;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]!;
      const t = flightProgress(f.drop, elapsedOpenMs);
      if (!open || t >= 1) {
        f.mesh.visible = false;
        this.flights.splice(i, 1);
        this.freeFlights.push(f);
        if (open && t >= 1) this.land(f.drop);
        continue;
      }
      const y = CRATER_TOP.y * (1 - t) + 0.5 * t + 30 * t * (1 - t);
      f.mesh.position.set(CRATER_TOP.x + (f.drop.x - CRATER_TOP.x) * t, y, CRATER_TOP.z + (f.drop.z - CRATER_TOP.z) * t);
      f.mesh.rotation.set(time * 4 + f.drop.i, time * 3, 0);
      const sc = 0.8 + (f.drop.i % 5) * 0.12;
      f.mesh.scale.setScalar(sc);
      f.trail += dt;
      if (f.trail > 0.07) {
        f.trail = 0;
        this.fx.burst(f.mesh.position.x, f.mesh.position.y, f.mesh.position.z, 0xffa13a, 1, 0.5, 0.2, 0.5);
      }
    }
    // Scorch marks and splash rings.
    this.marks.mesh.count = this.rings.mesh.count = 0;
    for (const sc of this.scorches) {
      if (sc.t > SCORCH_S) continue;
      sc.t += dt;
      if (sc.t > SCORCH_S) continue;
      this.marks.add(this.m.makeTranslation(sc.x, 0.05, sc.z), 0.55 * Math.min(1, (SCORCH_S - sc.t) / 2.5));
      const rk = Math.min(1, sc.t / 0.5);
      if (rk < 1) {
        const radius = 0.6 + rk * 2.4;
        this.rings.add(this.m.makeScale(radius, 1, radius).setPosition(sc.x, 0.07, sc.z), (1 - rk) * 0.9);
      }
    }
    this.marks.upload();
    this.rings.upload();
  }

  dispose(): void {
    this.group.removeFromParent();
    this.glowTex.dispose();
    this.smoke.dispose();
    this.fountain.dispose();
    this.fountain.geometry.dispose();
    this.rockGeo.dispose();
    this.rockMat.dispose();
    this.coreMat.dispose();
    this.fountainMat.dispose();
    this.marks.dispose();
    this.rings.dispose();
    this.light.dispose();
  }
}
