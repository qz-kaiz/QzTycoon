import * as THREE from 'three';
import {
  PLOT_SLOTS,
  UPGRADE_BY_ID,
  buyRefusal,
  formatCash,
  type OreId,
  type PlotStateShape,
  type UpgradeDef,
  visibleUpgrades,
  ORES,
  ORE_IDS,
  PLOT_BUTTON_HEIGHT,
  VAULT_THEFT_SHARE,
  BOMB_PRICE,
  hasGrandForge,
} from '@qztycoon/shared';
import { reforgeCardBody, reforgeEstimate } from '../logic/endgame';
import { bombButtonView } from '../logic/weapons';
import { FirstDropTracker } from '../logic/momentFx';
import { MAX_INGOTS, describeCarried, carriedTotal, ingotPileCount, pileOre, pileSlot, upgradeButtonView, type OreCounts } from '../logic/econ';
import { boxGeo, ghostPreview, mat } from './blocks';
import { createBorders } from './borders';
import { probeStatic } from './bake';
import { HoverButton, type ButtonInfo } from './HoverButton';
import { BELT_LENGTH, BELT_SPEED, BELT_Y, beltPointAt, beltStartFor } from './machines/belt';
import { buildModelFor, slotModelId } from './machines/registry';
import type { MachineModel } from './machines/types';
import { buildVault } from './machines/vault';

export interface StationsContext {
  /** True while the local player owns this plot. */
  isMine(): boolean;
  stats(): { cash: number; carried: OreCounts; mined: OreCounts; capacity: number };
  labSummary(): { pieces: number; sets: number; dust: number };
  deposit(): void;
  collect(): void;
  buy(id: string): void;
  openLab(): void;
  /** Phase 6: the Reforge button was pressed (opens the confirm dialog). */
  askReforge(): void;
  /** Steal from this plot's vault (other players' plots without borders). */
  steal(plot: number): void;
  /** The local player may attempt a theft right now (alive, on the surface). */
  canSteal(): boolean;
  /** Lava bombs the local player carries, and forge `count` more (Phase 5). */
  bombs(): number;
  buyBombs(count: number): void;
  /** Was shift held for the click that is being handled? (shift-click forges as many as fit) */
  shiftHeld(): boolean;
  addButton(b: HoverButton): void;
  removeButton(b: HoverButton): void;
}

const UPGRADE_ICONS: Record<string, string> = {
  pickaxe: '⛏️',
  backpack: '🎒',
  furnace: '🔥',
  conveyor: '➡️',
  washer: '💧',
  auto_collector: '🤖',
  smelter_line: '🏭',
  borders: '🛡️',
};
/**
 * Hover-button heights and sizes per slot: spread so neighbours never overlap (the bench buttons
 * sit low and small, the tall machines' buttons float higher).
 */
const BUTTON_HEIGHTS: Record<string, number> = {
  furnace: 6.0,
  pickaxe: 3.4,
  backpack: 3.9,
  fossil_lab: 3.9,
  washer: 4.4,
  conveyor: 4.4,
  auto_collector: 4.4,
  smelter_line: 4.8,
  dropper_stone: 5.2,
  dropper_copper: 5.6,
  dropper_iron: 5.2,
  dropper_gold: 5.6,
  dropper_obsidian: 6.3,
  dropper_ruby: 6.7,
  borders: 3.4,
  grand_forge: 12.6,
  tower_jungle: 8.4,
  tower_swamp: 7.2,
  saddle_workshop: 5.5,
  weapon_rack: 4.4,
};
const BUTTON_SIZE = 0.8;
const MAX_BLOCKS = 48;
const BLOCK_SIZE = 0.34;
const POP_S = 0.35;

interface SlotEntry {
  id: string;
  model: MachineModel;
  pop: { t: number; base: THREE.Vector3[]; children: THREE.Object3D[]; delay: number[] } | null;
}

interface UpgradeButton {
  def: UpgradeDef;
  button: HoverButton;
  holder: THREE.Group;
  ghost: MachineModel | null;
  ghostOn: boolean;
}

/**
 * Everything on a claimed plot beyond the floor: furnace, vault with its ingot pile, tool benches,
 * bought machines, the deposit / collect / upgrade buttons (owner only) and the cosmetic ore blocks
 * that ride the conveyor.
 */
