import * as THREE from 'three';
import { PLOT_BUTTON_HEIGHT, PLOT_SIZE, plotLayout, type PlotStateShape } from '@qztycoon/shared';
import { HoverButton, type ButtonInfo } from './HoverButton';
import { block, mat, cyl, C } from './blocks';
import { PALETTE } from './palette';
import { PlotDinos } from './PlotDinos';
import { Barn } from './Barn';
import { PlotStations, type StationsContext } from './PlotStations';
import type { Fx } from './Fx';
import { createBorders, type Borders } from './borders';
import { bakeStatic, distantPlot, isFlaggedStatic, type Baked } from './bake';
import { isFar, lod } from '../logic/lod';

/** Distance (blocks) beyond which a plot's animated machine parts are neither updated nor drawn. Set from the quality setting. */
export const plotLod = { liveDist: 80 };
const _wp = new THREE.Vector3();
let lastBakeAt = 0;

const TILES = 6;
const HALF = PLOT_SIZE / 2;

export interface PlotContext extends Omit<StationsContext, 'isMine'> {
  /** The local player's plot (-1 if none) and color, for the claim button and ghost preview. */
  myPlot(): number;
  myColor(): number;
  claim(index: number): void;
  /** The Dino Barn was clicked: open the Squad panel. */
  openSquad(): void;
  fx: Fx;
}

/** One forge plot: stone floor, glowing corner lanterns, a name sign, an owner banner and a claim button. */
export class PlotView {
  readonly group = new THREE.Group();
  readonly button: HoverButton;
  readonly stations: PlotStations;
  readonly dinos: PlotDinos;
  readonly barn: Barn;
  private readonly signTex: THREE.CanvasTexture;
  private readonly flag: THREE.Mesh;
  private readonly flagMat: THREE.MeshStandardMaterial;
  private readonly ghost: THREE.Mesh;
  private readonly ghostMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly lanternMat: THREE.MeshStandardMaterial;
  private state: PlotStateShape;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly borders: Borders;
  private bordersOn = false;
  private baked: Baked | null = null;
  private distant: ReturnType<typeof distantPlot> | null = null;
  private bakedKey = -1;
  private wantKey = -1;
  private far = false;
  private firstBake = true;
  private bakeWait = 0;
  private localVersion = 0;
  private readonly staticSet = new Set<THREE.Mesh>();

  constructor(
    readonly index: number,
    private readonly ctx: PlotContext,
  ) {
    this.state = { index, ownerId: '', ownerName: '', ownerColor: 0, reserved: false, owned: [], vault: 0, furnace: new Map() };
    const layout = plotLayout(index);
    this.group.position.set(layout.x, 0, layout.z);
    this.group.rotation.y = layout.rotY;

    const track = <T extends { dispose(): void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    // Floor: a grid of slightly varied stone tiles.
    const tileSize = PLOT_SIZE / TILES;
    const tileGeo = track(new THREE.BoxGeometry(tileSize - 0.12, 0.12, tileSize - 0.12));
    const tileMat = track(new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }));
    const tiles = track(new THREE.InstancedMesh(tileGeo, tileMat, TILES * TILES));
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    for (let i = 0; i < TILES; i++) {
      for (let j = 0; j < TILES; j++) {
        const k = i * TILES + j;
        m.makeTranslation(-HALF + tileSize * (i + 0.5), 0.06, -HALF + tileSize * (j + 0.5));
        tiles.setMatrixAt(k, m);
        const shade = ((i * 7 + j * 13 + index * 5) % 5) / 5;
        tiles.setColorAt(k, col.setHex(PALETTE.stone).lerp(new THREE.Color(PALETTE.stoneDark), shade * 0.7));
      }
    }
    tiles.receiveShadow = true;
    this.group.add(tiles);

    // Low curbs around the edge with an opening at the front (local -Z, toward the volcano).
    const curbMat = track(new THREE.MeshStandardMaterial({ color: PALETTE.rock, flatShading: true, roughness: 0.9 }));
    this.trimMat = track(new THREE.MeshStandardMaterial({ color: 0x9a9a9a, flatShading: true, roughness: 0.6 }));
    curbMat.userData.bake = this.trimMat.userData.bake = true;
    const curb = (w: number, d: number, x: number, z: number) => {
      const g = track(new THREE.BoxGeometry(w, 0.32, d));
      const mesh = new THREE.Mesh(g, curbMat);
      mesh.position.set(x, 0.16, z);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      const tg = track(new THREE.BoxGeometry(w, 0.06, d * 0.5));
      const trim = new THREE.Mesh(tg, this.trimMat);
      trim.position.set(x, 0.35, z);
      this.group.add(trim);
    };
    const gap = 4;
    const side = (PLOT_SIZE - gap) / 2;
    curb(side, 0.5, -HALF + side / 2, -HALF);
    curb(side, 0.5, HALF - side / 2, -HALF);
    curb(PLOT_SIZE, 0.5, 0, HALF);
    curb(0.5, PLOT_SIZE, -HALF, 0);
    curb(0.5, PLOT_SIZE, HALF, 0);

