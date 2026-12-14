import * as THREE from 'three';
import { DINO_BY_ID, DINOS, MOBS, REGIONS, isMobKind, isRegionId, wildDinoDef, type MobDef, type MobKind, type MonsterKind } from '@qztycoon/shared';
import { hpColor, visibleInRegion, type HitCandidate } from '../logic/combat';
import type { MobTrack } from '../net/NetClient';
import type { Pose } from '../net/interpolation';
import { ball, block, mat } from './blocks';
import { DinoRig } from '../entities/dino/DinoModel';
import { BLACK, DEATH_COLOR, WHITE, addEyes, buildAmberGolem, buildBeetle, buildCreeper, buildLurker, buildMudTitan, buildWisp, ownMat, type Model } from './monsterModels';
import { wildLabel } from '../logic/world';
import type { Fx } from './Fx';
import { bakeStatic, type Baked } from './bake';
import { isFar, lod, lodD2 } from '../logic/lod';

function buildSlime(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const jelly = ownMat(mats, 0xff6a1f, 0.7);
  const core = ownMat(mats, 0xffc247, 1.0);
  body.add(block(1.7, 1.25, 1.7, jelly, 0, 0.62, 0, 0.4));
  body.add(block(1.1, 0.7, 1.1, core, 0, 0.55, 0, 0.3));
  body.add(block(0.9, 0.35, 0.9, jelly, 0, 1.38, 0, 0.2));
  addEyes(body, 0.38, 0.85, 0.82, 0.34, mat(0x5a1608));
  // A small angry mouth.
  body.add(block(0.5, 0.12, 0.1, BLACK, 0, 0.45, 0.86, 0.04));
  root.add(body);
  return {
    root,
    mats,
    height: 1.9,
    animate(walk, attack, _time, phase) {
      // Squash and stretch: hop while chasing, jiggle at rest, lunge on attack.
      const hop = Math.abs(Math.sin(phase * 0.5)) * walk;
      const jig = Math.sin(_time * 3) * 0.04 * (1 - walk);
      let sy = 1 + hop * 0.25 + jig - Math.sin(phase * 0.5 + 1.2) * 0.08 * walk;
      let sx = 1 / Math.sqrt(sy);
      body.position.y = hop * 0.9;
      body.position.z = attack > 0 ? Math.sin(attack * Math.PI) * 0.7 : 0;
      if (attack > 0) {
        sy *= 1 - Math.sin(attack * Math.PI) * 0.25;
        sx *= 1 + Math.sin(attack * Math.PI) * 0.2;
      }
      body.scale.set(sx, sy, sx);
    },
  };
}

function buildBat(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const fur = ownMat(mats, 0x5a3a78);
  const wingM = ownMat(mats, 0x7b4f9e);
  const eye = ownMat(mats, 0xff3b3b, 1.2);
  const body = new THREE.Group();
  body.add(block(0.9, 0.8, 0.8, fur, 0, 0, 0, 0.25));
  body.add(block(0.4, 0.4, 0.4, fur, -0.28, 0.55, 0, 0.1));
  body.add(block(0.4, 0.4, 0.4, fur, 0.28, 0.55, 0, 0.1));
  for (const s of [-1, 1]) {
    body.add(block(0.26, 0.28, 0.2, eye, s * 0.22, 0.12, 0.38, 0.06));
    body.add(block(0.4, 0.1, 0.2, BLACK, s * 0.22, 0.34, 0.38, 0.03)).rotation.z = 0;
  }
  body.add(block(0.2, 0.2, 0.1, WHITE, -0.12, -0.2, 0.4, 0.03));
  body.add(block(0.2, 0.2, 0.1, WHITE, 0.12, -0.2, 0.4, 0.03));
  const wings: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(s * 0.45, 0.1, 0);
    w.add(block(1.3, 0.12, 0.8, wingM, s * 0.65, 0, 0, 0.05));
    w.add(block(0.7, 0.1, 0.55, wingM, s * 1.55, -0.1, 0.05, 0.04));
    body.add(w);
    wings.push(w);
  }
  root.add(body);
  return {
    root,
    mats,
    height: 2.6,
    animate(walk, attack, time) {
      const flap = Math.sin(time * (14 + walk * 6)) * 0.7;
      wings[0]!.rotation.z = flap;
      wings[1]!.rotation.z = -flap;
      body.position.y = 1.5 + Math.sin(time * 2.6) * 0.18;
      body.position.z = attack > 0 ? Math.sin(attack * Math.PI) * 0.8 : 0;
      body.rotation.x = 0.15 * walk + (attack > 0 ? Math.sin(attack * Math.PI) * 0.5 : 0);
    },
  };
}

