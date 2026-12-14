import * as THREE from 'three';
import { CHAT_BUBBLE_MS, MOUNT_SPEED_MULT, PLAYER_WALK_SPEED, isWeaponId, type DinoDef, type WeaponId } from '@qztycoon/shared';
import { pickaxeMesh } from '../world/machines/tools';
import { crossbowMesh, hammerMesh } from '../world/machines/weaponRack';
import { saddle } from '../world/machines/saddleWorkshop';
import { hpColor } from '../logic/combat';
import { seatOffset, swingSeconds } from '../logic/weapons';
import { isHatId } from '@qztycoon/shared';
import { buildHat, type Hat } from './hats';
import { DinoRig } from './dino/DinoModel';
import { instantiateDwarf, loadDwarf } from './dwarfModel';
import { bakeStatic, type Baked } from '../world/bake';
import { isFar, lod, lodD2 } from '../logic/lod';

type Anim = 'Idle' | 'Walk' | 'Jump';

const FADE_S = 0.15;
/** Walk clip playback rate at full walking speed (short dwarf legs take quick steps). */
const WALK_RATE_AT_FULL_SPEED = 1.7;
const TURN_RATE = 14; // how fast the body turns to face its heading (1/s)
const LABEL_Y = 2.45;
/** How far the dwarf's feet hang below the saddle point when seated (his hips are about this high). */
const SIT_DROP = 0.4;
/** Mounts are drawn bigger than the same dino roaming a plot, and the seated dwarf a bit smaller, so he looks like he sits on a big beast. */
const MOUNT_SCALE = 1.5;
const RIDER_SCALE = 0.85;
const armAxis = new THREE.Vector3(1, 0, 0);
const armPitch = new THREE.Quaternion();
const grip = new THREE.Vector3();
// Like the source block kit, these rigid accessories are shared across all players.
const accessories = new Map<string, THREE.Group>();
function accessory(key: string, build: () => THREE.Group): THREE.Group {
  let template = accessories.get(key);
  if (!template) {
    template = build();
    const baked = bakeStatic(template, () => true);
    if (baked) template.clear().add(baked.group);
    accessories.set(key, template);
  }
  return template.clone();
}

/** A player's dwarf avatar with a floating nameplate and Idle/Walk/Jump animation blending. */
export class PlayerView {
  readonly root = new THREE.Group();
  private readonly label: THREE.Sprite;
  private readonly labelMat: THREE.SpriteMaterial;
  private labelTex: THREE.CanvasTexture;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<Anim, THREE.AnimationAction>();
  private current: Anim | null = null;
  private tunic: THREE.MeshStandardMaterial | null = null;
  private disposed = false;
  /** The dwarf model, and (while far from the camera) its pose merged into a few meshes. */
  private model: THREE.Object3D | null = null;
  private modelBake: Baked | null = null;
  private far = false;
  private yaw = 0;
  private targetYaw = 0;
  private snapYaw = true;
  private bubble: { sprite: THREE.Sprite; tex: THREE.CanvasTexture; until: number } | null = null;
  private readonly showLabel: boolean;
  /** Carries the dwarf and the held weapon; lifted into the saddle when riding. */
  private readonly rider = new THREE.Group();
  private readonly tool = new THREE.Group();
  private toolMesh: THREE.Object3D | null = null;
  private toolTier = 0;
  private armLift = 0;
  private stride = 0;
  private gait = 0;
  private landing = 1;
  private inAir = false;
  private readonly eyes: { part: THREE.Object3D; height: number; y: number }[] = [];
  private readonly blinkOffset = Math.random() * 4;
  private readonly mountPose = { walk: 0, phase: 0, time: 0, look: 0, hop: 0 };
  private swingT = 0;
  private swingKind: WeaponId = 'pickaxe';
  private swingDur = 0.32;
  private impacted = false;
  /** The weapon the player has equipped, and the one currently drawn in the hand. */
  private weapon: WeaponId = 'pickaxe';
  private shown: WeaponId | '' = '';
  private readonly weaponMeshes = new Map<WeaponId, THREE.Object3D>();
  /** Called once per swing at the moment of impact (hammer smash, crossbow shot, pick strike). */
  onImpact: ((kind: WeaponId) => void) | null = null;
  private mountRig: DinoRig | null = null;
  private saddleMesh: THREE.Group | null = null;
  private mountId = '';
  private mountPhase = 0;
  private seatY = 0;
  private seatZ = 0;
  private sitBlend = 0;
  private legL: THREE.Object3D | null = null;
  private legR: THREE.Object3D | null = null;
  private arm: THREE.Object3D | null = null;
  private readonly armRest = new THREE.Quaternion();
  private hpBg: THREE.Sprite | null = null;
  private hpFg: THREE.Sprite | null = null;
  private readonly name: string;
  private badges: number[] = [];
  private party = false;
  private hover = false;
  private labelAspect = 1;
  private hatId = '';
  private hat: Hat | null = null;
  private head: THREE.Object3D | null = null;
  private capMeshes: THREE.Object3D[] = [];