    // Corner pillars topped with glowing lava lanterns.
    const pillarGeo = track(new THREE.BoxGeometry(0.8, 1.6, 0.8));
    this.lanternMat = track(new THREE.MeshStandardMaterial({ color: PALETTE.lavaHot, emissive: PALETTE.lava, emissiveIntensity: 1.6 }));
    const caps = track(new THREE.InstancedMesh(track(new THREE.OctahedronGeometry(0.47)), this.lanternMat, 4));
    let corner = 0;
    this.group.add(caps);
    for (const [x, z] of [
      [-HALF, -HALF],
      [HALF, -HALF],
      [-HALF, HALF],
      [HALF, HALF],
    ] as const) {
      const pillar = new THREE.Mesh(pillarGeo, curbMat);
      pillar.position.set(x, 0.8, z);
      pillar.castShadow = true;
      caps.setMatrixAt(corner++, m.makeScale(0.85, 1.28, 0.85).setPosition(x, 2.03, z));
      this.group.add(pillar,
        block(1.04, 0.32, 1.04, mat(C.stoneDark), x, 0.2, z),
        block(0.98, 0.18, 0.98, mat(C.copper), x, 1.53, z),
        cyl(0.25, 0.64, 0.32, mat(0x453044), x, 2.58, z, 6),
        cyl(0.06, 0.19, 0.22, mat(C.gold), x, 2.84, z, 6));
      for (const side of [-1, 1]) {
        this.group.add(block(0.1, 0.94, 0.1, mat(C.ironDark), x + 0.36 * side, 2, z + 0.36 * side, 0));
      }
    }