function buildGolem(): Model {
  const mats: THREE.MeshStandardMaterial[] = [];
  const root = new THREE.Group();
  const rock = ownMat(mats, 0x4a3d52);
  const rockLight = ownMat(mats, 0x65536f);
  const lava = ownMat(mats, 0xff6a1f, 1.3);
  const body = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 3.1;
  torso.add(block(3.8, 3.2, 2.6, rock, 0, 0.6, 0, 0.35));
  torso.add(block(4.4, 1.0, 3.0, rockLight, 0, 2.0, 0, 0.3));
  // Glowing cracks across the chest and back.
  for (const [x, y, w, h] of [
    [-0.7, 0.9, 0.18, 1.8],
    [0.8, 0.4, 0.18, 1.5],
    [0, 1.7, 1.6, 0.16],
    [-1.2, 0.1, 1.0, 0.16],
  ] as const) {
    torso.add(block(w, h, 0.1, lava, x, y, 1.33, 0.03));
    torso.add(block(w, h, 0.1, lava, x, y, -1.33, 0.03));
  }
  torso.add(block(1.5, 1.2, 0.2, lava, 0, 0.2, 1.3, 0.1));
  // Head with glowing eyes.
  torso.add(block(1.7, 1.4, 1.5, rockLight, 0, 3.0, 0.2, 0.25));
  for (const s of [-1, 1]) {
    torso.add(block(0.5, 0.35, 0.2, lava, s * 0.45, 3.05, 1.0, 0.08));
    const brow = block(0.8, 0.22, 0.3, rock, s * 0.45, 3.4, 1.0, 0.06);
    brow.rotation.z = -s * 0.45;
    torso.add(brow);
  }
  torso.add(block(0.9, 0.2, 0.15, BLACK, 0, 2.55, 1.0, 0.05));
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 2.5, 1.7, 0);
    arm.add(block(1.2, 3.0, 1.3, rock, 0, -1.2, 0, 0.3));
    arm.add(block(1.7, 1.5, 1.7, rockLight, 0, -3.0, 0, 0.3));
    arm.add(block(1.2, 0.2, 1.2, lava, 0, -2.2, 0, 0.05));
    torso.add(arm);
    arms.push(arm);
  }
  body.add(torso);
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 1.0, 3.0, 0);
    leg.add(block(1.5, 3.0, 1.6, rock, 0, -1.5, 0, 0.3));
    leg.add(block(1.8, 0.5, 2.1, rockLight, 0, -2.85, 0.2, 0.15));
    body.add(leg);
    legs.push(leg);
  }
  root.add(body);
  return {
    root,
    mats,
    height: 7.4,
    animate(walk, attack, time, phase) {
      const step = Math.sin(phase * 0.55);
      legs[0]!.rotation.x = step * 0.45 * walk;
      legs[1]!.rotation.x = -step * 0.45 * walk;
      body.position.y = Math.abs(step) * 0.28 * walk + Math.sin(time * 1.5) * 0.04;
      body.rotation.z = step * 0.05 * walk;
      // Slam: raise both arms, then smash down.
      let raise = 0;
      if (attack > 0) {
        const t = 1 - attack;
        raise = t < 0.5 ? (t / 0.5) * 2.6 : 2.6 - ((t - 0.5) / 0.5) * 3.2;
      }
      const swing = step * 0.4 * walk;
      arms[0]!.rotation.x = -raise + swing;
      arms[1]!.rotation.x = -raise - swing;
      torso.rotation.x = attack > 0 ? Math.max(0, Math.sin(attack * Math.PI)) * 0.2 : 0;
    },
  };
}

/** A wild dino: the Phase 3 dino rig of its species, animated from movement. */
function buildWild(species: string): Model {
  const def = DINO_BY_ID.get(species) ?? DINOS[0]!;
  const rig = new DinoRig(def, 1);
  const pose = { walk: 0, phase: 0, time: 0, look: NaN, hop: 0 };
  const root = new THREE.Group();
  root.add(rig.root);
  return {
    root,
    mats: [],
    height: rig.tagHeight,
    animate(walk, attack, time, phase, hop = 0) {
      const a = attack > 0 ? Math.sin(attack * Math.PI) : 0;
      rig.root.position.z = a * 0.7;
      pose.walk = walk;
      pose.phase = phase;
      pose.time = time;
      pose.hop = Math.max(hop, a * 0.35);
      rig.pose(pose);
    },
    dispose: () => rig.dispose(),
  };
}

