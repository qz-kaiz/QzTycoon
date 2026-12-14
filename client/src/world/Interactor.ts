import * as THREE from 'three';
import { BUTTON_RANGE } from '@qztycoon/shared';
import type { HoverButton } from './HoverButton';

/** If the pointer isn't on a button, one this close to the player is targeted automatically (E to use). */
const AUTO_TARGET_RANGE = 4.5;
const CLICK_MAX_MOVE_PX = 6;
const CLICK_MAX_MS = 450;

/**
 * Picks the button under the mouse (within BUTTON_RANGE of the player), or the nearest one when
 * the player stands right next to it, and fires it on click or E.
 */
export class Interactor {
  private readonly buttons = new Set<HoverButton>();
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly targets: THREE.Mesh[] = [];
  private readonly hits: THREE.Intersection[] = [];
  private readonly wp = new THREE.Vector3();
  private pointerInside = false;
  private down: { id: number; x: number; y: number; t: number } | null = null;
  private clickQueued = false;
  private useQueued = false;
  private hovered: HoverButton | null = null;
  private hoveredByPointer = false;
  /** Disabled while menus are open. */
  active = false;
  /** Set while a pointer press began on something that must not click a button (a name tag). */
  blockClick = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
  ) {
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerleave', this.onLeave);
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey);
  }

  add(b: HoverButton): void {
    this.buttons.add(b);
    this.byTarget.set(b.hitTarget, b);
  }

  private readonly byTarget = new Map<THREE.Object3D, HoverButton>();

  remove(b: HoverButton): void {
    this.buttons.delete(b);
    this.byTarget.delete(b.hitTarget);
    if (this.hovered === b) this.setHovered(null, false);
  }

  get current(): HoverButton | null {
    return this.hovered;
  }

  update(player: THREE.Vector3 | null): HoverButton | null {
    if (!this.active || !player) {
      this.setHovered(null, false);
      this.clickQueued = this.useQueued = false;
      return null;
    }
    const { targets, hits, wp } = this;
    targets.length = hits.length = 0;
    let nearest: HoverButton | null = null;
    let nearestDist = Infinity;
    for (const b of this.buttons) {
      if (!b.enabled || !b.root.visible) continue;
      b.anchor.getWorldPosition(wp);
      const d = Math.hypot(wp.x - player.x, wp.z - player.z);
      if (d > BUTTON_RANGE) continue;
      targets.push(b.hitTarget);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = b;
      }
    }

    let next: HoverButton | null = null;
    let byPointer = false;
    // Touch pointers leave immediately after pointerup, before the next frame.
    if ((this.pointerInside || this.clickQueued) && targets.length > 0) {
      this.camera.updateMatrixWorld();
      for (const target of targets) target.updateWorldMatrix(true, false);
      this.ray.setFromCamera(this.ndc, this.camera);
      const hit = this.ray.intersectObjects(targets, false, hits)[0];
      if (hit) {
        next = this.byTarget.get(hit.object) ?? null;
        byPointer = !!next;
      }
    }
    if (!next && nearest && nearestDist <= AUTO_TARGET_RANGE) next = nearest;
    this.setHovered(next, byPointer);

    if (this.hovered && ((this.clickQueued && this.hoveredByPointer) || this.useQueued)) this.hovered.activate();
    this.clickQueued = this.useQueued = false;
    return this.hovered;
  }

  private setHovered(b: HoverButton | null, byPointer: boolean): void {
    if (b === this.hovered && byPointer === this.hoveredByPointer) return;
    this.hoveredByPointer = byPointer;
    this.canvas.style.cursor = b && byPointer ? 'pointer' : '';
    if (b === this.hovered) return;
    this.hovered?.setHovered(false);
    this.hovered = b;
    b?.setHovered(true);
  }

  private onMove = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.pointerInside = true;
  };
  private onLeave = () => {
    this.pointerInside = false;
  };
  private onDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || !this.active) return;
    this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    this.onMove(e);
  };
  private onCancel = (e: PointerEvent) => {
    if (this.down?.id === e.pointerId) this.down = null;
  };
  private onUp = (e: PointerEvent) => {
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    this.down = null;
    if (this.blockClick) {
      this.blockClick = false;
      return;
    }
    if (e.target === this.canvas && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= CLICK_MAX_MOVE_PX && performance.now() - d.t <= CLICK_MAX_MS) {
      this.onMove(e);
      this.clickQueued = true;
    }
  };
  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'KeyE' && !e.repeat) this.useQueued = true;
  };

  dispose(): void {
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey);
  }
}
