import { PLAYER_WALK_SPEED } from '@forgefall/shared';

/** Keyboard (WASD/arrows) movement relative to camera yaw, plus camera-yaw controls. */
export class Input {
  private readonly down = new Set<string>();
  private dragging = false;
  /** Accumulated yaw change requested by the user this frame (radians). */
  yawDelta = 0;

  constructor(private readonly canvas: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.down.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };
  private onBlur = () => {
    this.down.clear();
    this.dragging = false;
  };
  private onPointerDown = (e: PointerEvent) => {
    this.dragging = true;
    this.canvas.setPointerCapture?.(e.pointerId);
  };
  private onPointerMove = (e: PointerEvent) => {
    if (this.dragging) this.yawDelta -= e.movementX * 0.006;
  };
  private onPointerUp = () => {
    this.dragging = false;
  };

  /** Consume yaw change for this frame (keyboard Q/E plus mouse drag). */
  consumeYaw(dt: number): number {
    let d = this.yawDelta;
    this.yawDelta = 0;
    if (this.down.has('KeyQ')) d += dt * 1.8;
    if (this.down.has('KeyE')) d -= dt * 1.8;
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
  }
}