const MONSTER_BUILDERS: Record<MonsterKind, () => Model> = {
  magma_slime: buildSlime,
  cave_bat: buildBat,
  lava_golem: buildGolem,
  crystal_beetle: buildBeetle,
  vine_creeper: buildCreeper,
  amber_golem: buildAmberGolem,
  bog_lurker: buildLurker,
  will_o_wisp: buildWisp,
  mud_titan: buildMudTitan,
};

function buildModel(kind: MobKind, species: string): Model {
  return kind === 'wild_dino' ? buildWild(species) : MONSTER_BUILDERS[kind]();
}

/** Stats of a mob: the monster table, or the wild species on this island. */
function defFor(t: MobTrack): MobDef {
  if (t.kind === 'wild_dino') {
    const island = isRegionId(t.region) ? REGIONS[t.region].island : 'volcano';
    return wildDinoDef(t.species, island);
  }
  return MOBS[t.kind as MobKind];
}

const BAR_W = 1.5;

class MobActor {
  readonly root = new THREE.Group();
  model: Model;
  def: MobDef;
  species: string;
  readonly pose: Pose = { x: 0, y: 0, z: 0, rotY: 0 };
  readonly barBg: THREE.Sprite;
  readonly barFg: THREE.Sprite;
  readonly barMats: THREE.SpriteMaterial[];
  hasPose = false;
  lastX = NaN;
  lastZ = NaN;
  speed = 0;
  walk = 0;
  phase = 0;
  attackT = 0;
  hitT = 0;
  popT = 1;
  /** Seconds the dead body shrinks away. */
  deathT = 0;
  wasAlive: boolean;
  yaw = 0;
  /** Seconds left of the taming celebration (hop, hearts, then the poof). */
  tameT = 0;
  hopT = 0;
  /** Far from the camera and calm: the model's pose merged into a few meshes (see bake.ts). */
  far = false;
  bake: Baked | null = null;
  constructor(readonly track: MobTrack) {
    this.def = defFor(track);
    this.species = track.species;
    this.model = buildModel(this.def.kind, track.species);
    this.root.add(this.model.root);
    const def = this.def;
    const bgM = new THREE.SpriteMaterial({ color: 0x2b2024, transparent: true, depthTest: false });
    const fgM = new THREE.SpriteMaterial({ color: 0x7be07b, transparent: true, depthTest: false });
    this.barMats = [bgM, fgM];
    this.barBg = new THREE.Sprite(bgM);
    this.barFg = new THREE.Sprite(fgM);
    const w = def.boss ? BAR_W * 2.2 : BAR_W;
    this.barBg.scale.set(w + 0.14, 0.26, 1);
    this.barFg.center.set(0, 0.5);
    this.barBg.renderOrder = 5;
    this.barFg.renderOrder = 6;
    this.barBg.position.y = this.barFg.position.y = this.model.height + 0.7;
    this.barFg.position.x = -w / 2;
    this.root.add(this.barBg, this.barFg);
    this.barBg.visible = this.barFg.visible = false;
    this.wasAlive = track.alive;
    this.root.visible = track.alive;
  }
  /** A wild spot got a new species: swap the model and stats. */
  rebuild(): void {
    this.model.root.removeFromParent();
    this.disposeModel();
    this.def = defFor(this.track);
    this.species = this.track.species;
    this.model = buildModel(this.def.kind, this.species);
    this.root.add(this.model.root);
    this.barBg.position.y = this.barFg.position.y = this.model.height + 0.7;
    this.popT = 0;
  }
  private disposeModel(): void {
    this.thaw();
    for (const m of this.model.mats) m.dispose();
    this.model.dispose?.();
  }
  thaw(): void {
    this.bake?.dispose();
    this.bake = null;
  }
  setBar(): void {
    const t = this.track;
    const frac = Math.max(0, Math.min(1, t.hp / Math.max(1, t.maxHp)));
    const w = this.def.boss ? BAR_W * 2.2 : BAR_W;
    // The boss gets a big bar on screen instead of a floating one.
    const show = t.alive && frac < 1 && !this.def.boss;
    this.barBg.visible = this.barFg.visible = show;
    this.barFg.scale.set(Math.max(0.001, w * frac), 0.16, 1);
    (this.barFg.material as THREE.SpriteMaterial).color.setHex(hpColor(frac));
  }
  dispose(): void {
    this.root.removeFromParent();
    this.disposeModel();
    for (const m of this.barMats) m.dispose();
  }
}

const _tmp: Pose = { x: 0, y: 0, z: 0, rotY: 0 };

/** Every mob in the mine: models, interpolation, animation, hit flashes, death poofs and HP bars. */
export interface WildInfo {
  id: string;
  x: number;
  z: number;
  top: number;
  hp: number;
  maxHp: number;
  text: string;
  color: number;
}

