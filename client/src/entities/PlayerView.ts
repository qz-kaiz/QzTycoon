import * as THREE from 'three';
import { PLAYER_WALK_SPEED } from '@qztycoon/shared';
import { instantiateDwarf, loadDwarf } from './dwarfModel';

type Anim = 'Idle' | 'Walk' | 'Jump';

const FADE_S = 0.15;
/** Walk clip playback rate at full walking speed (short dwarf legs take quick steps). */
const WALK_RATE_AT_FULL_SPEED = 1.7;
const TURN_RATE = 14; // how fast the body turns to face its heading (1/s)
const LABEL_Y = 2.45;

/** A player's dwarf avatar with a floating nameplate and Idle/Walk/Jump animation blending. */
export class PlayerView {
  readonly root = new THREE.Group();
  private readonly label: THREE.Sprite;
  private readonly labelMat: THREE.SpriteMaterial;
  private readonly labelTex: THREE.CanvasTexture;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<Anim, THREE.AnimationAction>();
  private current: Anim | null = null;
  private tunic: THREE.MeshStandardMaterial | null = null;
  private disposed = false;
  private yaw = 0;
  private targetYaw = 0;
  private snapYaw = true;

  /** `showLabel` is off for the local player: you know your own name. */
  constructor(name: string, color: number, showLabel = true) {
    this.labelTex = makeLabelTexture(name);
    this.labelMat = new THREE.SpriteMaterial({ map: this.labelTex, depthTest: false, transparent: true });
    this.label = new THREE.Sprite(this.labelMat);
    const aspect = this.labelTex.image.width / this.labelTex.image.height;
    this.label.scale.set(0.42 * aspect, 0.42, 1);
    this.label.position.y = LABEL_Y;
    this.label.renderOrder = 10;
    this.label.visible = showLabel;
    this.root.add(this.label);

    void loadDwarf().then((t) => {
      if (this.disposed) return;
      const { root, tunic } = instantiateDwarf(t, color);
      this.tunic = tunic;
      this.root.add(root);
      this.mixer = new THREE.AnimationMixer(root);
      for (const clip of t.clips) {
        const action = this.mixer.clipAction(clip);
        if (clip.name === 'Jump') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        this.actions.set(clip.name as Anim, action);
      }
      this.play('Idle');
    });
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

    if (!this.mixer) return;
    const want: Anim = airborne ? 'Jump' : speed > 0.6 ? 'Walk' : 'Idle';
    if (want !== this.current) this.play(want);
    const walk = this.actions.get('Walk');
    if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / PLAYER_WALK_SPEED, 0.5, 1.3) * WALK_RATE_AT_FULL_SPEED;
    this.mixer.update(dt);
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
    this.disposed = true;
    this.root.removeFromParent();
    this.mixer?.stopAllAction();
    this.tunic?.dispose();
    this.labelMat.dispose();
    this.labelTex.dispose();
  }
}

function makeLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = 'bold 40px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.width = w;
  canvas.height = 64;
  ctx.font = font;
  ctx.fillStyle = 'rgba(20,20,28,0.72)';
  ctx.beginPath();
  ctx.roundRect(0, 4, w, 56, 18);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