  /** `showLabel` is off for the local player: you know your own name. */
  constructor(name: string, color: number, showLabel = true) {
    this.name = name;
    this.labelTex = makeLabelTexture(name, [], false);
    this.labelMat = new THREE.SpriteMaterial({ map: this.labelTex, depthTest: false, transparent: true });
    this.label = new THREE.Sprite(this.labelMat);
    this.labelAspect = this.labelTex.image.width / this.labelTex.image.height;
    this.applyLabelScale();
    this.label.position.y = LABEL_Y;
    this.label.renderOrder = 10;
    this.label.visible = showLabel;
    this.showLabel = showLabel;
    this.root.add(this.label);
    this.root.add(this.rider);
    // Weapon held at the right hand; swung procedurally (the dwarf clips have no mining motion).
    this.tool.position.set(-0.55, 1.05, 0.25);
    this.rider.add(this.tool);
    this.setPickaxe(1);

    void loadDwarf().then((t) => {
      if (this.disposed) return;
      const { root, tunic } = instantiateDwarf(t, color);
      this.tunic = tunic;
      this.rider.add(root);
      this.model = root;
      // GLTFLoader removes periods from Blender node names.
      this.legL = root.getObjectByName('legL') ?? null;
      this.legR = root.getObjectByName('legR') ?? null;
      this.arm = root.getObjectByName('armR') ?? null;
      if (this.arm) this.armRest.copy(this.arm.quaternion);
      root.traverse((part) => {
        if (/^(Eye|Iris|Pupil|Sparkle)[LR]$/.test(part.name)) {
          this.eyes.push({ part, height: part.scale.y, y: part.position.y });
        }
      });
      this.mixer = new THREE.AnimationMixer(root);
      for (const clip of t.clips) {
        const action = this.mixer.clipAction(clip);
        if (clip.name === 'Jump') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        this.actions.set(clip.name as Anim, action);
      }
      this.head = root.getObjectByName('head') ?? null;
      this.capMeshes = ['Cap', 'CapBrim'].map((n) => root.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
      this.applyHat();
      this.play('Idle');
    });
  }

  /** Wear a hat (HatId) or '' for the plain cap: the cap hides while a hat is on and the hat rides the head bone. */
  setHat(id: string): void {
    const next = isHatId(id) ? id : '';
    if (next === this.hatId && (this.hat !== null || next === '')) return;
    this.hatId = next;
    this.applyHat();
  }

  private applyHat(): void {
    if (this.modelBake) this.thawModel(); // re-merged next frame if still far
    if (!this.head) return; // applied once the model has loaded
    if (this.hat) {
      this.hat.group.removeFromParent();
      this.hat.dispose();
      this.hat = null;
    }
    if (isHatId(this.hatId)) {
      this.hat = buildHat(this.hatId);
      this.head.add(this.hat.group);
    }
    for (const c of this.capMeshes) c.visible = this.hat === null;
  }

  /** Small name-tag badges (hex colours), one per completed Dino-dex island. */
  setBadges(colors: readonly number[]): void {
    if (colors.length === this.badges.length && colors.every((c, i) => c === this.badges[i])) return;
    this.badges = [...colors];
    this.rebuildLabel();
  }

  /** Party members get a coloured tag with a small mark so friends stand out. */
  setParty(on: boolean): void {
    if (on === this.party) return;
    this.party = on;
    this.rebuildLabel();
  }

  /** The tag grows a little while the pointer is on it (it can be clicked to invite). */
  setLabelHover(on: boolean): void {
    if (on === this.hover) return;
    this.hover = on;
    this.applyLabelScale();
  }

  private rebuildLabel(): void {
    const old = this.labelTex;
    this.labelTex = makeLabelTexture(this.name, this.badges, this.party);
    this.labelMat.map = this.labelTex;
    this.labelMat.needsUpdate = true;
    this.labelAspect = this.labelTex.image.width / this.labelTex.image.height;
    this.applyLabelScale();
    old.dispose();
  }

  private applyLabelScale(): void {
    const k = this.hover ? 1.22 : 1;
    this.label.scale.set(0.42 * this.labelAspect * k, 0.42 * k, 1);
  }

  /** World position and size (blocks) of the name tag, or false when it is not shown. */
  labelBox(out: THREE.Vector3, size: { w: number; h: number }): boolean {
    if (!this.showLabel || !this.root.visible) return false;
    this.label.getWorldPosition(out);
    size.w = 0.42 * this.labelAspect;
    size.h = 0.42;
    return true;
  }

  setPose(x: number, y: number, z: number, rotY: number): void {
    this.root.position.set(x, y, z);
    this.targetYaw = rotY;
    if (this.snapYaw) {
      this.yaw = rotY;
      this.snapYaw = false;
    }
  }

  /**
   * Call every frame. `speed` is horizontal speed in blocks/s; `airborne` when off the ground.
   */
  update(dt: number, speed: number, airborne: boolean): void {
    // Turn smoothly along the shortest arc.
    let d = this.targetYaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-TURN_RATE * dt));
    this.root.rotation.y = this.yaw;