export class MobField {
  readonly group = new THREE.Group();
  private readonly actors = new Map<string, MobActor>();
  private region = 'volcano';

  constructor(private readonly fx: Fx) {}

  /** Add a mob or update its synced fields. */
  setMob(t: MobTrack): void {
    if (!isMobKind(t.kind)) return;
    let a = this.actors.get(t.id);
    if (!a) {
      a = new MobActor(t);
      this.actors.set(t.id, a);
      this.group.add(a.root);
    } else if (t.kind === 'wild_dino' && a.species !== t.species) a.rebuild();
    const was = a.wasAlive;
    a.wasAlive = t.alive;
    a.setBar();
    if (was && !t.alive) {
      // Death poof (a tamed wild dino hops and poofs from the taming celebration instead).
      if (a.tameT <= 0) {
        this.poof(a);
        a.deathT = 0.35;
      }
    } else if (!was && t.alive) {
      a.root.visible = true;
      a.popT = 0;
      a.deathT = 0;
    } else if (!t.alive && a.deathT <= 0) {
      a.root.visible = false;
    }
  }

  private poof(a: MobActor): void {
    const p = a.root.position;
    this.fx.burst(p.x, 1.0, p.z, 0xffffff, 12, 2.2, 0.5, 0.9, 1.6);
    this.fx.burst(p.x, 1.0, p.z, a.def.kind === 'wild_dino' ? 0xffc247 : DEATH_COLOR[a.def.kind as MonsterKind], 14, 4, 0.2, 0.8);
  }

  /** Taming celebration: hearts and sparkles at the wild dino's spot, a hop, then a poof. */
  tame(id: string): void {
    const a = this.actors.get(id);
    if (!a || !a.hasPose) return;
    const x = a.pose.x;
    const z = a.pose.z;
    const h = a.model.height;
    this.fx.burst(x, h * 0.6, z, 0xff6aa8, 14, 2.6, 0.2, 1.0);
    this.fx.burst(x, h * 0.6, z, 0xffe08a, 12, 3.2, 0.14, 1.0);
    for (let i = 0; i < 4; i++) this.fx.text('❤', '#ff6aa8', x + (Math.random() - 0.5) * 1.6, h + 0.6 + Math.random() * 0.8, z + (Math.random() - 0.5) * 1.6);
    a.tameT = 1.0;
    a.deathT = 0;
    a.root.visible = true;
  }

