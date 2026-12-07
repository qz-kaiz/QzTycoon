import * as THREE from 'three';
import { ORES, ROCK_COUNT, rockLayout, type OreId, type RockStateShape } from '@qztycoon/shared';
import type { Circle } from '../logic/econ';
import { inViewerRegion } from '../logic/world';
import type { Fx } from './Fx';

const CRYSTALS_PER_ROCK = 3;
type CrystalKind = 'gem' | 'chunk' | 'glow';
interface OreLook {
  /** Boulder body colour: the mine ores sit in dark glassy rock. */
  base: number;
  /** How much of the ore colour bleeds into the boulder. */
  mix: number;
  size: number;
  crystal: CrystalKind;
  /** Scale of the crystals. */
  k: number;
}
const LOOKS: Partial<Record<OreId, OreLook>> = {
  obsidian: { base: 0x2a2036, mix: 0.1, size: 1.5, crystal: 'gem', k: 1 },
  ruby: { base: 0x4a2c34, mix: 0.1, size: 1.6, crystal: 'gem', k: 1 },
  gold: { base: 0x8b857f, mix: 0.18, size: 1.55, crystal: 'gem', k: 1 },
  iron: { base: 0x8b857f, mix: 0.18, size: 1.45, crystal: 'gem', k: 1 },
  // Jungle Isle: emerald gem crystals, bright metallic silver, softly glowing blue mythril, amber with a fossil.
  emerald: { base: 0x4a6a58, mix: 0.12, size: 1.55, crystal: 'gem', k: 1.15 },
  silver: { base: 0x8a919c, mix: 0.1, size: 1.5, crystal: 'chunk', k: 1.05 },
  mythril: { base: 0x2c4764, mix: 0.1, size: 1.6, crystal: 'glow', k: 1.05 },
  amber: { base: 0x6a4a1c, mix: 0.08, size: 1.65, crystal: 'glow', k: 1.2 },
  // Swamp Isle: dark riveted bogsteel, pale glowing moonstone, dazzling sunstone.
  bogsteel: { base: 0x363e33, mix: 0.1, size: 1.6, crystal: 'chunk', k: 1 },
  moonstone: { base: 0x46506e, mix: 0.08, size: 1.65, crystal: 'glow', k: 1.1 },
  sunstone: { base: 0x6a4a20, mix: 0.06, size: 1.8, crystal: 'glow', k: 1.35 },
  // Crater Depths: big glowing red-orange crystals that pulse.
  magma_core: { base: 0x2a1410, mix: 0.12, size: 2.1, crystal: 'glow', k: 1.7 },
};
const DEFAULT_LOOK: OreLook = { base: 0x8b857f, mix: 0.18, size: 1.35, crystal: 'gem', k: 1 };
const lookOf = (ore: OreId): OreLook => LOOKS[ore] ?? DEFAULT_LOOK;
function baseColor(ore: OreId): number {
  return lookOf(ore).base;
}
const FOSSIL = 0x2a1708;
const DARK = new THREE.Color();
const SHRINK_S = 0.25;
const GROW_S = 0.5;
const BAR_W = 1.3;

interface RockSlot {
  ore: OreId;
  region: string;
  x: number;
  z: number;
  yaw: number;
  size: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** 0..1 visual scale; eases to 1 when alive and to 0 when broken. */
  vis: number;
  shake: number;
  reject: number;
  dirty: boolean;
}