export class PlotStations {
  private readonly slots = new Map<string, SlotEntry>();
  private owned = new Set<string>();
  /** Islands the local player has unlocked: upgrades gated to other islands stay hidden. */
  private islands: readonly string[] = [];
  private claimed = false;
  private initialised = false;
  private smelting = false;
  private vaultValue = 0;
  private pileShown = 0;
  private pileTier: OreId | null = null;
  /** Reuse the readiness check that already runs for each visible coin. */
  cheapest: UpgradeDef | null = null;
  private readonly vaultModel: MachineModel;
  private readonly pile: THREE.InstancedMesh;
  private readonly depositBtn: HoverButton;
  private readonly collectBtn: HoverButton;
  private readonly labBtn: HoverButton;
  private readonly stealBtn: HoverButton;
  private readonly bombBtn: HoverButton;
  private readonly reforgeBtn: HoverButton;
  private reforgeAdded = false;
  private readonly reforgeSpot = new THREE.Group();
  private emberItems: ReadonlySet<string> = new Set();
  private bombAdded = false;
  private readonly bombSpot = new THREE.Group();
  private stealAdded = false;
  private readonly labSpot = new THREE.Group();
  private readonly stealSpot = new THREE.Group();
  private readonly upgradeBtns = new Map<string, UpgradeButton>();
  private buttonsAdded = false;
  private readonly depositSpot = new THREE.Group();
  private readonly collectSpot = new THREE.Group();
  // Cosmetic ore blocks on the belt.
  private readonly blocks: THREE.InstancedMesh;
  private readonly blockS = new Float32Array(MAX_BLOCKS);
  private readonly blockAge = new Float32Array(MAX_BLOCKS);
  private readonly blockOre = new Uint8Array(MAX_BLOCKS);
  private blockCount = 0;
  /** Bumped whenever a machine appears, changes or goes away (the plot's static bake is then stale). */
  structureVersion = 0;
  private far = false;
  private readonly liveCache = new WeakMap<MachineModel, Set<THREE.Mesh>>();
  private readonly dropTimers = new Map<string, number>();
  private readonly firstDrops = new FirstDropTracker();
  /** A freshly bought dropper dropped its first block (world position, ore, dropper id). */
  onFirstDrop: ((x: number, y: number, z: number, ore: OreId, id: string) => void) | null = null;
  private readonly _fd = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly tmp = { x: 0, z: 0 };
  private readonly col = new THREE.Color();