  removeMob(id: string): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.dispose();
    this.actors.delete(id);
  }

  clear(): void {
    for (const id of [...this.actors.keys()]) this.removeMob(id);
  }

  setRegion(region: string): void {
    this.region = region;
  }

  /** The attacker mob lunges / swings. */
  onAttack(id: string): void {
    const a = this.actors.get(id);
    if (a) a.attackT = 1;
  }

  /** The mob was hit: flash and wobble. */
  onHit(id: string): void {
    const a = this.actors.get(id);
    if (a) a.hitT = 0.3;
  }

  /** Current world position (and height of its top) of a mob, if it exists. */
  position(id: string, out: THREE.Vector3): THREE.Vector3 | null {
    const a = this.actors.get(id);
    if (!a || !a.hasPose) return null;
    return out.set(a.pose.x, a.model.height * 0.5, a.pose.z);
  }

  hasMob(id: string): boolean {
    return this.actors.has(id);
  }

  isAlive(id: string): boolean {
    return this.actors.get(id)?.track.alive ?? false;
  }

  /** Living mobs in the viewer's region, for picking and target tracking. */
  candidates(out: HitCandidate[] = []): HitCandidate[] {
    out.length = 0;
    for (const a of this.actors.values()) {
      if (!a.track.alive || !a.hasPose || !visibleInRegion(a.track.region, this.region)) continue;
      out.push({ kind: 'mob', id: a.track.id, x: a.pose.x, z: a.pose.z, radius: a.def.radius, cy: a.model.height * 0.45 + (a.def.kind === 'cave_bat' ? 0.3 : 0), pickR: Math.max(a.def.radius * 1.1, a.model.height * 0.4) });
    }
    return out;
  }

  /** Living wild dinos in the viewer's region (for name tags). `top` is the height of the tag anchor. */
  wild(out: WildInfo[] = []): WildInfo[] {
    out.length = 0;
    for (const a of this.actors.values()) {
      if (a.track.kind !== 'wild_dino' || !a.track.alive || !a.hasPose || !visibleInRegion(a.track.region, this.region)) continue;
      const label = wildLabel(a.track.species);
      out.push({ id: a.track.id, x: a.pose.x, z: a.pose.z, top: a.model.height + 0.5, hp: a.track.hp, maxHp: a.track.maxHp, text: label.text, color: label.color });
    }
    return out;
  }

  /** The boss (alive or not) for the on-screen bar, if any. */
  boss(): { name: string; hp: number; maxHp: number; alive: boolean; x: number; z: number } | null {
    for (const a of this.actors.values()) {
      if (!a.def.boss || !visibleInRegion(a.track.region, this.region)) continue;
      return { name: a.def.name, hp: a.track.hp, maxHp: a.track.maxHp, alive: a.track.alive, x: a.pose.x, z: a.pose.z };
    }
    return null;
  }

  /** Where a mob stands (for a dev preview that animates them locally). */
  setPose(id: string, x: number, z: number, rotY: number): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.pose.x = x;
    a.pose.z = z;
    a.pose.rotY = rotY;
    a.hasPose = true;
  }

  update(dt: number, now: number, time: number, useBuffers = true): void {
    for (const a of this.actors.values()) {
      const inRegion = visibleInRegion(a.track.region, this.region);
      if (useBuffers && a.track.buffer.sample(now, _tmp)) {
        a.pose.x = _tmp.x;
        a.pose.z = _tmp.z;
        a.pose.rotY = _tmp.rotY;
        a.hasPose = true;
      }
      if (!a.hasPose) continue;
      const alive = a.track.alive;
      a.root.visible = inRegion && (alive || a.deathT > 0 || a.tameT > 0);
      if (!a.root.visible) continue;
      let hop = 0;
      if (a.tameT > 0) {
        hop = Math.abs(Math.sin((1 - a.tameT) * Math.PI * 3)) * 0.7;
        a.tameT = Math.max(0, a.tameT - dt);
        if (a.tameT === 0) {
          this.poof(a);
          if (!alive) a.deathT = 0.35;
        } else if (!alive) a.root.scale.setScalar(1);
      }
      if (a.deathT > 0) {
        a.deathT = Math.max(0, a.deathT - dt);
        a.root.scale.setScalar(Math.max(0.001, a.deathT / 0.35));
      }
      if (!Number.isNaN(a.lastX) && dt > 0) {
        const inst = Math.hypot(a.pose.x - a.lastX, a.pose.z - a.lastZ) / dt;
        a.speed += (Math.min(inst, a.def.speed * 1.5) - a.speed) * (1 - Math.exp(-dt * 8));
      }
      a.lastX = a.pose.x;
      a.lastZ = a.pose.z;
      a.walk = Math.min(1, a.speed / Math.max(1, a.def.speed * 0.6));
      a.phase += a.speed * dt * 2.2;
      let d = a.pose.rotY - a.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      a.yaw += d * (1 - Math.exp(-dt * 10));
      a.root.position.set(a.pose.x, 0, a.pose.z);
      a.root.rotation.y = a.yaw;
      // Far and calm: freeze the model into a merged mesh and skip its animation.
      const calm = a.hitT <= 0 && a.attackT <= 0 && a.tameT <= 0 && a.deathT <= 0 && a.popT >= 1 && alive;
      a.far = calm && isFar(a.far, lodD2(a.pose.x, a.pose.z), lod.dinoDist);
      if (a.far) {
        if (!a.bake) {
          a.bake = bakeStatic(a.model.root, () => true, true);
          if (a.bake) a.model.root.add(a.bake.group);
        }
        if (a.bake) continue;
      } else if (a.bake) a.thaw();
      if (alive) {
        if (a.popT < 1) {
          a.popT = Math.min(1, a.popT + dt / 0.45);
          const k = a.popT - 1;
          a.root.scale.setScalar(Math.max(0.001, 1 + 2.6 * k * k * k + 1.6 * k * k));
        } else if (a.deathT <= 0) a.root.scale.setScalar(1);
      }
      if (a.attackT > 0) a.attackT = Math.max(0, a.attackT - dt / 0.45);
      let flash = 0;
      if (a.hitT > 0) {
        a.hitT = Math.max(0, a.hitT - dt);
        flash = a.hitT / 0.3;
        // Knock wobble.
        a.root.rotation.z = Math.sin(a.hitT * 50) * 0.18 * flash;
      } else a.root.rotation.z = 0;
      for (const m of a.model.mats) {
        m.emissive.setHex(flash > 0 ? 0xffffff : (m.userData.emissive as number));
        m.emissiveIntensity = flash > 0 ? flash * 0.9 : (m.userData.glow as number);
      }
      a.model.animate(a.walk, a.attackT, time, a.phase, hop);
    }
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }
}

void ball;
