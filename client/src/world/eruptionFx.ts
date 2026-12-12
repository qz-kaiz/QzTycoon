import * as THREE from 'three';
import { LAVA_RAIN_FALL_MS, type EruptionPhase, type LavaDrop } from '@qztycoon/shared';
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
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  t: number;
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
  private readonly smoke: THREE.Sprite[] = [];
  private readonly smokeMats: THREE.SpriteMaterial[] = [];
  private readonly smokeLife = new Float32Array(SMOKE);
  private readonly glowTex = glowTexture();
  private readonly fountain: THREE.InstancedMesh;
  private readonly fv = new Float32Array(FOUNTAIN * 3);
  private readonly fp = new Float32Array(FOUNTAIN * 3);
  private readonly fLife = new Float32Array(FOUNTAIN);
  private readonly flights: Flight[] = [];
  private readonly freeFlights: Flight[] = [];
  private readonly scorches: Scorch[] = [];
  private nextScorch = 0;
  private readonly light = new THREE.PointLight(0xff5a1a, 0, 70, 1.4);
  private level = 0;
  private prevElapsed: number | null = null;
  private lastCycle = -1;
  private readonly rockGeo = new THREE.IcosahedronGeometry(0.7, 0);
  private readonly rockMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  private readonly coreMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private readonly fountainMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
  private readonly scorchGeo = new THREE.CircleGeometry(1.5, 12);
  private readonly ringGeo = new THREE.RingGeometry(0.7, 1, 18);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly col = new THREE.Color();

  constructor(private readonly fx: Fx) {
    for (let i = 0; i < SMOKE; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: 0x6e625c, transparent: true, depthWrite: false, opacity: 0 });
      const sp = new THREE.Sprite(mat);
      this.smokeLife[i] = i / SMOKE;
      sp.visible = false;
      this.smoke.push(sp);
      this.smokeMats.push(mat);
      this.group.add(sp);
    }
    this.fountain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), this.fountainMat, FOUNTAIN);
    this.fountain.frustumCulled = false;
    this.fountain.count = 0;
    this.group.add(this.fountain);
    this.light.position.set(CRATER_TOP.x, CRATER_TOP.y + 3, CRATER_TOP.z);
    this.group.add(this.light);
    for (let i = 0; i < SCORCH; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x120a08, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(this.scorchGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(this.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.group.add(mesh, ring);
      this.scorches.push({ mesh, mat, ring, ringMat, t: 99 });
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
    sc.mesh.position.set(d.x, 0.05 + (this.nextScorch % 3) * 0.004, d.z);
    sc.ring.position.set(d.x, 0.07, d.z);
    sc.mesh.visible = sc.ring.visible = true;
    this.onLand?.(d);
  }

  /** `elapsedOpenMs`: ms since the crater opened (only meaningful in the open phase). */
  update(dt: number, time: number, phase: EruptionPhase, cycle: number, elapsedOpenMs: number, visible: boolean): void {
    this.group.visible = visible;
    if (!visible) {
      this.prevElapsed = null;
      return;
    }
    const target = phase === 'open' ? 1 : phase === 'warning' ? 0.6 : 0.1;
    this.level += (target - this.level) * (1 - Math.exp(-dt * 1.2));
    const lv = this.level;

    // Smoke plume: puffs rise from the crater, swell and drift on the wind; thicker and glowing near the top.
    for (let i = 0; i < SMOKE; i++) {
      const sp = this.smoke[i]!;
      this.smokeLife[i]! += dt * (0.05 + lv * 0.08);
      if (this.smokeLife[i]! >= 1) this.smokeLife[i]! -= 1;
      const k = this.smokeLife[i]!;
      const on = ((i * 7) % SMOKE) / SMOKE < (0.2 + lv * 0.8) * this.density;
      sp.visible = on;
      if (!on) continue;
      const y = CRATER_TOP.y + k * (14 + lv * 18);
      sp.position.set(CRATER_TOP.x + Math.sin(i * 2.3) * 1.6 + k * k * 14, y, CRATER_TOP.z + Math.cos(i * 1.7) * 1.6 + k * 4);
      sp.scale.setScalar(5 + k * (10 + lv * 9));
      const mat = this.smokeMats[i]!;
      mat.opacity = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (0.35 + lv * 0.5);
      // Dark ash high up, a hot orange underside near the vent while it rumbles.
      this.col.setHex(0x8a7a72).lerp(this.rockMat.color, Math.max(0, 1 - k * 2.2) * lv);
      mat.color.copy(this.col);
    }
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
    if (cycle !== this.lastCycle) {
      this.lastCycle = cycle;
      this.prevElapsed = null;
    }
    if (open) {
      if (this.prevElapsed !== null && Math.abs(elapsedOpenMs - this.prevElapsed) > 2500) this.prevElapsed = null;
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
    void LAVA_RAIN_FALL_MS;

    // Scorch marks and splash rings.
    for (const sc of this.scorches) {
      if (sc.t > SCORCH_S) continue;
      sc.t += dt;
      if (sc.t > SCORCH_S) {
        sc.mesh.visible = sc.ring.visible = false;
        continue;
      }
      sc.mat.opacity = 0.55 * Math.min(1, (SCORCH_S - sc.t) / 2.5);
      const rk = Math.min(1, sc.t / 0.5);
      sc.ring.visible = rk < 1;
      sc.ring.scale.setScalar(0.6 + rk * 2.4);
      sc.ringMat.opacity = (1 - rk) * 0.9;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.glowTex.dispose();
    for (const m of this.smokeMats) m.dispose();
    this.fountain.dispose();
    this.fountain.geometry.dispose();
    this.rockGeo.dispose();
    this.rockMat.dispose();
    this.coreMat.dispose();
    this.fountainMat.dispose();
    this.scorchGeo.dispose();
    this.ringGeo.dispose();
    for (const s of this.scorches) {
      s.mat.dispose();
      s.ringMat.dispose();
    }
    this.light.dispose();
  }
}