    this.hat?.update?.(performance.now() / 1000);
    this.animateTool(dt);
    this.animateMount(dt, speed, airborne);
    if (this.inAir && !airborne) this.landing = 0;
    this.inAir = airborne;
    this.landing = Math.min(1, this.landing + dt / 0.26);
    if (this.bubble) {
      const left = this.bubble.until - performance.now();
      if (left <= 0) this.clearBubble();
      else (this.bubble.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, left / 400);
    }

    if (this.model) {
      const far = isFar(this.far, lodD2(this.root.position.x, this.root.position.z), lod.dwarfDist);
      if (far !== this.far) {
        this.far = far;
        if (far) this.freezeModel();
        else this.thawModel();
      }
      if (this.far && !this.modelBake) this.freezeModel();
      if (this.modelBake) return;
    }
    if (!this.mixer) return;
    const riding = this.mountRig !== null;
    const want: Anim = riding ? 'Idle' : airborne ? 'Jump' : speed > 0.6 ? 'Walk' : 'Idle';
    if (want !== this.current) this.play(want);
    const walk = this.actions.get('Walk');
    if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / PLAYER_WALK_SPEED, 0.5, 1.3) * WALK_RATE_AT_FULL_SPEED;
    this.mixer.update(dt);
    const time = performance.now() * 0.001 + this.blinkOffset;
    // Compress the eyes and their highlights together, leaving the glasses in place.
    const open = 1 - 0.94 * Math.max(0, 1 - Math.abs((time % 4.3) - 2) / 0.096);
    for (const eye of this.eyes) {
      eye.part.scale.y = eye.height * open;
      eye.part.position.y = 0.43 + (eye.y - 0.43) * open;
    }
    if (!riding) this.bodyMotion(dt, speed, time, d);
    this.poseGrip(time);
    // Sit in the saddle: legs forward (after the clip has posed the bones).
    this.sitBlend += ((riding ? 1 : 0) - this.sitBlend) * (1 - Math.exp(-dt * 10));
    if (this.sitBlend > 0.01 && this.legL && this.legR) {
      this.legL.rotation.x = Math.PI - 1.35 * this.sitBlend;
      this.legR.rotation.x = Math.PI - 1.35 * this.sitBlend;
      this.legL.rotation.z = 0.12 * this.sitBlend;
      this.legR.rotation.z = -0.12 * this.sitBlend;
    }
  }

  /** Move the shoulder through the wind-up and follow-through. The handle follows
   * the palm even while the chest is bobbing or twisting under the walk clip. */
  private poseGrip(time: number): void {
    if (!this.arm) return;
    const lift = this.armLift;
    const pitch = this.swingKind === 'crossbow'
      ? 1.55 + lift * 2
      : 1.22 + lift * (this.swingKind === 'hammer' ? 1.65 : 3.5)
        - Math.max(0, this.tool.rotation.x + 0.5) * 0.31;
    this.arm.quaternion.copy(this.armRest).multiply(
      armPitch.setFromAxisAngle(armAxis, -pitch + Math.sin(time * 2.3) * 0.035),
    );
    grip.set(0, 0.39, 0);
    this.rider.worldToLocal(this.arm.localToWorld(grip));
    this.tool.position.copy(grip);
    if (this.swingKind === 'crossbow') this.tool.position.z += 0.18 - lift * 4;
  }

  /** Secondary motion on the visual group only. Keep the network pose and name tag steady. */
  private bodyMotion(dt: number, speed: number, time: number, turn: number): void {
    const target = this.inAir ? 0 : Math.min(1, speed / PLAYER_WALK_SPEED);
    this.gait += (target - this.gait) * (1 - Math.exp(-dt * 10));
    this.stride += speed * dt * 1.7;
    const sway = Math.sin(this.stride) * this.gait;
    const breath = Math.sin(time * 2.3) * (1 - this.gait);
    const impact = Math.sin(Math.PI * this.landing * 1.6) * (1 - this.landing);
    const t = 1 - this.swingT;
    const peak = this.swingKind === 'hammer' ? 0.74 : 0.6;
    const wind = Math.sin(Math.PI * Math.min(1, t / peak));
    const strike = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - peak + 0.12) / (1.12 - peak))));
    const weight = this.swingKind === 'crossbow' ? 0.2 : this.swingKind === 'hammer' ? 1.3 : 1;
    const squash = impact * 0.14 + strike * weight * 0.047 - breath * 0.009;
    this.rider.scale.set(1 + squash * 0.45, 1 - squash, 1 + squash * 0.45);
    this.rider.position.y = Math.abs(sway) * 0.037;
    this.rider.rotation.set(
      0.052 * this.gait + (strike * 0.15 - wind * 0.085) * weight,
      (wind - strike) * 0.17 * weight,
      sway * 0.027 - THREE.MathUtils.clamp(turn, -1, 1) * this.gait * 0.07,
    );
  }

  private freezeModel(): void {
    if (!this.model || this.modelBake) return;
    // Keep the tool outside the bake so switching equipment never leaves a second copy.
    this.modelBake = bakeStatic(this.model, () => true, true);
    if (this.modelBake) this.model.add(this.modelBake.group);
  }

  private thawModel(): void {
    this.modelBake?.dispose();
    this.modelBake = null;
  }

  /** Swing animation of the held weapon (and the idle pose of each weapon). */
  private animateTool(dt: number): void {
    const tool = this.tool;
    if (this.swingT > 0) {
      this.swingT = Math.max(0, this.swingT - dt / this.swingDur);
      if (this.swingT === 0) {
        this.fireImpact(true, this.swingKind);
        this.finishSwing();
      }
    }
    const kind = this.swingKind;
    const t = this.swingT > 0 ? 1 - this.swingT : -1;
    // Resting pose per weapon.
    let ang = -0.5;
    let lift = 0;
    let roll = 0;
    if (kind === 'crossbow') {
      // Held out front, level, pointing forward (+z).
      ang = 0;
    }
    if (kind === 'hammer') ang = -0.35;
    if (t >= 0) {
      if (kind === 'pickaxe') {
        if (t < 0.35) {
          const u = t / 0.35;
          ang = -0.5 - 0.9 * u;
          lift = 0.3 * u;
        } else {
          const u = Math.min(1, (t - 0.35) / 0.4);
          const e = u * u;
          ang = -1.4 + 2.6 * e - (t > 0.75 ? ((t - 0.75) / 0.25) * 1.7 : 0);
          lift = 0.3 * (1 - e);
        }
        this.fireImpact(t > 0.6, kind);
      } else if (kind === 'hammer') {
        // Slow overhead smash: heave up and back, hang for a beat, then slam down hard.
        if (t < 0.5) {
          const u = t / 0.5;
          const e = 1 - (1 - u) * (1 - u);
          ang = -0.35 - 2.3 * e;
          lift = 0.9 * e;
        } else if (t < 0.62) {
          ang = -2.65;
          lift = 0.9;
        } else {
          const u = Math.min(1, (t - 0.62) / 0.14);
          const e = u * u;
          ang = -2.65 + 3.55 * e;
          lift = 0.9 * (1 - e);
          if (t > 0.9) ang -= ((t - 0.9) / 0.1) * 1.25;
        }
        this.fireImpact(t > 0.74, kind);
      } else {
        // Crossbow: a quick kick back when it fires.
        const u = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
        ang = -0.12 * u;
        lift = 0.05 * u;
        roll = 0.04 * u;
        this.fireImpact(true, kind);
      }
    }
    tool.rotation.x = ang;
    tool.rotation.z = roll;
    this.armLift = lift;
  }

  private fireImpact(reached: boolean, kind: WeaponId): void {
    if (!reached || this.impacted) return;
    this.impacted = true;
    this.onImpact?.(kind);
  }

  private finishSwing(): void {
    this.swingKind = this.weapon;
    if (this.shown !== this.weapon) this.showWeapon(this.weapon);
  }

  /** Draws `id` in the hand (models are built once per player and swapped in and out). */
  private showWeapon(id: WeaponId): void {
    if (this.toolMesh) this.tool.remove(this.toolMesh);
    if (this.bombMesh) this.tool.remove(this.bombMesh);
    let m = this.weaponMeshes.get(id);
    if (!m) {
      if (id === 'hammer') {
        m = accessory('hammer', hammerMesh);
        m.scale.setScalar(0.6);
        m.position.y = 0.05;
      } else if (id === 'crossbow') {
        m = accessory('crossbow', crossbowMesh);
        m.scale.setScalar(0.62);
      } else {
        m = accessory(`pick${this.toolTier}`, () => pickaxeMesh(this.toolTier || 1, 0.75));
      }
      this.weaponMeshes.set(id, m);
    }
    this.toolMesh = m;
    this.tool.add(m);
    this.shown = id;
    // A crossbow points forward; the others hang down from the hand.
    this.tool.rotation.order = 'XYZ';
  }

  /** Lob a lava bomb: a glowing ball in the hand and an overhand throw. */
  toss(): void {
    if (!this.bombMesh) {
      this.bombMesh = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshStandardMaterial({ color: 0xff5a14, emissive: 0xff7a1a, emissiveIntensity: 1.5, flatShading: true }));
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
      this.bombMesh.add(ball, core);
      this.bombMesh.position.set(0, 0.6, 0.2);
    }
    this.swing('pickaxe');
    this.swingDur = 0.42;
    if (this.toolMesh) this.tool.remove(this.toolMesh);
    this.tool.add(this.bombMesh);
    this.shown = '';
  }
  private bombMesh: THREE.Group | null = null;

  /** Equip `id` (for remote players too). Unknown ids fall back to the pickaxe. */
  setWeapon(id: string): void {
    const w: WeaponId = isWeaponId(id) ? id : 'pickaxe';
    this.weapon = w;
    if (this.swingT <= 0) {
      this.swingKind = w;
      if (this.shown !== w) this.showWeapon(w);
    }
  }

  get equipped(): WeaponId {
    return this.weapon;
  }

  /** Put a dino under the dwarf (or take it away with null). `level` sets its size like everywhere else. */
  setMount(def: DinoDef | null, level = 1): void {
    const id = def?.id ?? '';
    if (id === this.mountId && (!this.mountRig || this.mountRig.currentLevel === level)) return;
    if (this.modelBake) this.thawModel();
    if (this.mountRig && id === this.mountId) {
      this.mountRig.setLevel(level);
      this.placeSeat();
      return;
    }
    this.mountRig?.dispose();
    this.mountRig = null;
    this.saddleMesh?.removeFromParent();
    this.saddleMesh = null;
    this.mountId = id;
    if (!def) {
      this.rider.position.set(0, 0, 0);
      this.rider.scale.setScalar(1);
      this.rider.rotation.set(0, 0, 0);
      this.setLabelLift(0);
      return;
    }
    const rig = new DinoRig(def, level);
    rig.root.scale.setScalar(MOUNT_SCALE);
    this.root.add(rig.root);
    this.mountRig = rig;
    this.placeSeat();
  }

  get mounted(): boolean {
    return this.mountRig !== null;
  }

  private placeSeat(): void {
    const rig = this.mountRig;
    if (!rig) return;
    const seat = seatOffset(rig.def.body, rig.torsoBox, rig.bodyLift, rig.worldScale);
    this.seatY = seat.y * MOUNT_SCALE;
    this.seatZ = seat.z * MOUNT_SCALE;
    // The dwarf's hips sit about 0.55 above where the feet are when seated.
    if (!this.saddleMesh) {
      this.saddleMesh = accessory('saddle', () => saddle(0.5));
      this.saddleMesh.rotation.y = -Math.PI / 2;
      this.root.add(this.saddleMesh);
    }
    this.saddleMesh.position.set(0, this.seatY - 0.1, this.seatZ);
    this.rider.scale.setScalar(RIDER_SCALE);
    this.rider.position.set(0, this.seatY - SIT_DROP, this.seatZ);
    this.setLabelLift(this.seatY);
  }

  private setLabelLift(lift: number): void {
    this.label.position.y = LABEL_Y + lift;
    if (this.hpBg && this.hpFg) this.hpBg.position.y = this.hpFg.position.y = LABEL_Y + lift + (this.showLabel ? 0.45 : 0.1);
    this.lift = lift;
  }
  private lift = 0;

  private animateMount(dt: number, speed: number, airborne: boolean): void {
    const rig = this.mountRig;
    if (!rig) return;
    const full = PLAYER_WALK_SPEED * MOUNT_SPEED_MULT;
    const walk = THREE.MathUtils.clamp(speed / (full * 0.55), 0, 1);
    this.mountPhase += speed * dt * 1.5 / Math.max(0.6, rig.worldScale * 3.2);
    const t = performance.now() / 1000;
    const pose = this.mountPose;
    pose.walk = walk;
    pose.phase = this.mountPhase;
    pose.time = t;
    pose.hop = airborne ? 0.3 : 0;
    rig.lod(lodD2(this.root.position.x, this.root.position.z), lod.dinoDist);
    rig.pose(pose);
    // Gentle bob in the saddle that follows the stride.
    const bob = Math.abs(Math.sin(this.mountPhase)) * 0.07 * walk + Math.sin(t * 2) * 0.012;
    this.rider.position.y = this.seatY - SIT_DROP + bob;
    if (this.saddleMesh) this.saddleMesh.position.y = this.seatY - 0.1 + bob;
    this.rider.position.z = this.seatZ;
    this.rider.rotation.set(Math.sin(this.mountPhase) * 0.03 * walk, 0, -0.035 * walk * Math.cos(this.mountPhase));
  }

  /** Show the pickaxe of this tier (1..4) in the hand. */
  setPickaxe(tier: number): void {
    if (tier === this.toolTier && this.shown !== '') return;
    this.toolTier = tier;
    this.weaponMeshes.delete('pickaxe');
    if (this.shown === 'pickaxe' || this.shown === '') this.showWeapon('pickaxe');
    if (this.weapon !== 'pickaxe' && this.swingT <= 0) this.showWeapon(this.weapon);
  }

  /** Show an HP bar over the head (0..1), or hide it with null. */
  setHp(frac: number | null): void {
    if (frac === null) {
      if (this.hpBg) this.hpBg.visible = this.hpFg!.visible = false;
      return;
    }
    if (!this.hpBg) {
      const bgM = new THREE.SpriteMaterial({ color: 0x2b2024, transparent: true, depthTest: false });
      const fgM = new THREE.SpriteMaterial({ color: 0x7be07b, transparent: true, depthTest: false });
      this.hpBg = new THREE.Sprite(bgM);
      this.hpFg = new THREE.Sprite(fgM);
      this.hpBg.scale.set(1.34, 0.24, 1);
      this.hpFg.center.set(0, 0.5);
      this.hpBg.position.y = this.hpFg.position.y = LABEL_Y + this.lift + (this.showLabel ? 0.45 : 0.1);
      this.hpFg.position.x = -0.6;
      this.hpBg.renderOrder = 8;
      this.hpFg.renderOrder = 9;
      this.root.add(this.hpBg, this.hpFg);
    }
    const f = Math.max(0, Math.min(1, frac));
    this.hpBg.visible = this.hpFg!.visible = true;
    this.hpFg!.scale.set(Math.max(0.001, 1.2 * f), 0.14, 1);
    (this.hpFg!.material as THREE.SpriteMaterial).color.setHex(hpColor(f));
  }

  /** Face a point while swinging (world x, z). */
  faceToward(x: number, z: number): void {
    this.targetYaw = Math.atan2(x - this.root.position.x, z - this.root.position.z);
  }

  /**
   * Start a swing of `kind` (default: the equipped weapon). Mining passes 'pickaxe' so the pickaxe
   * is swapped into the hand for the swing and the weapon comes back after.
   */
  swing(kind: WeaponId = this.weapon): void {
    this.swingKind = kind;
    this.swingDur = swingSeconds(kind);
    this.swingT = 1;
    this.impacted = false;
    if (this.shown !== kind) this.showWeapon(kind);
  }

  /** Show a speech bubble above the dwarf for CHAT_BUBBLE_MS. */
  say(text: string, now = performance.now()): void {
    this.clearBubble();
    const tex = makeBubbleTexture(text);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    const h = 0.62 * (tex.image.height / 64);
    sprite.scale.set(h * (tex.image.width / tex.image.height), h, 1);
    sprite.position.y = (this.showLabel ? LABEL_Y + 0.3 : LABEL_Y - 0.1) + h / 2 + this.lift;
    sprite.renderOrder = 11;
    this.root.add(sprite);
    this.bubble = { sprite, tex, until: now + CHAT_BUBBLE_MS };
  }

  private clearBubble(): void {
    if (!this.bubble) return;
    this.bubble.sprite.removeFromParent();
    (this.bubble.sprite.material as THREE.SpriteMaterial).dispose();
    this.bubble.tex.dispose();
    this.bubble = null;
  }

  private play(name: Anim): void {
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : undefined;
    next.reset().setEffectiveWeight(1).fadeIn(FADE_S).play();
    if (prev && prev !== next) prev.fadeOut(FADE_S);
    this.current = name;
  }

  dispose(): void {
    this.modelBake?.dispose();
    this.disposed = true;
    this.mountRig?.dispose();
    this.mountRig = null;
    this.saddleMesh?.removeFromParent();
    this.bombMesh?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.clearBubble();
    this.hat?.dispose();
    this.hat = null;
    this.root.removeFromParent();
    this.mixer?.stopAllAction();
    this.tunic?.dispose();
    this.labelMat.dispose();
    this.labelTex.dispose();
    (this.hpBg?.material as THREE.SpriteMaterial | undefined)?.dispose();
    (this.hpFg?.material as THREE.SpriteMaterial | undefined)?.dispose();
  }
}

