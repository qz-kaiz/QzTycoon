import * as THREE from 'three';
import { DINO_BY_ID, PLOT_ROAM_MAX } from '@qztycoon/shared';
import { BARN, barnCardBody, barnLabel } from '../logic/barn';
import type { RoamEntry } from '../logic/dinos';
import { block, C, ball, mat } from './blocks';
import { HoverButton, type ButtonInfo } from './HoverButton';

const BARN_RED = 0xc8503f;
const BARN_RED_DARK = 0xa63f33;
const TRIM = 0xfff1d6;
const HAY = 0xf2c75c;
const HAY_DARK = 0xd7a93e;
const DINO_GREEN = 0x6fcf6a;
const BUTTON_HEIGHT = 4.9;

export interface BarnContext {
  /** True while the local player owns this plot. */
  isMine(): boolean;
  openSquad(): void;
  addButton(b: HoverButton): void;
  removeButton(b: HoverButton): void;
}

/**
 * The Dino Barn: a small cute barn (red walls, white trim, a hay loft and a dino-head sign) in a corner of every claimed
 * plot. Dinos beyond the plot's roaming limit rest inside; its hover card says how many and which species. Built from the
 * shared flagged materials, so the plot bakes it with the other static meshes.
 */
export class Barn {
  readonly group = new THREE.Group();
  readonly button: HoverButton;
  private resting: RoamEntry[] = [];
  private shown = false;
  private added = false;
  private mine = false;
  private ownerName = '';
  private label = 'BARN';

  constructor(
    parent: THREE.Group,
    private readonly ctx: BarnContext,
  ) {
    const g = this.group;
    g.position.set(BARN.x, 0, BARN.z);
    g.rotation.y = BARN.rotY;
    g.scale.setScalar(BARN.scale);
    const wall = mat(BARN_RED);
    const wallDark = mat(BARN_RED_DARK);
    const trim = mat(TRIM);
    const wood = mat(C.woodDark);
    const roof = mat(C.wood);
    const hay = mat(HAY);
    const hayDark = mat(HAY_DARK);
    const green = mat(DINO_GREEN);
    // Local +Z is the door side. Footprint 3.2 wide (x) by 2.8 deep (z).
    g.add(block(3.4, 0.18, 3.0, mat(C.stoneDark), 0, 0.09, 0, 0.05));
    g.add(block(3.2, 1.7, 2.8, wall, 0, 1.03, 0, 0.08));
    // Planks: darker vertical stripes on the front and sides.
    for (let i = 0; i < 4; i++) {
      const x = -1.2 + i * 0.8;
      g.add(block(0.12, 1.5, 0.05, wallDark, x, 1.03, 1.42, 0.02));
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.add(block(0.05, 1.5, 0.12, wallDark, s * 1.62, 1.03, -0.9 + i * 0.9, 0.02));
    // Corner posts.
    for (const x of [-1.62, 1.62]) for (const z of [-1.42, 1.42]) g.add(block(0.2, 1.8, 0.2, trim, x, 1.08, z, 0.04));
    // Double doors with white X braces, set into the front wall.
    g.add(block(1.5, 1.35, 0.08, wood, 0, 0.86, 1.42, 0.03));
    for (const s of [-1, 1]) {
      g.add(block(0.68, 1.22, 0.1, wall, s * 0.37, 0.86, 1.46, 0.03));
      for (const r of [-0.62, 0.62]) {
        const brace = block(0.9, 0.09, 0.05, trim, s * 0.37, 0.86, 1.53, 0.02);
        brace.rotation.z = r;
        g.add(brace);
      }
      g.add(block(0.66, 0.08, 0.06, trim, s * 0.37, 1.48, 1.53, 0.02));
      g.add(ball(0.05, mat(C.gold), s * 0.1, 0.86, 1.55));
    }
    // Hay loft window with a little hay pile.
    g.add(block(0.9, 0.7, 0.08, wood, 0, 2.1, 1.38, 0.03));
    g.add(block(0.74, 0.54, 0.1, mat(0x3a2a22), 0, 2.1, 1.42, 0.02));
    g.add(block(0.62, 0.2, 0.12, hay, 0, 1.94, 1.45, 0.05));
    // Gable front/back (a stepped triangle) and the roof: two tilted slabs.
    g.add(block(2.8, 0.45, 0.2, wall, 0, 1.95, 1.3, 0.04));
    g.add(block(1.9, 0.5, 0.2, wall, 0, 2.4, 1.3, 0.04));
    g.add(block(0.9, 0.45, 0.2, wall, 0, 2.82, 1.3, 0.04));
    g.add(block(2.8, 0.45, 0.2, wall, 0, 1.95, -1.3, 0.04));
    g.add(block(1.9, 0.5, 0.2, wall, 0, 2.4, -1.3, 0.04));
    g.add(block(0.9, 0.45, 0.2, wall, 0, 2.82, -1.3, 0.04));
    const slope = 0.62;
    for (const s of [-1, 1]) {
      const slab = block(1.95, 0.16, 3.2, roof, s * 0.82, 2.58, 0, 0.05);
      slab.rotation.z = -s * slope;
      g.add(slab);
      const edge = block(0.12, 0.2, 3.3, wood, s * 1.62, 1.83, 0, 0.03);
      g.add(edge);
    }
    g.add(block(0.2, 0.14, 3.3, wood, 0, 3.06, 0, 0.04));
    // Scalloped shingle courses follow the roof pitch. Trim both gables so the
    // barn remains recognisable from the conveyor side of a busy plot.
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        const x = 0.32 + row * 0.55;
        const shingle = block(0.76, 0.13, 3.32, mat(row % 2 ? 0x543440 : 0x693849),
          side * x, 3.29 - x * Math.tan(slope), 0, 0.055);
        shingle.rotation.z = -side * (slope - 0.06);
        g.add(shingle);
      }
      for (const end of [-1, 1]) {
        const verge = block(2.18, 0.17, 0.12, trim, side * 0.86, 2.57, end * 1.67, 0.04);
        verge.rotation.z = -side * slope;
        g.add(verge);
      }
      g.add(block(0.1, 0.82, 1.04, wood, side * 1.63, 1.1, 0));
      g.add(block(0.12, 0.64, 0.88, mat(0xffac47, 0.7), side * 1.64, 1.1, 0));
      g.add(block(0.16, 0.74, 0.09, trim, side * 1.66, 1.1, 0, 0));
      g.add(block(0.16, 0.09, 0.97, trim, side * 1.66, 1.1, 0, 0));
    }
    g.add(block(0.28, 0.23, 3.55, mat(C.copper), 0, 3.21, 0));
    g.add(block(1.4, 1.18, 0.09, wood, 0, 1.08, -1.43));
    for (let j = -1; j <= 1; j++) g.add(block(0.34, 0.94, 0.11, mat(0xffb755, 0.52), j * 0.41, 1.08, -1.46));
    // Dino-head sign above the doors: a chunky green head with snout, eyes, teeth and back spikes.
    const sign = new THREE.Group();
    sign.add(block(1.0, 0.62, 0.5, green, 0, 0, 0, 0.1));
    sign.add(block(0.66, 0.4, 0.5, green, 0, -0.1, 0.42, 0.08));
    for (const s of [-1, 1]) {
      sign.add(ball(0.12, mat(0xffffff), s * 0.3, 0.16, 0.26));
      sign.add(ball(0.06, mat(0x2d2630), s * 0.3, 0.16, 0.36));
      sign.add(block(0.09, 0.09, 0.07, mat(0x4aa84a), s * 0.12, -0.02, 0.69, 0.02));
    }
    for (let i = 0; i < 3; i++) sign.add(block(0.1, 0.07, 0.1, trim, -0.18 + i * 0.18, -0.34, 0.6, 0.02));
    for (let i = 0; i < 3; i++) sign.add(block(0.18, 0.2, 0.16, mat(0xff9f43), 0, 0.38 + i * 0.0, -0.16 + i * 0.16, 0.04));
    sign.position.set(0, 3.7, 0.6);
    sign.scale.setScalar(0.8);
    g.add(sign);
    g.add(block(0.14, 0.7, 0.14, wood, 0, 3.35, 0.6, 0.03));
    // Hay bales and a feed trough beside the door.
    g.add(block(0.8, 0.5, 0.55, hay, -1.7, 0.43, 1.9, 0.08));
    g.add(block(0.82, 0.08, 0.57, hayDark, -1.7, 0.43, 1.9, 0.03));
    g.add(block(0.7, 0.44, 0.5, hay, -1.55, 0.9, 1.88, 0.08));
    g.add(block(1.0, 0.3, 0.4, wood, 1.8, 0.2, 1.9, 0.05));
    g.add(block(0.86, 0.1, 0.3, hay, 1.8, 0.38, 1.9, 0.03));