  constructor(
    private readonly group: THREE.Group,
    private readonly index: number,
    private readonly ctx: StationsContext,
  ) {
    this.vaultModel = buildVault();
    this.vaultModel.group.position.set(PLOT_SLOTS.vault!.x, 0, PLOT_SLOTS.vault!.z);
    this.vaultModel.group.visible = false;
    group.add(this.vaultModel.group);

    // Ingot pile in front of the vault door.
    this.pile = new THREE.InstancedMesh(boxGeo(0.8, 0.3, 0.45, 0.07), mat(0xffffff), MAX_INGOTS);
    this.pile.castShadow = true;
    this.pile.count = 0;
    this.pile.position.set(PLOT_SLOTS.vault!.x, 0.12, PLOT_SLOTS.vault!.z - 2.5);
    group.add(this.pile);

    this.blocks = new THREE.InstancedMesh(boxGeo(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE, 0.05), mat(0xffffff), MAX_BLOCKS);
    this.blocks.count = 0;
    this.blocks.frustumCulled = false;
    group.add(this.blocks);

    this.depositBtn = new HoverButton({
      icon: '⬇️',
      label: 'DEPOSIT',
      info: () => this.depositInfo(),
      onActivate: () => this.ctx.deposit(),
      size: BUTTON_SIZE,
      keepIconWhenLocked: true,
    });
    this.collectBtn = new HoverButton({
      icon: '💰',
      label: 'COLLECT',
      info: () => this.collectInfo(),
      onActivate: () => this.ctx.collect(),
      size: BUTTON_SIZE,
      keepIconWhenLocked: true,
    });
    this.labBtn = new HoverButton({
      icon: '🦴',
      label: 'LAB',
      info: () => this.labInfo(),
      onActivate: () => this.ctx.openLab(),
      size: BUTTON_SIZE,
    });
    this.stealBtn = new HoverButton({
      icon: '🗡️',
      label: 'STEAL',
      info: () => this.stealInfo(),
      onActivate: () => this.ctx.steal(this.index),
      size: BUTTON_SIZE,
      keepIconWhenLocked: true,
      danger: true,
    });
    this.bombBtn = new HoverButton({
      icon: '💣',
      label: formatCash(BOMB_PRICE),
      info: () => this.bombInfo(),
      onActivate: () => this.forgeBombs(),
      size: BUTTON_SIZE,
      keepIconWhenLocked: true,
    });
    this.reforgeBtn = new HoverButton({
      icon: '🔥',
      label: 'REFORGE',
      info: () => this.reforgeInfo(),
      onActivate: () => this.ctx.askReforge(),
      size: 1.15,
      keepIconWhenLocked: true,
    });
    const gf = PLOT_SLOTS.grand_forge!;
    this.reforgeSpot.position.set(gf.x, 0, gf.z);
    this.reforgeSpot.add(this.reforgeBtn.root);
    this.reforgeBtn.root.visible = false;
    group.add(this.reforgeSpot);
    const rack = PLOT_SLOTS.weapon_rack!;
    this.bombSpot.position.set(rack.x - 2.4, 0, rack.z);
    this.bombSpot.add(this.bombBtn.root);
    this.bombBtn.root.visible = false;
    group.add(this.bombSpot);
    this.stealSpot.position.set(PLOT_SLOTS.vault!.x, 0, PLOT_SLOTS.vault!.z - 2.6);
    this.stealSpot.add(this.stealBtn.root);
    this.stealBtn.root.visible = false;
    group.add(this.stealSpot);
    this.labSpot.position.set(PLOT_SLOTS.fossil_lab!.x, 0, PLOT_SLOTS.fossil_lab!.z);
    this.labSpot.add(this.labBtn.root);
    this.depositSpot.position.set(PLOT_SLOTS.furnace!.x, 0, PLOT_SLOTS.furnace!.z - 2.6);
    this.collectSpot.position.set(PLOT_SLOTS.vault!.x, 0, PLOT_SLOTS.vault!.z - 2.6);
    this.depositSpot.add(this.depositBtn.root);
    this.collectSpot.add(this.collectBtn.root);
    group.add(this.depositSpot, this.collectSpot, this.labSpot);
    this.depositBtn.root.visible = this.collectBtn.root.visible = this.labBtn.root.visible = false;
  }

  private reforgeInfo(): ButtonInfo {
    const st = this.ctx.stats();
    const n = reforgeEstimate(st.cash, this.vaultValue, this.owned);
    return { title: 'Reforge', body: reforgeCardBody(n), action: 'Click or press E to Reforge', state: 'ready' };
  }

  /** The owner's Ember shop items changed: show or hide the Ember Anvil and Bellows. */
  setEmberItems(items: readonly string[]): void {
    const next = new Set(items.filter((i) => i === 'ember_anvil' || i === 'ember_bellows'));
    if (next.size === this.emberItems.size && [...next].every((i) => this.emberItems.has(i))) return;
    this.emberItems = next;
    if (this.claimed) this.syncSlots(this.initialised);
  }

  /** The Reforge button (for previews). */
  get reforgeButton(): HoverButton {
    return this.reforgeBtn;
  }

