import * as THREE from 'three';
import {
  DINO_BY_ID,
  DINO_MAX_LEVEL,
  DINO_SHOP_POS,
  RARITY_INFO,
  dinoLevel,
  dinoPower,
  formatCash,
  shopFor,
  shopPrice,
  shopRefusal,
  type DinoDef,
} from '@qztycoon/shared';
import { DINO_WORLD_SCALE, DinoRig, speciesSize, type Pose } from '../entities/dino/DinoModel';
import { ball, block, C, cyl, mat } from './blocks';
import { HoverButton, type ButtonInfo } from './HoverButton';
import { bakeStatic, isFlaggedStatic } from './bake';
import { lod, lodD2 } from '../logic/lod';

export interface DinoShopContext {
  cash(): number;
  boughtToday(): readonly string[];
  copies(id: string): number;
  buy(id: string): void;
  addButton(b: HoverButton): void;
  removeButton(b: HoverButton): void;
}

interface Slot {
  def: DinoDef;
  rig: DinoRig;
  button: HoverButton;
  holder: THREE.Group;
  spin: number;
  focus: number;
  copies: number;
  affordable: boolean;
  bought: boolean;
}

const SPACING = 2.7;
const FIT_LENGTH = 2.7;
const AWNING = [0xe5484d, 0xfff3d6];

/**
 * The Dino Shop stall on the plot ring: a striped awning, a sign and the day's four dinos standing
 * on pedestals (their real models, slowly turning), each with a hovering buy button.
 */
export class DinoShop {
  readonly group = new THREE.Group();
  private slots: Slot[] = [];
  private day = '';
  private readonly signTex: THREE.CanvasTexture;
  private readonly owned: { dispose(): void }[] = [];

  constructor(private readonly ctx: DinoShopContext) {
    this.group.position.set(DINO_SHOP_POS.x, 0, DINO_SHOP_POS.z);
    this.group.rotation.y = Math.atan2(-DINO_SHOP_POS.x, -DINO_SHOP_POS.z);
    this.signTex = new THREE.CanvasTexture(document.createElement('canvas'));
    this.signTex.colorSpace = THREE.SRGBColorSpace;
    this.owned.push(this.signTex);
    this.buildStall();
    // The stall never moves: merge it into a few meshes (the dinos and buttons are added later and stay live).
    const baked = bakeStatic(this.group, isFlaggedStatic);
    if (baked) {
      this.group.add(baked.group);
      this.owned.push(baked);
    }
  }

