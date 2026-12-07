import * as THREE from 'three';
import { CHAT_BUBBLE_MS, PLAYER_WALK_SPEED } from '@qztycoon/shared';
import { pickaxeMesh } from '../world/machines/tools';
import { hpColor } from '../logic/combat';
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
  private bubble: { sprite: THREE.Sprite; tex: THREE.CanvasTexture; until: number } | null = null;
  private readonly showLabel: boolean;
  private readonly tool = new THREE.Group();
  private toolMesh: THREE.Object3D | null = null;
  private toolTier = 0;
  private swingT = 0;
  private hpBg: THREE.Sprite | null = null;
  private hpFg: THREE.Sprite | null = null;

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
    this.showLabel = showLabel;
    this.root.add(this.label);
    // Pickaxe held at the right hand; swung procedurally (the dwarf clips have no mining motion).
    this.tool.position.set(-0.55, 1.05, 0.25);
    this.root.add(this.tool);
    this.setPickaxe(1);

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

    if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt / 0.32);
    // Wind up (raise), then chop forward and down; rests tilted back.
    let ang = -0.5;
    let lift = 0;
    if (this.swingT > 0) {
      const t = 1 - this.swingT;
      if (t < 0.35) {
        const u = t / 0.35;
        ang = -0.5 - 0.9 * u;
        lift = 0.3 * u;
      } else {
        const u = Math.min(1, (t - 0.35) / 0.4);
        const e = u * u;
        ang = -1.4 + 2.6 * e - (t > 0.75 ? ((t - 0.75) / 0.25) * 0.5 : 0);
        lift = 0.3 * (1 - e);
      }
    }
    this.tool.rotation.x = ang;
    this.tool.position.y = 1.05 + lift;
    if (this.bubble) {
      const left = this.bubble.until - performance.now();
      if (left <= 0) this.clearBubble();
      else (this.bubble.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, left / 400);
    }

    if (!this.mixer) return;
    const want: Anim = airborne ? 'Jump' : speed > 0.6 ? 'Walk' : 'Idle';
    if (want !== this.current) this.play(want);
    const walk = this.actions.get('Walk');
    if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / PLAYER_WALK_SPEED, 0.5, 1.3) * WALK_RATE_AT_FULL_SPEED;
    this.mixer.update(dt);
  }

  /** Show the pickaxe of this tier (1..4) in the hand. */
  setPickaxe(tier: number): void {
    if (tier === this.toolTier) return;
    this.toolTier = tier;
    if (this.toolMesh) this.tool.remove(this.toolMesh);
    this.toolMesh = pickaxeMesh(tier, 0.75);
    this.tool.add(this.toolMesh);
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
      this.hpBg.position.y = this.hpFg.position.y = LABEL_Y + (this.showLabel ? 0.45 : 0.1);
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

  /** Start a pickaxe swing. */
  swing(): void {
    this.swingT = 1;
  }

  /** Show a speech bubble above the dwarf for CHAT_BUBBLE_MS. */
  say(text: string, now = performance.now()): void {
    this.clearBubble();
    const tex = makeBubbleTexture(text);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    const h = 0.62 * (tex.image.height / 64);
    sprite.scale.set(h * (tex.image.width / tex.image.height), h, 1);
    sprite.position.y = (this.showLabel ? LABEL_Y + 0.3 : LABEL_Y - 0.1) + h / 2;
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
    this.disposed = true;
    this.clearBubble();
    this.root.removeFromParent();
    this.mixer?.stopAllAction();
    this.tunic?.dispose();
    this.labelMat.dispose();
    this.labelTex.dispose();
    (this.hpBg?.material as THREE.SpriteMaterial | undefined)?.dispose();
    (this.hpFg?.material as THREE.SpriteMaterial | undefined)?.dispose();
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