function makeLabelTexture(text: string, badges: readonly number[], party: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = 'bold 40px system-ui, sans-serif';
  ctx.font = font;
  const BADGE = 34;
  const badgeW = badges.length ? badges.length * (BADGE + 6) + 4 : 0;
  const markW = party ? 40 : 0;
  const w = Math.ceil(ctx.measureText(text).width) + 32 + badgeW + markW;
  canvas.width = w;
  canvas.height = 64;
  ctx.font = font;
  ctx.fillStyle = party ? 'rgba(14,66,56,0.85)' : 'rgba(20,20,28,0.72)';
  ctx.beginPath();
  ctx.roundRect(0, 4, w, 56, 18);
  ctx.fill();
  if (party) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#3bceac';
    ctx.stroke();
    // A little banner flag as the party mark.
    ctx.fillStyle = '#3bceac';
    ctx.fillRect(18, 16, 4, 32);
    ctx.beginPath();
    ctx.moveTo(22, 16);
    ctx.lineTo(42, 24);
    ctx.lineTo(22, 33);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
  }
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, (w - badgeW + markW) / 2 + 2, 33);
  // Badges: little shields in the island colours.
  badges.forEach((c, i) => {
    const x = w - badgeW + 2 + i * (BADGE + 6) + 4;
    const css = `#${c.toString(16).padStart(6, '0')}`;
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x + BADGE, 14);
    ctx.lineTo(x + BADGE, 34);
    ctx.quadraticCurveTo(x + BADGE / 2, 58, x + BADGE / 2, 52);
    ctx.quadraticCurveTo(x + BADGE / 2, 58, x, 34);
    ctx.closePath();
    ctx.fillStyle = css;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** White rounded speech bubble with a tail; wraps to at most 3 lines. */
function makeBubbleTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '600 34px system-ui, sans-serif';
  ctx.font = font;
  const maxW = 520;
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = `${lines[2]!.slice(0, -1)}…`;
  }
  const width = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width))) + 40;
  const lineH = 42;
  canvas.width = Math.ceil(width);
  canvas.height = lines.length * lineH + 24 + 16;
  ctx.font = font;
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 18, 20);
  ctx.fill();
  ctx.beginPath();
  const cx = canvas.width / 2;
  ctx.moveTo(cx - 12, canvas.height - 17);
  ctx.lineTo(cx, canvas.height - 2);
  ctx.lineTo(cx + 12, canvas.height - 17);
  ctx.fill();
  ctx.fillStyle = '#2b2024';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, cx, 12 + lineH / 2 + i * lineH, maxW));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
