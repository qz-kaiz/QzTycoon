import * as THREE from 'three';
import { PALETTE } from './palette';

/**
 * A chunky floating 3D button: the game's single way to buy or claim things (never walk-on pads).
 * Idle: bobs gently, glows when usable, greyed with a lock when not.
 * Hover: swells and lifts; the Interactor shows its info card. Click / E: press squash, or a shake
 * when it can't be used.
 */
export type ButtonState = 'ready' | 'locked';

export interface ButtonInfo {
  title: string;
  body: string;
  price?: string;
  effect?: string;
  /** Shown as the call to action ("Click or E to claim") or the reason it's locked. */
  action: string;
  state: ButtonState;
}

export interface HoverButtonOptions {
  icon: string;
  label: string;
  info(): ButtonInfo;
  onActivate(): void;
  onHoverChange?(hovered: boolean): void;
  /** Size multiplier of the coin (hit area included). Default 1. */
  size?: number;
  /** When locked, only grey the coin out and keep its own icon (no padlock). */
  keepIconWhenLocked?: boolean;
  /** Red variant for hostile actions (stealing). */
  danger?: boolean;
  /** Calmer glow: for buttons that sit on top of bright lava (the crack during an eruption). */
  toneDown?: boolean;
  /** Where the player's distance is measured from (auto-target and range), e.g. a door; defaults to the button itself. */
  anchor?: THREE.Object3D;
}

/** Keep interaction markers out of the title screen's camera. */
export const BUTTON_LAYER = 1;
const RADIUS = 0.95;
const READY_RIM = new THREE.Color(PALETTE.gold);
const DANGER_RIM = new THREE.Color(0xff3a4a);
const LOCKED_RIM = new THREE.Color(0x8d8d8d);
const FLASH_RIM = new THREE.Color(0xff2a3a);

export class HoverButton {
  readonly root = new THREE.Group();
  /** Invisible, slightly larger sphere used for pointer picking. */
  readonly hitTarget: THREE.Mesh;
  enabled = true;

  /** The point the player's distance is measured from (see HoverButtonOptions.anchor). */
  get anchor(): THREE.Object3D {
    return this.opts.anchor ?? this.root;
  }
  hovered = false;
  private readonly coin = new THREE.Group();
  private readonly rimMat: THREE.MeshStandardMaterial;
  private readonly faceMat: THREE.MeshBasicMaterial;
  private readonly faceTex: THREE.CanvasTexture;
  private readonly beam: THREE.Mesh;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly phase = Math.random() * Math.PI * 2;
  private lift = 0;
  private scale = 1;
  private squashT = 0;
  private shakeT = 0;
  private flashT = 0;
  private state: ButtonState = 'ready';
  private label: string;