    // Name sign beside the entrance, facing the volcano.
    const woodMat = track(new THREE.MeshStandardMaterial({ color: PALETTE.wood, flatShading: true, roughness: 0.85 }));
    woodMat.userData.bake = true;
    const postGeo = track(new THREE.BoxGeometry(0.22, 2.2, 0.22));
    const signX = -gap / 2 - 1.6;
    for (const dx of [-1.1, 1.1]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(signX + dx, 1.1, -HALF - 0.6);
      post.castShadow = true;
      this.group.add(post);
    }
    this.signTex = track(new THREE.CanvasTexture(document.createElement('canvas')));
    this.signTex.colorSpace = THREE.SRGBColorSpace;
    const signFace = track(new THREE.MeshStandardMaterial({ map: this.signTex, roughness: 0.8 }));
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 1.25, 0.14)), woodMat);
    const lettering = new THREE.Mesh(track(new THREE.PlaneGeometry(2.8, 1.25)), signFace);
    lettering.position.set(signX, 1.75, -HALF - 0.675);
    lettering.rotation.y = Math.PI;
    this.group.add(lettering);
    board.position.set(signX, 1.75, -HALF - 0.6);
    board.castShadow = true;
    this.group.add(board);
    // Brass fittings and a terracotta rain hood frame the painted sign.
    this.group.add(block(3.18, 0.21, 0.52, mat(C.brick), signX, 2.48, -HALF - 0.6));
    for (const side of [-1, 1]) {
      this.group.add(block(0.36, 0.56, 0.36, mat(C.stoneDark), signX + 1.1 * side, 0.28, -HALF - 0.6));
      this.group.add(block(0.12, 0.12, 0.24, mat(C.gold), signX + 1.27 * side, 1.76, -HALF - 0.6));
    }

    // Banner pole on the other side of the entrance; the flag shows the owner's color.
    const poleX = gap / 2 + 1.2;
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.11, 4.6, 8)), woodMat);
    pole.position.set(poleX, 2.3, -HALF - 0.4);
    pole.castShadow = true;
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 10, 8)), this.lanternMat);
    knob.position.set(poleX, 4.65, -HALF - 0.4);
    this.group.add(pole, knob);
    for (const side of [-1, 1]) {
      const marker = block(0.16, 0.04, 1.3, this.trimMat, side * 0.5, 0.15, -HALF + 0.58, 0);
      marker.rotation.y = -side * 0.88;
      this.group.add(marker);
    }
    const flagGeo = track(new THREE.BoxGeometry(1.8, 1.1, 0.06, 6, 1, 1));
    flagGeo.translate(0.9, 0, 0); // hinge at the pole
    this.flagMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }));
    this.flag = new THREE.Mesh(flagGeo, this.flagMat);
    this.flag.position.set(poleX + 0.08, 3.85, -HALF - 0.4);
    this.flag.castShadow = true;
    this.flag.visible = false;
    this.ghostMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }));
    this.ghost = new THREE.Mesh(flagGeo, this.ghostMat);
    this.ghost.position.copy(this.flag.position);
    this.ghost.visible = false;
    this.group.add(this.flag, this.ghost);

    // Claim button floating over the middle of the plot.
    this.button = new HoverButton({
      icon: '🚩',
      label: 'CLAIM',
      info: () => this.buttonInfo(),
      onActivate: () => this.ctx.claim(this.index),
      onHoverChange: (h) => {
        this.ghost.visible = h && this.ctx.myPlot() < 0 && this.isFree();
        this.ghostMat.color.setHex(this.ctx.myColor());
      },
    });
    this.group.add(this.button.root);

    this.borders = createBorders();
    this.borders.group.visible = false;
    this.group.add(this.borders.group);
    this.stations = new PlotStations(this.group, index, { ...ctx, isMine: () => ctx.myPlot() === index });
    this.dinos = new PlotDinos(this.group, ctx.fx);
    this.barn = new Barn(this.group, { isMine: () => ctx.myPlot() === index, openSquad: () => ctx.openSquad(), addButton: (b) => ctx.addButton(b), removeButton: (b) => ctx.removeButton(b) });
    this.dinos.onResting = (list) => this.barn.setResting(list);
    this.redraw();
  }

  private isFree(): boolean {
    return !this.state.ownerId && !this.state.reserved;
  }

  private buttonInfo(): ButtonInfo {
    const title = `Plot ${this.index + 1}`;
    if (this.ctx.myPlot() >= 0) {
      return { title, body: 'A free forge plot.', action: 'You already have a plot', state: 'locked' };
    }
    return {
      title,
      body: 'A free forge plot. Claim it and your forge will be built here.',
      action: 'Click or press E to claim',
      state: 'ready',
    };
  }

  setState(s: PlotStateShape): void {
    // Production patches touch the vault and furnace regularly. Only ownership changes
    // affect the sign, trim or barn. Station changes carry their own structure version.
    const prev = this.state;
    this.state = { ...s };
    if (prev.ownerId !== s.ownerId || prev.ownerColor !== s.ownerColor ||
        prev.ownerName !== s.ownerName || prev.reserved !== s.reserved) this.redraw();
    this.stations.setState(s);
    this.bordersOn = !!s.ownerName && this.stations.hasBorders;
  }

  /** Re-evaluate things that depend on which plot is mine (call when myPlot changes). */
  refresh(): void {
    this.stations.setState(this.state);
    this.barn.setState(!!this.state.ownerId, this.ctx.myPlot() === this.index, this.state.ownerName);
  }

  private redraw(): void {
    const free = this.isFree();
    const owned = !!this.state.ownerId;
    this.button.root.visible = free;
    this.button.enabled = free;
    this.flag.visible = !free;
    if (!free) {
      this.flagMat.color.setHex(this.state.ownerColor);
      this.flagMat.opacity = this.state.reserved ? 0.55 : 1;
      this.flagMat.transparent = this.state.reserved;
      this.ghost.visible = false;
    }
    this.localVersion++;
    this.barn.setState(owned, this.ctx.myPlot() === this.index, this.state.ownerName);
    this.trimMat.color.setHex(owned ? this.state.ownerColor : this.state.reserved ? 0x777777 : 0x9a9a9a);
    this.trimMat.emissive.setHex(owned ? this.state.ownerColor : 0x000000);
    this.trimMat.emissiveIntensity = owned ? 0.35 : 0;
    this.drawSign();
    this.borders.setColor(this.state.ownerColor || 0x6cc8ff);
  }

  /** Plot has the Borders upgrade. */
  get hasBorders(): boolean {
    return this.bordersOn;
  }

  private drawSign(): void {
    const c = this.signTex.image as HTMLCanvasElement;
    c.width = 512;
    c.height = 228;
    const g = c.getContext('2d')!;
    g.fillStyle = '#9a6a45';
    g.fillRect(0, 0, 512, 228);
    g.strokeStyle = '#5e3b25';
    g.lineWidth = 14;
    g.strokeRect(7, 7, 498, 214);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#3a2416';
    g.font = '800 48px system-ui, sans-serif';
    g.fillText(`Plot ${this.index + 1}`, 256, 62);
    const free = this.isFree();
    g.font = free ? 'italic 700 40px system-ui, sans-serif' : '900 52px system-ui, sans-serif';
    g.fillStyle = free ? '#5a3a24' : '#fff4e0';
    const text = free ? 'Free to claim' : this.state.reserved ? `${this.state.ownerName} (away)` : this.state.ownerName;
    if (!free) {
      g.lineWidth = 10;
      g.strokeStyle = '#3a2416';
      g.strokeText(text, 256, 150, 470);
    }
    g.fillText(text, 256, 150, 470);
    this.signTex.needsUpdate = true;
  }

  update(dt: number, time: number, camera: THREE.Camera): void {
    if (this.button.root.visible) {
      this.button.setState(this.ctx.myPlot() >= 0 ? 'locked' : 'ready');
      this.button.update(dt, time, camera, PLOT_BUTTON_HEIGHT);
    }
    // Flag flutter.
    const flutter = Math.sin(time * 3 + this.index) * 0.12;
    this.flag.rotation.y = flutter;
    this.ghost.rotation.y = flutter;
    this.updateLod(dt, camera);
    this.stations.update(dt, time, camera);
    this.barn.button.root.visible = this.barn.group.visible && (!this.far || this.ctx.myPlot() === this.index);
    if (this.barn.button.root.visible) this.barn.update(dt, time, camera);
    if (this.borders.group.visible) this.borders.update(time, this.ctx.myPlot() === this.index);
    this.lanternMat.emissiveIntensity = 1.4 + Math.sin(time * 2 + this.index) * 0.3;
  }

  /** Far plots stop animating; the static parts of the plot are merged into a few meshes (see bake.ts). */
  private updateLod(dt: number, camera: THREE.Camera): void {
    this.group.getWorldPosition(_wp);
    const d2 = (camera.position.x - _wp.x) ** 2 + (camera.position.z - _wp.z) ** 2;
    this.far = isFar(this.far, d2, plotLod.liveDist);
    const key = this.stations.structureVersion * 4096 + this.localVersion;
    if (key !== this.wantKey) {
      this.wantKey = key;
      this.baked?.dispose();
      this.distant?.dispose();
      this.distant = null;
      this.baked = null;
      this.bakedKey = -1;
      this.bakeWait = this.firstBake ? 0 : 0.35;
    }
    if (!lod.enabled) {
      // Dev switch: show the plain, unbaked plot.
      if (this.baked) {
        this.baked.dispose();
        this.distant?.dispose();
        this.distant = null;
        this.baked = null;
        this.bakedKey = -1;
        this.wantKey = -1;
      }
    } else if (this.bakedKey !== this.wantKey) {
      this.bakeWait -= dt;
      const now = performance.now();
      if (this.bakeWait <= 0 && this.stations.settled && now - lastBakeAt > 25) {
        lastBakeAt = now;
        this.stations.setFar(false); // far machines are hidden: show them for the merge
        this.firstBake = false;
        this.staticSet.clear();
        this.stations.staticMeshes(this.staticSet);
        this.baked = bakeStatic(this.group, (m) => this.staticSet.has(m) || isFlaggedStatic(m));
        if (this.baked) {
          this.distant = distantPlot(this.group, this.baked.sources);
          this.group.add(this.baked.group, this.distant.group);
        }
        this.bakedKey = this.wantKey;
      }
    }
    // Keep the original model on screen until its replacement is ready.
    if (this.baked) this.baked.group.visible = !this.far;
    if (this.distant) this.distant.group.visible = this.far;
    this.stations.setFar(this.far && !!this.distant);
    this.borders.group.visible = this.bordersOn && !this.far;
  }

  /** Dev hook: how many meshes are baked and how many baked meshes replace them. */
  get bakeStats(): { sources: number; merged: number } {
    return { sources: this.baked?.sources.length ?? 0, merged: this.baked?.group.children.length ?? 0 };
  }

  dispose(): void {
    this.baked?.dispose();
    this.distant?.dispose();
    this.stations.dispose();
    this.dinos.dispose();
    this.barn.dispose();
    this.borders.dispose();
    this.button.dispose();
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
  }
}