    // E targets the barn from just outside its doors, so the furnace in front of it doesn't win.
    const door = new THREE.Object3D();
    door.position.set(0, 0, 2.2);
    g.add(door);
    this.button = new HoverButton({
      icon: '🦖',
      label: 'BARN',
      info: () => this.info(),
      onActivate: () => {
        if (this.mine) this.ctx.openSquad();
      },
      keepIconWhenLocked: true,
      size: 0.9,
      anchor: door,
    });
    this.button.root.position.set(0, 0, 0);
    g.add(this.button.root);
    g.visible = false;
    parent.add(g);
  }

  private info(): ButtonInfo {
    const names = this.resting.map((e) => DINO_BY_ID.get(e.id)?.name ?? e.id);
    const body = barnCardBody(this.resting.length, names, PLOT_ROAM_MAX, this.mine);
    return {
      title: this.mine ? 'Dino Barn' : `${this.ownerName ? `${this.ownerName}'s ` : ''}Dino Barn`,
      body,
      action: this.mine ? 'Click or press E to manage your squad' : 'Only the owner can open it',
      state: this.mine ? 'ready' : 'locked',
    };
  }

  /** The dinos resting inside right now (strongest first). */
  setResting(list: readonly RoamEntry[]): void {
    this.resting = [...list];
    this.label = barnLabel(list.length);
  }

  get restingCount(): number {
    return this.resting.length;
  }

  /** Show the barn (claimed plot) and register its button; `mine` lets the owner open the Squad panel. */
  setState(shown: boolean, mine: boolean, ownerName: string): void {
    this.shown = shown;
    this.mine = mine;
    this.ownerName = ownerName;
    this.group.visible = shown;
    this.button.root.visible = shown;
    this.button.enabled = shown;
    if (shown && !this.added) {
      this.ctx.addButton(this.button);
      this.added = true;
    } else if (!shown && this.added) {
      this.ctx.removeButton(this.button);
      this.added = false;
    }
  }

  update(dt: number, time: number, camera: THREE.Camera): void {
    if (!this.shown) return;
    this.button.setState(this.mine ? 'ready' : 'locked', this.label);
    this.button.update(dt, time, camera, BUTTON_HEIGHT / BARN.scale);
  }

  dispose(): void {
    if (this.added) this.ctx.removeButton(this.button);
    this.added = false;
    this.button.dispose();
    this.group.removeFromParent();
  }
}