  constructor(private readonly opts: HoverButtonOptions) {
    this.label = opts.label;
    this.rimMat = new THREE.MeshStandardMaterial({ color: opts.danger ? 0xff3a4a : PALETTE.gold, emissive: opts.danger ? 0xff3a4a : PALETTE.gold, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.35 });
    this.faceTex = new THREE.CanvasTexture(document.createElement('canvas'));
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    // Cylinder cap UVs are a quarter-turn off once the coin is stood up; turn the art upright.
    this.faceTex.center.set(0.5, 0.5);
    this.faceTex.rotation = Math.PI / 2;
    this.faceMat = new THREE.MeshBasicMaterial({ map: this.faceTex, toneMapped: false });
    this.drawFace();

    const body = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 0.32, 36), [this.rimMat, this.faceMat, this.faceMat]);
    body.rotation.x = Math.PI / 2; // caps face ±Z; the root turns to face the camera
    const rim = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.1, 8, 36), this.rimMat);
    // The coin always faces the viewer. Omit the back cap and the shadow pass.
    body.geometry.setDrawRange(0, 36 * 9);
    body.layers.set(BUTTON_LAYER);
    rim.layers.set(BUTTON_LAYER);
    this.coin.add(body, rim);
    this.root.add(this.coin);

    // Faint light beam down to the ground so buttons are easy to spot from afar.
    this.beamMat = new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0.18, depthWrite: false });
    const beam = this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.25, 1, 8, 1, true), this.beamMat);
    beam.name = 'beam';
    beam.layers.set(BUTTON_LAYER);
    this.root.add(beam);

    this.hitTarget = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.35 * (opts.size ?? 1), 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.root.add(this.hitTarget);
  }

  info(): ButtonInfo {
    return this.opts.info();
  }

  setState(state: ButtonState, label = this.label): void {
    if (state === this.state && label === this.label) return;
    this.state = state;
    this.label = label;
    const ready = this.opts.danger ? DANGER_RIM : READY_RIM;
    this.rimMat.color.copy(state === 'ready' ? ready : LOCKED_RIM);
    this.rimMat.emissive.copy(state === 'ready' ? ready : LOCKED_RIM);
    this.drawFace();
  }

  setHovered(h: boolean): void {
    if (h === this.hovered) return;
    this.hovered = h;
    this.opts.onHoverChange?.(h);
  }

  /** Click / E. Squashes and runs the action, or shakes if locked. */
  /** Called when a locked button is pressed (the game plays its "can't do that" sound). */
  static onDenied: (() => void) | null = null;

  activate(): void {
    if (this.state === 'locked') {
      this.flash();
      HoverButton.onDenied?.();
      return;
    }
    this.squashT = 0.22;
    this.opts.onActivate();
  }

  /** Brief red flash on the rim and face (a refused purchase). */
  flash(): void {
    this.flashT = 0.5;
    this.shakeT = 0.45;
  }

  /** Per frame. `baseY` is the resting height above the button's parent. */
  update(dt: number, time: number, camera: THREE.Camera, baseY: number): void {
    this.lift += ((this.hovered ? 0.35 : 0) - this.lift) * (1 - Math.exp(-dt * 12));
    this.scale += ((this.hovered ? 1.25 : 1) - this.scale) * (1 - Math.exp(-dt * 14));
    const y = baseY + Math.sin(time * 2.2 + this.phase) * 0.16 + this.lift;
    this.root.position.y = y;

    let sx = this.scale;
    let sy = this.scale;
    if (this.squashT > 0) {
      this.squashT = Math.max(0, this.squashT - dt);
      const k = Math.sin((this.squashT / 0.22) * Math.PI);
      sx *= 1 + 0.25 * k;
      sy *= 1 - 0.35 * k;
    }
    const wp = this.root.getWorldPosition(_v);
    // In a tight tunnel a closed portal can pass between the camera and dwarf.
    // Limit the artwork's projected size without moving its anchor or hit target.
    const near = this.state === 'locked' && !this.hovered
      ? THREE.MathUtils.clamp(camera.position.distanceTo(wp) / 12, 0.25, 1)
      : 1;
    const sz = (this.opts.size ?? 1) * near;
    this.coin.scale.set(sx * sz, sy * sz, this.scale * sz);
    let shake = 0;
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      shake = Math.sin(this.shakeT * 60) * 0.18 * (this.shakeT / 0.45);
    }
    this.coin.position.x = shake;

    // Turn to face the camera around Y.
    const parentYaw = this.root.parent ? this.root.parent.getWorldQuaternion(_q) : null;
    const yaw = Math.atan2(camera.position.x - wp.x, camera.position.z - wp.z);
    this.root.rotation.y = yaw - (parentYaw ? _e.setFromQuaternion(parentYaw, 'YXZ').y : 0);

    const pulse = this.state === 'ready' ? 0.35 + (Math.sin(time * 4 + this.phase) * 0.5 + 0.5) * 0.35 : 0.08;
    this.rimMat.emissiveIntensity = this.opts.toneDown ? (this.hovered ? 0.4 : 0.28) : this.hovered ? pulse + 0.3 : pulse;
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt);
      const k = this.flashT / 0.5;
      this.rimMat.emissive.copy(this.state === 'ready' ? (this.opts.danger ? DANGER_RIM : READY_RIM) : LOCKED_RIM).lerp(FLASH_RIM, k);
      this.rimMat.emissiveIntensity = Math.max(this.rimMat.emissiveIntensity, k * 1.4);
    }
    // Beam from the ground (local y = -y) to the coin.
    const beam = this.beam;
    beam.scale.set(1, Math.max(0.01, y - 0.9), 1);
    beam.position.y = -(y - 0.9) / 2 - 0.9;
    this.beamMat.opacity = this.state === 'ready' ? 0.18 : 0.06;
  }

  private drawFace(): void {
    const c = this.faceTex.image as HTMLCanvasElement;
    c.width = c.height = 384;
    const g = c.getContext('2d')!;
    g.scale(1.5, 1.5);
    const ready = this.state === 'ready';
    g.fillStyle = ready ? (this.opts.danger ? '#d92b3a' : '#ff8a2a') : '#6f6f6f';
    g.fillRect(0, 0, 256, 256);
    const face = g.createLinearGradient(0, 14, 0, 232);
    face.addColorStop(0, ready ? (this.opts.danger ? '#ffa0a4' : '#ffed93') : '#dfd5cf');
    face.addColorStop(1, ready ? (this.opts.danger ? '#df2e46' : '#ff9924') : '#76687d');
    g.fillStyle = face;
    g.beginPath();
    g.arc(128, 128, 112, 0, Math.PI * 2);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (!ready && this.opts.keepIconWhenLocked) g.globalAlpha = 0.8;
    g.font = '96px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    g.fillText(ready || this.opts.keepIconWhenLocked ? this.opts.icon : '🔒', 128, 104);
    g.globalAlpha = 1;
    g.fillStyle = ready ? (this.opts.danger ? '#661b32' : '#78350f') : '#3a3046';
    g.beginPath();
    g.roundRect(26, 150, 204, 64, 30);
    g.fill();
    g.font = '900 46px "Trebuchet MS", system-ui, sans-serif';
    g.fillStyle = '#fff9ea';
    g.fillText(this.label, 128, 185, 178);
    this.faceTex.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    (this.hitTarget.material as THREE.Material).dispose();
    this.rimMat.dispose();
    this.faceMat.dispose();
    this.faceTex.dispose();
    this.beamMat.dispose();
  }
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
