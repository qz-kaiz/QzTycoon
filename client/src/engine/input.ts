import { PLAYER_WALK_SPEED } from '@qztycoon/shared';

/** Keyboard (WASD/arrows) movement relative to camera yaw, Space to jump, mouse drag/wheel for the camera. */
export class Input {
  private readonly down = new Set<string>();
  private dragging = false;
  /** Accumulated yaw/pitch change requested by the user since the last frame (radians). */
  yawDelta = 0;
  pitchDelta = 0;
  /** Accumulated wheel zoom factor since the last frame (1 = no change). */
  zoomFactor = 1;
  /** Camera drag speed multiplier (Settings). */
  sensitivity = 1;
  /** Set when jump is pressed; cleared by consumeJump(). */
  private jumpQueued = false;
  /** Return true to stop a pointer press from starting a camera drag (e.g. it began on a rock). */
  dragFilter: ((e: PointerEvent) => boolean) | null = null;

  constructor(private readonly canvas: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Space' && !e.repeat) this.jumpQueued = true;
    this.down.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };
  private onBlur = () => {
    this.down.clear();
    this.dragging = false;
    this.jumpQueued = false;
  };
  private onPointerDown = (e: PointerEvent) => {
    if (this.dragFilter?.(e)) return;
    this.dragging = true;
    this.canvas.setPointerCapture?.(e.pointerId);
  };
  private onPointerMove = (e: PointerEvent) => {
    if (this.dragging) {
      this.yawDelta -= e.movementX * 0.006 * this.sensitivity;
      this.pitchDelta += e.movementY * 0.005 * this.sensitivity;
    }
  };
  private onPointerUp = () => {
    this.dragging = false;
  };
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoomFactor *= Math.exp(e.deltaY * 0.0012);
  };

  /** Forget held keys (e.g. when the chat box takes focus). */
  clear(): void {
    this.down.clear();
    this.jumpQueued = false;
  }

  /** True once per Space press. */
  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  /** Consume pitch change (mouse drag up/down) for this frame. */
  consumePitch(): number {
    const d = this.pitchDelta;
    this.pitchDelta = 0;
    return d;
  }

  /** Consume the wheel zoom factor for this frame. */
  consumeZoom(): number {
    const z = this.zoomFactor;
    this.zoomFactor = 1;
    return z;
  }

  /** Consume yaw change (mouse drag) for this frame. */
  consumeYaw(): number {
    const d = this.yawDelta;
    this.yawDelta = 0;
    return d;
  }

  /**
   * Writes the desired world-space velocity (blocks/s) into `out` as [vx, vz]; returns true if moving.
   * Forward (W) points away from the camera.
   */
  getVelocity(cameraYaw: number, out: { x: number; z: number }): boolean {
    let f = 0;
    let r = 0;
    if (this.down.has('KeyW') || this.down.has('ArrowUp')) f += 1;
    if (this.down.has('KeyS') || this.down.has('ArrowDown')) f -= 1;
    if (this.down.has('KeyD') || this.down.has('ArrowRight')) r += 1;
    if (this.down.has('KeyA') || this.down.has('ArrowLeft')) r -= 1;
    if (f === 0 && r === 0) {
      out.x = 0;
      out.z = 0;
      return false;
    }
    const len = Math.hypot(f, r);
    f /= len;
    r /= len;
    // Camera looks toward (-sin yaw, -cos yaw); right vector is (cos yaw, -sin yaw).
    const s = Math.sin(cameraYaw);
    const c = Math.cos(cameraYaw);
    out.x = (-s * f + c * r) * PLAYER_WALK_SPEED;
    out.z = (-c * f - s * r) * PLAYER_WALK_SPEED;
    return true;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }
}