  /** World position of the Grand Forge (for the Reforge burst). */
  forgeWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.slotWorld('grand_forge', 2.5, out);
  }

  private depositInfo(): ButtonInfo {
    const { carried, capacity } = this.ctx.stats();
    const total = carriedTotal(carried);
    if (total === 0) return { title: 'Furnace', body: `Your backpack is empty (0 / ${capacity}). Mine some rocks first.`, action: 'Nothing to deposit', state: 'locked' };
    return { title: 'Deposit ore', body: `Backpack ${total} / ${capacity}: ${describeCarried(carried)}. The furnace smelts it into ingots.`, action: 'Click or press E to deposit', state: 'ready' };
  }

  private labInfo(): ButtonInfo {
    const { pieces, sets, dust } = this.ctx.labSummary();
    const body = `Fossil pieces waiting: ${pieces}. Bone dust: ${dust}. ${sets > 0 ? `${sets} full set${sets === 1 ? '' : 's'} ready to revive!` : 'Dig up rocks to find fossils.'}`;
    return { title: 'Fossil Lab', body, action: 'Click or press E to open', state: 'ready' };
  }

  /** Plot has the Borders upgrade (nobody else can enter or steal). */
  get hasBorders(): boolean {
    return this.owned.has('borders');
  }

  private stealable(): boolean {
    return this.claimed && !this.ctx.isMine() && !this.hasBorders;
  }

  private stealInfo(): ButtonInfo {
    const amount = Math.floor(this.vaultValue * VAULT_THEFT_SHARE);
    const title = `Steal ${Math.round(VAULT_THEFT_SHARE * 100)}% of this vault`;
    if (this.vaultValue < 1) return { title, body: 'This vault is empty.', action: 'Nothing to steal', state: 'locked' };
    if (!this.ctx.canSteal()) return { title, body: `You could take ${formatCash(amount)}.`, action: 'Not possible right now', state: 'locked' };
    return { title, body: `You take ${formatCash(amount)} from this plot's vault. The owner is alerted, and the vault is safe for a while afterwards.`, action: 'Click or press E to steal', state: 'ready' };
  }

  private bombView() {
    return bombButtonView(this.owned.has('war_hammer'), this.ctx.bombs(), this.ctx.stats().cash);
  }

  private bombInfo(): ButtonInfo {
    const v = this.bombView();
    return { title: v.title, body: v.body, action: v.action, state: v.state };
  }

  private forgeBombs(): void {
    const v = this.bombView();
    this.ctx.buyBombs(this.ctx.shiftHeld() ? Math.max(1, v.many) : 1);
  }

  private collectInfo(): ButtonInfo {
    if (this.vaultValue < 1) return { title: 'Vault', body: 'No ingots yet. Deposit ore and wait for the furnace.', action: 'Nothing to collect', state: 'locked' };
    return { title: 'Collect cash', body: `Your vault holds ${formatCash(this.vaultValue)} of ingots.`, action: 'Click or press E to collect', state: 'ready' };
  }

  /** World position of a plot-local point (for coin fly effects). */
  worldPos(localX: number, y: number, localZ: number, out: THREE.Vector3): THREE.Vector3 {
    return this.group.localToWorld(out.set(localX, y, localZ));
  }

  slotWorld(slot: string, y: number, out: THREE.Vector3): THREE.Vector3 {
    const s = PLOT_SLOTS[slot];
    return this.worldPos(s?.x ?? 0, y, s?.z ?? 0, out);
  }

  labWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.slotWorld('fossil_lab', 1.7, out);
  }

  vaultWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.worldPos(PLOT_SLOTS.vault!.x, 1.5, PLOT_SLOTS.vault!.z, out);
  }

  buttonWorld(id: string, out: THREE.Vector3): THREE.Vector3 | null {
    const b = this.upgradeBtns.get(id);
    if (b) return b.button.root.getWorldPosition(out);
    // A state patch can retire the coin before the purchase notification arrives.
    const def = UPGRADE_BY_ID.get(id);
    return def ? this.slotWorld(def.slot, BUTTON_HEIGHTS[def.slot] ?? PLOT_BUTTON_HEIGHT, out) : null;
  }

  /** The local player's unlocked islands changed (island-locked upgrades appear or hide). */
  setIslands(islands: readonly string[]): void {
    this.islands = islands;
    this.syncButtons();
  }

  setState(plot: PlotStateShape): void {
    const claimed = !!plot.ownerId || plot.reserved;
    const animate = this.initialised;
    this.vaultValue = plot.vault ?? 0;
    let queued = 0;
    plot.furnace?.forEach((v) => (queued += v));
    this.smelting = queued > 0;
    const nextOwned = Array.from(plot.owned ?? []);
    // Vault and smelting patches do not rebuild the machine and upgrade lists.
    // refresh() also calls here when the local player gains or loses the plot.
    if (this.initialised && claimed === this.claimed && this.buttonsAdded === (claimed && this.ctx.isMine())
        && nextOwned.length === this.owned.size && nextOwned.every((id) => this.owned.has(id))) {
      this.syncPile();
      return;
    }
    this.owned = new Set(nextOwned);
    if (claimed !== this.claimed) {
      this.claimed = claimed;
      if (!claimed) this.clearSlots();
    }
    this.initialised = true;
    if (this.vaultModel.group.visible !== claimed) this.structureVersion++;
    this.vaultModel.group.visible = claimed;
    if (claimed) this.syncSlots(animate);
    this.syncPile();
    this.syncButtons();
  }

  /** No machine is still popping in. */
  get settled(): boolean {
    for (const e of this.slots.values()) if (e.pop) return false;
    return true;
  }

  /** Meshes of the machines that never move or change (found by probing each model once). */
  staticMeshes(into: Set<THREE.Mesh>): Set<THREE.Mesh> {
    const all = [this.vaultModel, ...[...this.slots.values()].map((e) => e.model)];
    for (const m of all) {
      let live = this.liveCache.get(m);
      if (!live) {
        live = probeStatic(m);
        this.liveCache.set(m, live);
      }
      for (const l of live) into.add(l);
    }
    return into;
  }

  private clearSlots(): void {
    this.structureVersion++;
    for (const e of this.slots.values()) this.removeEntry(e);
    this.slots.clear();
    this.blockCount = 0;
    this.blocks.count = 0;
    this.dropTimers.clear();
    this.firstDrops.clear();
  }

  private removeEntry(e: SlotEntry): void {
    e.model.group.removeFromParent();
    e.model.dispose?.();
  }

  private syncSlots(animate: boolean): void {
    const have = this.emberItems.size ? new Set([...this.owned, ...this.emberItems]) : this.owned;
    for (const slot of Object.keys(PLOT_SLOTS)) {
      if (slot === 'vault') continue;
      const id = slotModelId(slot, have);
      const cur = this.slots.get(slot);
      if (!id) {
        // The owned list can shrink (Reforge): take the machine away.
        if (cur) {
          this.removeEntry(cur);
          this.slots.delete(slot);
          this.structureVersion++;
        }
        continue;
      }
      if (cur?.id === id) continue;
      const model = buildModelFor(id);
      if (!model) continue;
      if (cur) this.removeEntry(cur);
      this.structureVersion++;
      const at = PLOT_SLOTS[slot]!;
      model.group.position.set(at.x, 0, at.z);
      this.group.add(model.group);
      const entry: SlotEntry = { id, model, pop: null };
      if (animate) {
        const children = model.group.children.slice();
        const base = children.map((c) => c.scale.clone());
        // Build from the ground up. Keep pieces on the same course close together.
        const delay = children.map((c, i) => Math.min(0.48, Math.max(0, c.position.y) * 0.064) + (i % 4) * 0.019);
        entry.pop = { t: 0, base, children, delay };
        for (const c of children) c.scale.setScalar(0.001);
      }
      if (this.far) model.group.visible = false;
      this.slots.set(slot, entry);
    }
  }

  private syncPile(): void {
    const n = ingotPileCount(this.vaultValue);
    const tier = pileOre(this.vaultValue, 0);
    if (n === this.pileShown && tier === this.pileTier) return;
    this.pileTier = tier;
    for (let i = 0; i < n; i++) {
      const p = pileSlot(i);
      this.m.makeTranslation(p.x * 0.9, p.layer * 0.3 + 0.15, p.z * 0.55);
      this.pile.setMatrixAt(i, this.m);
      this.pile.setColorAt(i, this.col.setHex(ORES[pileOre(this.vaultValue, i)].color));
    }
    this.pile.count = n;
    this.pile.computeBoundingSphere();
    this.pile.instanceMatrix.needsUpdate = true;
    if (this.pile.instanceColor) this.pile.instanceColor.needsUpdate = true;
    this.pileShown = n;
  }

  /** Show/hide and (re)build owner-only buttons. */
  private syncButtons(): void {
    const mine = this.claimed && this.ctx.isMine();
    this.depositBtn.root.visible = this.collectBtn.root.visible = this.labBtn.root.visible = mine;
    this.depositBtn.enabled = this.collectBtn.enabled = this.labBtn.enabled = mine;
    if (mine && !this.buttonsAdded) {
      this.ctx.addButton(this.depositBtn);
      this.ctx.addButton(this.collectBtn);
      this.ctx.addButton(this.labBtn);
      this.buttonsAdded = true;
    } else if (!mine && this.buttonsAdded) {
      this.ctx.removeButton(this.depositBtn);
      this.ctx.removeButton(this.collectBtn);
      this.ctx.removeButton(this.labBtn);
      this.buttonsAdded = false;
    }
    const steal = this.stealable();
    this.stealBtn.root.visible = steal;
    this.stealBtn.enabled = steal;
    if (steal && !this.stealAdded) {
      this.ctx.addButton(this.stealBtn);
      this.stealAdded = true;
    } else if (!steal && this.stealAdded) {
      this.ctx.removeButton(this.stealBtn);
      this.stealAdded = false;
    }
    const showReforge = mine && hasGrandForge(this.owned);
    this.reforgeBtn.root.visible = showReforge;
    this.reforgeBtn.enabled = showReforge;
    if (showReforge && !this.reforgeAdded) {
      this.ctx.addButton(this.reforgeBtn);
      this.reforgeAdded = true;
    } else if (!showReforge && this.reforgeAdded) {
      this.ctx.removeButton(this.reforgeBtn);
      this.reforgeAdded = false;
    }
    const showBomb = mine && this.owned.has('war_hammer');
    this.bombBtn.root.visible = showBomb;
    this.bombBtn.enabled = showBomb;
    if (showBomb && !this.bombAdded) {
      this.ctx.addButton(this.bombBtn);
      this.bombAdded = true;
    } else if (!showBomb && this.bombAdded) {
      this.ctx.removeButton(this.bombBtn);
      this.bombAdded = false;
    }
    const want = mine ? visibleUpgrades(this.owned, this.islands) : [];
    const wantIds = new Set(want.map((u) => u.id));
    for (const [id, ub] of this.upgradeBtns) {
      if (wantIds.has(id)) continue;
      this.ctx.removeButton(ub.button);
      ub.holder.removeFromParent();
      ub.button.dispose();
      if (ub.ghost) {
        ub.ghost.group.removeFromParent();
        ub.ghost.dispose?.();
      }
      this.upgradeBtns.delete(id);
    }
    for (const def of want) {
      if (this.upgradeBtns.has(def.id)) continue;
      const slot = PLOT_SLOTS[def.slot]!;
      const ub: UpgradeButton = {
        def,
        holder: new THREE.Group(),
        ghost: null,
        ghostOn: false,
        button: new HoverButton({
          icon: iconFor(def),
          label: formatCash(def.price),
          info: () => this.upgradeInfo(def),
          onActivate: () => this.ctx.buy(def.id),
          onHoverChange: (h) => this.setGhost(ub, h),
          size: BUTTON_SIZE,
        }),
      };
      const { holder } = ub;
      holder.position.set(slot.x, 0, slot.z);
      holder.add(ub.button.root);
      this.group.add(holder);
      this.ctx.addButton(ub.button);
      this.upgradeBtns.set(def.id, ub);
    }
  }

  private setGhost(ub: UpgradeButton, on: boolean): void {
    ub.ghostOn = on;
    if (on && !ub.ghost) {
      if (ub.def.id === 'borders') {
        const border = createBorders();
        ub.ghost = ghostPreview(border.group);
        border.dispose();
      } else {
        const model = buildModelFor(ub.def.id);
        if (!model) return;
        model.update?.(0, 0);
        ub.ghost = ghostPreview(model.group);
        model.dispose?.();
        const at = PLOT_SLOTS[ub.def.slot]!;
        ub.ghost.group.position.set(at.x, 0, at.z);
      }
      this.group.add(ub.ghost.group);
    }
    if (ub.ghost) ub.ghost.group.visible = on;
  }

  private upgradeInfo(def: UpgradeDef): ButtonInfo {
    const st = this.ctx.stats();
    const refusal = buyRefusal(def.id, this.owned, st.mined, st.cash, this.islands);
    const view = upgradeButtonView(def, refusal, st.mined);
    return {
      title: def.name,
      price: formatCash(def.price),
      body: def.description,
      effect: def.effect,
      action: refusal === 'too_poor' ? `Need ${formatCash(def.price - st.cash)} more` : view.action,
      state: view.state,
    };
  }

  /** Called when the server confirms a purchase on this plot: a little coin-square hop on the button. */
  onBought(id: string): void {
    if (UPGRADE_BY_ID.get(id)?.dropperOre) this.firstDrops.bought(id);
    const ub = this.upgradeBtns.get(id);
    if (ub) this.setGhost(ub, false);
  }

  /** Far from the camera: the machines' animated parts are neither updated nor drawn (their static parts live in the plot's bake). */
  setFar(far: boolean): void {
    if (far === this.far) return;
    this.far = far;
    this.pile.visible = this.blocks.visible = !far;
    for (const e of this.slots.values()) e.model.group.visible = !far;
  }

  update(dt: number, time: number, camera: THREE.Camera): void {
    this.cheapest = null;
    if (!this.claimed) return;
    const mine = this.ctx.isMine();
    if (this.far && !mine && !this.stealBtn.root.visible) return;
    if (!this.far) this.updateBlocks(dt);
    for (const [slot, e] of this.slots) {
      if (this.far) continue;
      // The plunger bottoms out at 18% of its stroke, just as the ore leaves the spout.
      const timer = this.dropTimers.get(e.id);
      const rate = timer === undefined ? undefined : UPGRADE_BY_ID.get(e.id)?.dropperRate;
      e.model.update?.(dt, rate ? timer! + 0.18 / rate : time);
      if (slot === 'furnace') e.model.setActive?.(this.smelting);
      const p = e.pop;
      if (p) {
        p.t += dt;
        let done = true;
        for (let i = 0; i < p.children.length; i++) {
          const k = Math.min(1, Math.max(0, (p.t - p.delay[i]!) / POP_S));
          if (k < 1) done = false;
          const rise = Math.max(0.001, 1 + 2.6 * (k - 1) ** 3 + 1.6 * (k - 1) ** 2);
          const width = Math.max(0.001, 1 - (1 - k) ** 4);
          const base = p.base[i]!;
          p.children[i]!.scale.set(base.x * width, base.y * rise, base.z * width);
        }
        if (done) {
          for (let i = 0; i < p.children.length; i++) p.children[i]!.scale.copy(p.base[i]!);
          e.pop = null;
        }
      }
    }
    if (this.stealBtn.root.visible) {
      this.stealBtn.setState(this.vaultValue >= 1 && this.ctx.canSteal() ? 'ready' : 'locked');
      this.stealBtn.update(dt, time, camera, 3.2);
    }
    if (!mine) return;
    const st = this.ctx.stats();
    this.depositBtn.setState(carriedTotal(st.carried) > 0 ? 'ready' : 'locked');
    this.collectBtn.setState(this.vaultValue >= 1 ? 'ready' : 'locked');
    this.depositBtn.update(dt, time, camera, 2.5);
    this.collectBtn.update(dt, time, camera, 2.5);
    this.labBtn.update(dt, time, camera, BUTTON_HEIGHTS.fossil_lab!);
    if (this.reforgeBtn.root.visible) this.reforgeBtn.update(dt, time, camera, BUTTON_HEIGHTS.grand_forge!);
    if (this.bombBtn.root.visible) {
      const v = this.bombView();
      this.bombBtn.setState(v.state, v.label);
      this.bombBtn.update(dt, time, camera, 3.0);
    }
    for (const ub of this.upgradeBtns.values()) {
      // The coin's price is fixed. Only format the detailed refusal on card refresh.
      const refusal = buyRefusal(ub.def.id, this.owned, st.mined, st.cash, this.islands);
      if (!refusal && (!this.cheapest || ub.def.price < this.cheapest.price)) this.cheapest = ub.def;
      ub.button.setState(refusal === null ? 'ready' : 'locked');
      ub.button.update(dt, time, camera, BUTTON_HEIGHTS[ub.def.slot] ?? PLOT_BUTTON_HEIGHT);
      if (ub.ghost && ub.ghostOn) {
        // Ghost gently pulses so it reads as a preview.
        ub.ghost.group.scale.setScalar(1 + Math.sin(time * 5) * 0.015);
      }
    }
  }

  private updateBlocks(dt: number): void {
    if (!this.owned.has('conveyor') && this.blockCount > 0) {
      this.blockCount = 0;
      this.dropTimers.clear();
    }
    if (this.owned.has('conveyor')) {
      for (const id of this.owned) {
        const def = UPGRADE_BY_ID.get(id);
        if (!def?.dropperOre || !def.dropperRate) continue;
        const slot = PLOT_SLOTS[def.slot]!;
        const period = 1 / def.dropperRate;
        let t = (this.dropTimers.get(id) ?? Math.random() * period) + dt;
        while (t >= period) {
          t -= period;
          if (this.blockCount < MAX_BLOCKS) {
            if (this.firstDrops.take(id) && this.onFirstDrop) {
              beltPointAt(beltStartFor(slot.x), this.tmp);
              const w = this.group.localToWorld(this._fd.set(this.tmp.x, BELT_Y + 0.9, this.tmp.z));
              this.onFirstDrop(w.x, w.y, w.z, def.dropperOre as OreId, id);
            }
            this.blockS[this.blockCount] = beltStartFor(slot.x);
            this.blockAge[this.blockCount] = 0;
            this.blockOre[this.blockCount] = ORE_IDS.indexOf(def.dropperOre as OreId);
            this.blocks.setColorAt(this.blockCount, this.col.setHex(ORES[def.dropperOre as OreId].color));
            this.blockCount++;
            if (this.blocks.instanceColor) this.blocks.instanceColor.needsUpdate = true;
          }
        }
        this.dropTimers.set(id, t);
      }
    }
    if (this.blockCount === 0) {
      this.blocks.count = 0;
      return;
    }
    const speed = BELT_SPEED;
    for (let i = 0; i < this.blockCount; i++) {
      this.blockAge[i]! += dt;
      const age = this.blockAge[i]!;
      if (age > 0.21) this.blockS[i]! += speed * Math.min(dt, age - 0.21);
      if (this.blockS[i]! >= BELT_LENGTH) {
        const last = this.blockCount - 1;
        this.blockS[i] = this.blockS[last]!;
        this.blockAge[i] = this.blockAge[last]!;
        this.blockOre[i] = this.blockOre[last]!;
        this.blocks.setColorAt(i, this.col.setHex(ORES[ORE_IDS[this.blockOre[i]!]!].color));
        this.blockCount--;
        i--;
        if (this.blocks.instanceColor) this.blocks.instanceColor.needsUpdate = true;
        continue;
      }
      beltPointAt(this.blockS[i]!, this.tmp);
      // The ore falls clear of the spout and bounces once as the belt catches it.
      const lift = age < 0.21 ? 0.56 * (1 - (age / 0.21) ** 2)
        : age < 0.36 ? 0.084 * Math.sin((age - 0.21) * Math.PI / 0.15) : 0;
      this.m.makeTranslation(this.tmp.x, BELT_Y + BLOCK_SIZE / 2 + 0.02 + lift, this.tmp.z);
      this.blocks.setMatrixAt(i, this.m);
    }
    this.blocks.count = this.blockCount;
    this.blocks.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.clearSlots();
    if (this.buttonsAdded) {
      this.ctx.removeButton(this.depositBtn);
      this.ctx.removeButton(this.collectBtn);
      this.ctx.removeButton(this.labBtn);
    }
    for (const ub of this.upgradeBtns.values()) {
      this.ctx.removeButton(ub.button);
      ub.holder.removeFromParent();
      ub.button.dispose();
      ub.ghost?.group.removeFromParent();
      ub.ghost?.dispose?.();
    }
    this.upgradeBtns.clear();
    if (this.stealAdded) this.ctx.removeButton(this.stealBtn);
    if (this.bombAdded) this.ctx.removeButton(this.bombBtn);
    if (this.reforgeAdded) this.ctx.removeButton(this.reforgeBtn);
    this.reforgeBtn.dispose();
    this.bombBtn.dispose();
    this.stealBtn.dispose();
    this.depositBtn.dispose();
    this.collectBtn.dispose();
    this.labBtn.dispose();
    this.vaultModel.group.removeFromParent();
    this.vaultModel.dispose?.();
    this.pile.dispose();
    this.blocks.dispose();
  }
}

function iconFor(def: UpgradeDef): string {
  if (def.dropperOre) return '⬇️';
  return UPGRADE_ICONS[def.slot] ?? '⭐';
}