/** Chunky boulders with ore crystals between the volcano and the plots. Two InstancedMeshes draw them all. */
export class RockField {
  readonly group = new THREE.Group();
  /** Collision circles (updated as rocks break and regrow). */
  readonly circles: Circle[] = [];
  private readonly slots: RockSlot[] = [];
  private readonly boulders: THREE.InstancedMesh;
  private readonly crystals: THREE.InstancedMesh;
  private readonly chunks: THREE.InstancedMesh;
  private readonly glows: THREE.InstancedMesh;
  private region = 'volcano';
  private clock = 0;
  private readonly barBg: THREE.Sprite[] = [];
  private readonly barFg: THREE.Sprite[] = [];
  private readonly barMats: THREE.SpriteMaterial[] = [];
  private readonly boulderGeo = new THREE.IcosahedronGeometry(1, 0);
  private readonly crystalGeo = new THREE.OctahedronGeometry(0.4, 0);
  private readonly mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
  private readonly crystalMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.35, metalness: 0.2, emissive: 0x444444 });
  private readonly chunkGeo = new THREE.DodecahedronGeometry(0.42, 0);
  private readonly chunkMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.28, metalness: 0.45, emissive: 0x363c44 });
  /** Glowing crystals: the emissive light takes the instance colour, so each ore glows in its own colour. */
  private readonly glowMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.9, color: 0xffffff });
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private readonly hitBox = new THREE.Raycaster();
  private readonly crystalOffsets: { x: number; y: number; z: number; tilt: number; s: number }[][] = [];

  constructor(private readonly fx: Fx) {
    this.boulders = new THREE.InstancedMesh(this.boulderGeo, this.mat, ROCK_COUNT);
    this.crystals = new THREE.InstancedMesh(this.crystalGeo, this.crystalMat, ROCK_COUNT * CRYSTALS_PER_ROCK);
    this.chunks = new THREE.InstancedMesh(this.chunkGeo, this.chunkMat, ROCK_COUNT * CRYSTALS_PER_ROCK);
    this.glows = new THREE.InstancedMesh(this.crystalGeo, this.glowMat, ROCK_COUNT * CRYSTALS_PER_ROCK);
    this.glowMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
    };
    this.boulders.castShadow = this.crystals.castShadow = this.chunks.castShadow = this.glows.castShadow = true;
    for (const mesh of [this.chunks, this.glows]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let k = 0; k < mesh.count; k++) {
        this.m.makeScale(0, 0, 0);
        mesh.setMatrixAt(k, this.m);
        mesh.setColorAt(k, this.col.setHex(0xffffff));
      }
    }
    this.boulders.receiveShadow = true;
    this.boulders.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crystals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boulders.frustumCulled = this.crystals.frustumCulled = false;

    for (let i = 0; i < ROCK_COUNT; i++) {
      const l = rockLayout(i);
      const rnd = mulberry(i * 977 + 13);
      const size = lookOf(l.ore).size;
      this.slots.push({
        ore: l.ore,
        region: l.region,
        x: l.x,
        z: l.z,
        yaw: rnd() * Math.PI * 2,
        size,
        hp: ORES[l.ore].rockHp,
        maxHp: ORES[l.ore].rockHp,
        alive: true,
        vis: 1,
        shake: 0,
        reject: 0,
        dirty: true,
      });
      this.circles.push({ x: l.x, z: l.z, solid: inViewerRegion(l.region, this.region) });
      const offs: { x: number; y: number; z: number; tilt: number; s: number }[] = [];
      for (let k = 0; k < CRYSTALS_PER_ROCK; k++) {
        const a = rnd() * Math.PI * 2 + k * 2.1;
        const r = 0.35 + rnd() * 0.35;
        offs.push({ x: Math.cos(a) * r * size, y: 0.55 + rnd() * 0.5, z: Math.sin(a) * r * size, tilt: (rnd() - 0.5) * 0.7, s: 0.8 + rnd() * 0.7 });
      }
      this.crystalOffsets.push(offs);
      const look = lookOf(l.ore);
      const base = this.col.setHex(look.base).lerp(DARK.setHex(ORES[l.ore].color), look.mix);
      this.boulders.setColorAt(i, base);
      for (let k = 0; k < CRYSTALS_PER_ROCK; k++) {
        const c = this.crystalColor(l.ore, k);
        this.crystalMesh(l.ore, k).setColorAt(i * CRYSTALS_PER_ROCK + k, c);
      }

      // Health bar sprites (hidden until the rock is damaged).
      const bgM = new THREE.SpriteMaterial({ color: 0x2b2024, transparent: true, depthTest: false });
      const fgM = new THREE.SpriteMaterial({ color: 0x7be07b, transparent: true, depthTest: false });
      this.barMats.push(bgM, fgM);
      const bg = new THREE.Sprite(bgM);
      const fg = new THREE.Sprite(fgM);
      bg.scale.set(BAR_W + 0.14, 0.26, 1);
      fg.center.set(0, 0.5);
      fg.renderOrder = 6;
      bg.renderOrder = 5;
      bg.position.set(l.x, size * 1.5 + 0.9, l.z);
      fg.position.set(l.x - BAR_W / 2, size * 1.5 + 0.9, l.z);
      bg.visible = fg.visible = false;
      this.group.add(bg, fg);
      this.barBg.push(bg);
      this.barFg.push(fg);
    }
    this.group.add(this.boulders, this.crystals, this.chunks, this.glows);
    for (let i = 0; i < ROCK_COUNT; i++) this.barVisible(i);
  }

  private crystalMesh(ore: OreId, k: number): THREE.InstancedMesh {
    const kind = lookOf(ore).crystal;
    // Amber carries a dark fossil in its heart.
    if (ore === 'amber' && k === 2) return this.chunks;
    return kind === 'glow' ? this.glows : kind === 'chunk' ? this.chunks : this.crystals;
  }

  private crystalColor(ore: OreId, k: number): THREE.Color {
    if (ore === 'amber' && k === 2) return this.col.setHex(FOSSIL);
    this.col.setHex(ORES[ore].color);
    // Glowing crystals read brighter and a touch paler than the ore swatch.
    // Magma Core stays a deep red-orange (the pulsing emissive does the glowing).
    if (ore === 'magma_core') return this.col.setHex(0xe03d00);
    if (lookOf(ore).crystal === 'glow') this.col.lerp(WHITEISH, ore === 'sunstone' ? 0.1 : 0.22);
    return this.col;
  }

  /** Only rocks of the viewer's region are shown (and their bars). */
  setRegion(region: string): void {
    this.region = region;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      s.dirty = true;
      this.circles[i]!.solid = s.alive && inViewerRegion(s.region, region);
      this.barVisible(i);
    }
  }

  private barVisible(i: number): void {
    const s = this.slots[i]!;
    const on = s.alive && inViewerRegion(s.region, this.region) && s.hp < s.maxHp;
    this.barBg[i]!.visible = this.barFg[i]!.visible = on;
  }

  /** Apply server state for one rock. */
  setRock(r: RockStateShape): void {
    const s = this.slots[r.index];
    if (!s) return;
    if (s.alive && !r.alive) {
      // Broke (the MINED message normally gets here first; this covers other players' hits).
      this.puff(s);
    }
    s.hp = r.hp;
    s.alive = r.alive;
    this.circles[r.index]!.solid = r.alive && inViewerRegion(s.region, this.region);
    s.dirty = true;
    this.barVisible(r.index);
    if (r.alive) this.updateBar(r.index);
  }

  private updateBar(i: number): void {
    const s = this.slots[i]!;
    const k = Math.max(0, Math.min(1, s.hp / s.maxHp));
    this.barFg[i]!.scale.set(Math.max(0.001, BAR_W * k), 0.16, 1);
    (this.barFg[i]!.material as THREE.SpriteMaterial).color.setHex(k > 0.5 ? 0x7be07b : k > 0.25 ? 0xffc83d : 0xee4266);
  }

  private puff(s: RockSlot): void {
    this.fx.burst(s.x, 0.9, s.z, 0xd8d0c8, 10, 1.4, 0.6, 0.8, 1.4);
    this.fx.burst(s.x, 1.0, s.z, ORES[s.ore].color, 10, 4, 0.22, 0.8);
  }

  /** Our own swing landed: shake the rock and throw chips. */
  hit(index: number, broke: boolean): void {
    const s = this.slots[index];
    if (!s || !inViewerRegion(s.region, this.region)) return;
    s.shake = 0.3;
    this.fx.burst(s.x, 1.1, s.z, ORES[s.ore].color, 6, 3.5, 0.16, 0.6);
    this.fx.burst(s.x, 1.0, s.z, 0x9a948c, 4, 3, 0.14, 0.5);
    if (broke) this.puff(s);
  }

  /** The pickaxe was too weak: shake sideways and flash red. */
  rejectHit(index: number): void {
    const s = this.slots[index];
    if (s) s.reject = 0.45;
  }

  position(index: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.slots[index]!;
    return out.set(s.x, s.size * 1.2, s.z);
  }

  /** Index of the rock under a ray, or -1. */
  pick(ray: THREE.Ray): number {
    this.hitBox.ray.copy(ray);
    const hit = this.hitBox.intersectObject(this.boulders, false)[0];
    const id = hit?.instanceId;
    if (id === undefined || !this.slots[id]!.alive || !inViewerRegion(this.slots[id]!.region, this.region)) return -1;
    return id;
  }

  isAlive(index: number): boolean {
    return this.slots[index]?.alive ?? false;
  }

  /** Horizontal distance from (x, z) to a rock. */
  distanceTo(index: number, x: number, z: number): number {
    const s = this.slots[index]!;
    return Math.hypot(s.x - x, s.z - z);
  }

  update(dt: number, camera: THREE.Camera): void {
    let moved = false;
    this.clock += dt;
    this.glowMat.emissiveIntensity = 0.85 + Math.sin(this.clock * 2.2) * 0.25;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      const target = s.alive ? 1 : 0;
      const rate = s.alive ? 1 / GROW_S : 1 / SHRINK_S;
      if (s.vis !== target) {
        s.vis = s.vis < target ? Math.min(target, s.vis + dt * rate) : Math.max(target, s.vis - dt * rate);
        s.dirty = true;
      }
      if (s.shake > 0) {
        s.shake = Math.max(0, s.shake - dt);
        s.dirty = true;
      }
      if (s.reject > 0) {
        s.reject = Math.max(0, s.reject - dt);
        s.dirty = true;
      }
      if (this.barBg[i]!.visible) {
        // Keep bars readable: sprites already face the camera, nothing else to do.
      }
      if (!s.dirty) continue;
      s.dirty = s.shake > 0 || s.reject > 0 || s.vis !== target;
      moved = true;
      this.write(i, s);
    }
    if (moved) {
      this.boulders.instanceMatrix.needsUpdate = true;
      this.crystals.instanceMatrix.needsUpdate = true;
      this.chunks.instanceMatrix.needsUpdate = true;
      this.glows.instanceMatrix.needsUpdate = true;
      if (this.boulders.instanceColor) this.boulders.instanceColor.needsUpdate = true;
    }
    void camera;
  }

  private write(i: number, s: RockSlot): void {
    // Ease with a little overshoot when growing back.
    const v = s.alive ? 1 + 2.2 * Math.pow(s.vis - 1, 3) + 1.2 * Math.pow(s.vis - 1, 2) : s.vis * s.vis;
    // Rocks of other regions are not drawn at all.
    const k = inViewerRegion(s.region, this.region) ? Math.max(0, v) : 0;
    const shakeX = s.shake > 0 ? Math.sin(s.shake * 70) * 0.12 * (s.shake / 0.3) : 0;
    const rejectX = s.reject > 0 ? Math.sin(s.reject * 55) * 0.2 * (s.reject / 0.45) : 0;
    const x = s.x + shakeX + rejectX;
    // Damaged rocks sit a bit lower and squashed.
    const dmg = 1 - Math.max(0, s.hp) / s.maxHp;
    const sy = (1 - dmg * 0.18) * 0.82;
    this.q.setFromEuler(this.e.set(0, s.yaw, 0));
    this.p.set(x, s.size * 0.55 * k * (1 - dmg * 0.1), s.z);
    this.s.set(s.size * 1.1 * k, s.size * sy * k, s.size * 1.0 * k);
    this.m.compose(this.p, this.q, this.s);
    this.boulders.setMatrixAt(i, this.m);
    // Tint: red while rejected.
    const base = this.col.setHex(baseColor(s.ore)).lerp(CRACK, dmg * 0.45);
    if (s.reject > 0) base.lerp(RED, s.reject / 0.45);
    this.boulders.setColorAt(i, base);
    const offs = this.crystalOffsets[i]!;
    for (let c = 0; c < CRYSTALS_PER_ROCK; c++) {
      const o = offs[c]!;
      this.q.setFromEuler(this.e.set(o.tilt, s.yaw + c, o.tilt * 0.6));
      this.p.set(x + o.x * k, o.y * s.size * 0.75 * k, s.z + o.z * k);
      const look = lookOf(s.ore);
      const fossil = s.ore === 'amber' && c === 2;
      const cs = o.s * s.size * 0.8 * k * look.k * (fossil ? 0.55 : 1);
      this.s.set(cs, cs * (fossil ? 0.7 : 1.5), cs);
      if (fossil) this.p.y = s.size * 0.7 * k;
      this.m.compose(this.p, this.q, this.s);
      this.crystalMesh(s.ore, c).setMatrixAt(i * CRYSTALS_PER_ROCK + c, this.m);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.boulders.dispose();
    this.crystals.dispose();
    this.chunks.dispose();
    this.glows.dispose();
    this.chunkGeo.dispose();
    this.chunkMat.dispose();
    this.glowMat.dispose();
    this.boulderGeo.dispose();
    this.crystalGeo.dispose();
    this.mat.dispose();
    this.crystalMat.dispose();
    for (const m of this.barMats) m.dispose();
  }
}

const CRACK = new THREE.Color(0x4a403a);
const WHITEISH = new THREE.Color(0xffffff);
const RED = new THREE.Color(0xff3a3a);

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