  private buildStall(): void {
    const g = this.group;
    const wood = mat(C.wood);
    const dark = mat(C.woodDark);
    const sand = mat(0xdcc08a);
    // Plaza and back wall.
    g.add(block(10.6, 0.18, 6.4, sand, 0, 0.09, 0.2, 0.08));
    g.add(block(10.2, 5.2, 0.3, wood, 0, 2.7, -2.7, 0.07));
    for (let i = 0; i < 9; i++) g.add(block(0.08, 5.0, 0.34, dark, -4.4 + i * 1.1, 2.7, -2.7, 0.02));
    // Posts and counter.
    for (const x of [-5, 5]) {
      for (const y of [0.5, 4.36]) g.add(block(0.48, 0.22, 0.48, mat(0xeaad59), x, y, 2.5, 0.04));
      g.add(block(0.34, 5.0, 0.34, dark, x, 2.5, 2.5, 0.06));
      g.add(block(0.34, 6.0, 0.34, dark, x, 3.0, -2.6, 0.06));
    }
    g.add(block(10.0, 0.9, 0.9, wood, 0, 0.6, -1.8, 0.08));
    g.add(block(10.2, 0.14, 1.1, dark, 0, 1.1, -1.8, 0.05));
    // Crates of bones on the counter.
    for (const x of [-4, 4]) {
      g.add(block(0.9, 0.5, 0.7, dark, x, 1.4, -1.8, 0.06));
      g.add(block(0.7, 0.1, 0.12, mat(0xf4ead2), x, 1.72, -1.8, 0.04));
      g.add(ball(0.16, mat(0xf4ead2), x + 0.2, 1.75, -1.7));
    }
    // Striped awning sloping down toward the customers.
    const slope = Math.atan2(1.0, 5.6);
    for (let i = 0; i < 10; i++) {
      const w = block(1.06, 0.1, 5.8, mat(AWNING[i % 2]!), -4.77 + i * 1.06, 5.5, -0.1, 0.03);
      w.rotation.x = slope;
      g.add(w);
    }
    for (let i = 0; i < 10; i++) g.add(block(1.06, 0.34, 0.1, mat(AWNING[i % 2]!), -4.77 + i * 1.06, 4.78, 2.75, 0.03));
    // Sign above the awning's front.
    const signMat = new THREE.MeshBasicMaterial({ map: this.signTex, toneMapped: false });
    this.owned.push(signMat);
    g.add(block(5.65, 1.72, 0.26, dark, 0, 7, -2.5, 0.08));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.5), signMat);
    this.owned.push(sign.geometry);
    sign.position.set(0, 7, -2.35);
    g.add(sign);
    g.add(cyl(0.06, 0.06, 1.3, dark, -2.2, 6.3, -2.45, 6), cyl(0.06, 0.06, 1.3, dark, 2.2, 6.3, -2.45, 6));
    // Bunting along the front of the awning.
    const colors = [0xff9f43, 0x3bceac, 0xffd23f, 0xee4266, 0x7a4aa8];
    for (let i = 0; i < 12; i++) {
      const f = block(0.34, 0.34, 0.05, mat(colors[i % colors.length]!), -4.4 + i * 0.8, 4.89, 2.84, 0.02);
      f.rotation.z = Math.PI / 4;
      g.add(f);
    }
    // Pedestals.
    const pedColors = [0x9e9e9e, 0x5cb85c, 0x3b8beb, 0xa259e6];
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * SPACING;
      g.add(cyl(0.95, 1.1, 0.42, mat(0xcdbfa8), x, 0.38, 0.9, 12));
      g.add(cyl(1.07, 1.12, 0.12, dark, x, 0.24, 0.9, 12));
      g.add(cyl(0.99, 0.99, 0.09, mat(0xffd178), x, 0.55, 0.9, 12));
      g.add(cyl(0.8, 0.8, 0.08, mat(pedColors[i]!, 0.15), x, 0.62, 0.9, 12));
    }
  }

  private drawSign(day: string): void {
    const c = this.signTex.image as HTMLCanvasElement;
    c.width = 540;
    c.height = 150;
    const g = c.getContext('2d')!;
    g.fillStyle = '#3b6e8f';
    g.fillRect(0, 0, 540, 150);
    g.strokeStyle = '#f4ead2';
    g.lineWidth = 10;
    g.strokeRect(6, 6, 528, 138);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 64px system-ui, sans-serif';
    g.lineWidth = 10;
    g.strokeStyle = '#1d3a4f';
    g.strokeText('🦖 DINO SHOP', 270, 62);
    g.fillStyle = '#ffd23f';
    g.fillText('🦖 DINO SHOP', 270, 62);
    g.font = '700 28px system-ui, sans-serif';
    g.fillStyle = '#f4ead2';
    g.fillText(`Fresh dinos daily · ${day}`, 270, 115);
    this.signTex.needsUpdate = true;
  }

  /** Restock for a UTC day (rebuilds the four displays when the day changes). */
  setDay(day: string): void {
    if (day === this.day) return;
    this.day = day;
    this.clearSlots();
    this.drawSign(day);
    shopFor(day).forEach((id, i) => {
      const def = DINO_BY_ID.get(id);
      if (!def) return;
      const rig = new DinoRig(def, 1);
      const size = speciesSize(def);
      const natural = size.length * DINO_WORLD_SCALE * def.scale;
      const fit = Math.min(1.45, FIT_LENGTH / natural);
      const holder = new THREE.Group();
      holder.position.set((i - 1.5) * SPACING, 0.66, 0.9);
      rig.root.scale.setScalar(fit);
      holder.add(rig.root);
      const button = new HoverButton({
        icon: '🦖',
        label: formatCash(shopPrice(id)),
        info: () => this.info(def),
        onActivate: () => this.ctx.buy(def.id),
        size: 0.85,
        keepIconWhenLocked: true,
      });
      const bh = new THREE.Group();
      bh.position.set((i - 1.5) * SPACING, 0, 0.9);
      bh.add(button.root);
      this.group.add(holder, bh);
      this.ctx.addButton(button);
      this.slots.push({ def, rig, button, holder: bh, spin: i * 1.3, focus: 0, copies: -1, affordable: false, bought: false });
      this.holders.push(holder);
    });
  }
  private readonly holders: THREE.Group[] = [];

  private state(def: DinoDef) {
    return shopRefusal(def.id, this.day, this.ctx.boughtToday(), this.ctx.copies(def.id), this.ctx.cash());
  }

  private info(def: DinoDef): ButtonInfo {
    const copies = dinoLevel(this.ctx.copies(def.id));
    const price = shopPrice(def.id);
    const r = RARITY_INFO[def.rarity];
    const nextLevel = Math.min(DINO_MAX_LEVEL, copies + 1);
    const power = dinoPower(def.id, nextLevel) - dinoPower(def.id, copies);
    const refusal = this.state(def);
    const owned = copies > 0 ? ` You own it (level ${copies}).` : '';
    return {
      title: def.name,
      price: formatCash(price),
      body: `“${def.meaning}” · ${def.funFact}${owned}`,
      effect: copies === DINO_MAX_LEVEL ? `${r.name} · Level ${copies}`
        : `${r.name} · Lv ${nextLevel} · +${power.toLocaleString('en-US')} power`,
      action:
        refusal === null
          ? copies > 0
            ? `Click or press E to buy (level ${nextLevel})`
            : 'Click or press E to buy'
          : refusal === 'already_bought'
            ? 'Bought today. Back tomorrow!'
            : refusal === 'max_level'
              ? 'Max level already'
              : refusal === 'too_poor'
                ? `Need ${formatCash(price - this.ctx.cash())} more`
                : 'Not in the shop today',
      state: refusal === null ? 'ready' : 'locked',
    };
  }

  update(dt: number, time: number, camera: THREE.Camera): void {
    const boughtToday = this.ctx.boughtToday();
    const cash = this.ctx.cash();
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      // Turn towards the visitor on hover and hold a three-quarter pose for inspection.
      s.holder.getWorldPosition(_slot);
      const focus = s.button.hovered;
      s.focus += ((focus ? 1 : 0) - s.focus) * (1 - Math.exp(-dt * 9));
      if (focus) {
        const target = Math.atan2(camera.position.x - _slot.x, camera.position.z - _slot.z) - this.group.rotation.y + 0.55;
        const turn = target - s.spin;
        s.spin += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 7));
      } else s.spin += dt * 0.7 * (1 - s.focus);
      s.rig.root.rotation.y = s.spin;
      _pose.time = time + i;
      _pose.look = s.focus > 0.01 ? -0.42 * s.focus : NaN;
      s.rig.lod(lodD2(_slot.x, _slot.z), lod.dinoDist);
      s.rig.pose(_pose);
      const copies = this.ctx.copies(s.def.id);
      const affordable = cash >= shopPrice(s.def.id);
      const bought = boughtToday.includes(s.def.id);
      if (copies !== s.copies || affordable !== s.affordable || bought !== s.bought) {
        s.copies = copies;
        s.affordable = affordable;
        s.bought = bought;
        const refusal = this.state(s.def);
        const label = refusal === 'already_bought' ? 'SOLD' : refusal === 'max_level' ? 'MAX' : formatCash(shopPrice(s.def.id));
        s.button.setState(refusal === null ? 'ready' : 'locked', label);
      }
      s.button.update(dt, time, camera, 3.24);
    }
  }

  private clearSlots(): void {
    for (const s of this.slots) {
      this.ctx.removeButton(s.button);
      s.button.dispose();
      s.rig.dispose();
      s.holder.removeFromParent();
    }
    for (const h of this.holders) h.removeFromParent();
    this.holders.length = 0;
    this.slots = [];
  }

  dispose(): void {
    this.clearSlots();
    this.group.removeFromParent();
    for (const d of this.owned) d.dispose();
  }
}

const _slot = new THREE.Vector3();
const _pose: Pose = { walk: 0, phase: 0, time: 0, look: NaN, hop: 0 };
