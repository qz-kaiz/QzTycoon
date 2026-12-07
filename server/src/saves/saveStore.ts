/**
 * Player progress storage: the SaveStore interface, defensive sanitizing of loaded JSON, and a
 * queue that keeps saves off the game tick and never overlaps two saves for one account.
 */
import {
  BASE_BACKPACK_CAPACITY,
  FURNACE_QUEUE_MAX,
  ORE_IDS,
  PLOT_COUNT,
  backpackCapacity,
  isUpgradeId,
  type OreId,
  type SaveData,
  DINO_BY_ID,
  DINO_MAX_LEVEL,
  SQUAD_SIZE,
  BOMB_MAX,
  isIslandId,
  isWeaponId,
  shopDay,
  hatRefusal,
  isEmberItemId,
  totalPower,
} from '@qztycoon/shared';

export interface SaveStore {
  /** Returns null when the account has no save yet. Rejects when the database is unreachable. */
  load(accountId: string): Promise<SaveData | null>;
  save(accountId: string, data: SaveData): Promise<void>;
}

const MAX_CASH = 1e15;

function num(v: unknown, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0;
}

function oreCounts(v: unknown, totalMax: number): Partial<Record<OreId, number>> {
  const out: Partial<Record<OreId, number>> = {};
  if (typeof v !== 'object' || v === null) return out;
  let left = totalMax;
  for (const ore of ORE_IDS) {
    const n = Math.floor(num((v as Record<string, unknown>)[ore], 1e12));
    if (n <= 0) continue;
    const take = Math.min(n, left);
    if (take <= 0) continue;
    out[ore] = take;
    left -= take;
  }
  return out;
}

/** Counts that are not capped (lifetime stats). */
function minedCounts(v: unknown): Partial<Record<OreId, number>> {
  const out: Partial<Record<OreId, number>> = {};
  if (typeof v !== 'object' || v === null) return out;
  for (const ore of ORE_IDS) {
    const n = Math.floor(num((v as Record<string, unknown>)[ore], 1e12));
    if (n > 0) out[ore] = n;
  }
  return out;
}

/** id -> whole count, unknown ids dropped, clamped to [0, max]. */
function dinoCounts(v: unknown, max: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
  for (const [id, n] of Object.entries(v as Record<string, unknown>)) {
    if (!DINO_BY_ID.has(id)) continue;
    const c = Math.min(Math.floor(num(n, 1e9)), max);
    if (c > 0) out[id] = c;
  }
  return out;
}

/** Squad ids that exist, are owned, are distinct; at most SQUAD_SIZE. */
function cleanSavedSquad(v: unknown, dinos: Record<string, number>): string[] {
  const out: string[] = [];
  if (!Array.isArray(v)) return out;
  for (const id of v) {
    if (typeof id !== 'string' || !DINO_BY_ID.has(id) || (dinos[id] ?? 0) <= 0 || out.includes(id)) continue;
    out.push(id);
    if (out.length >= SQUAD_SIZE) break;
  }
  return out;
}

/** Distinct valid island ids except the always-open Volcano. */
function cleanIslands(v: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(v)) return out;
  for (const id of v) if (isIslandId(id) && id !== 'volcano' && !out.includes(id)) out.push(id);
  return out;
}

/** Distinct valid species ids. */
function cleanSpecies(v: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(v)) return out;
  for (const id of v) if (typeof id === 'string' && DINO_BY_ID.has(id) && !out.includes(id)) out.push(id);
  return out;
}

function cleanEmberItems(v: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(v)) return out;
  for (const id of v) if (isEmberItemId(id) && !out.includes(id)) out.push(id);
  return out;
}

/** A whole number >= 0 (capped so it stays a safe integer). */
function whole(v: unknown, max = 1e9): number {
  return Math.floor(num(v, max));
}

function cleanWeek(v: unknown): SaveData['week'] {
  const empty = { id: '', power: 0, species: 0, earned: 0 };
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return empty;
  const w = v as Record<string, unknown>;
  if (typeof w.id !== 'string' || w.id.length === 0 || w.id.length > 16) return empty;
  return { id: w.id, power: whole(w.power), species: whole(w.species), earned: num(w.earned, MAX_STAT) };
}

const MAX_STAT = 1e18;

/**
 * Turns untrusted JSON (v1 to v5) into a valid SaveData (always v5), or null if it is not an object
 * at all. `today` is the current UTC day key; shop purchases are only kept when they were made
 * today. `now` (epoch ms) is where a `savedAt` in the future is clamped to.
 */
export function sanitizeSave(raw: unknown, today: string = shopDay(Date.now()), now: number = Date.now()): SaveData | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const owned: string[] = [];
  if (Array.isArray(r.owned)) {
    for (const id of r.owned) if (isUpgradeId(id) && !owned.includes(id)) owned.push(id);
  }
  const plot = typeof r.plot === 'number' && Number.isInteger(r.plot) && r.plot >= 0 && r.plot < PLOT_COUNT ? r.plot : -1;
  const sameDay = r.shopDay === today;
  const shopBought: string[] = [];
  if (sameDay && Array.isArray(r.shopBought)) {
    for (const id of r.shopBought) if (typeof id === 'string' && DINO_BY_ID.has(id) && !shopBought.includes(id)) shopBought.push(id);
  }
  const dinos = dinoCounts(r.dinos, DINO_MAX_LEVEL);
  const found = cleanSpecies(r.found);
  for (const id of Object.keys(dinos)) if (!found.includes(id)) found.push(id);
  const emberItems = cleanEmberItems(r.emberItems);
  const hat = typeof r.hat === 'string' && hatRefusal(r.hat, found, emberItems) === null ? r.hat : '';
  const savedAt = Math.min(num(r.savedAt, 1e16), now);
  return {
    v: 5,
    cash: num(r.cash, MAX_CASH),
    owned,
    mined: minedCounts(r.mined),
    carried: oreCounts(r.carried, Math.max(BASE_BACKPACK_CAPACITY, backpackCapacity(owned))),
    vault: num(r.vault, MAX_CASH),
    furnace: oreCounts(r.furnace, FURNACE_QUEUE_MAX),
    plot,
    dinos,
    fossils: dinoCounts(r.fossils, 1e6),
    boneDust: Math.floor(num(r.boneDust, 1e9)),
    sinceFossil: Math.floor(num(r.sinceFossil, 1e6)),
    shopDay: sameDay ? today : '',
    shopBought,
    squad: cleanSavedSquad(r.squad, dinos),
    islands: cleanIslands(r.islands),
    weapon: isWeaponId(r.weapon) ? r.weapon : 'pickaxe',
    bombs: Math.min(BOMB_MAX, Math.floor(num(r.bombs, 1e6))),
    savedAt,
    found,
    embers: whole(r.embers),
    embersEarned: whole(r.embersEarned),
    emberItems,
    reforges: whole(r.reforges),
    hat,
    power: totalPower(Object.entries(dinos)),
    earned: num(r.earned, MAX_STAT),
    bestNetWorth: num(r.bestNetWorth, MAX_STAT),
    week: cleanWeek(r.week),
  };
}

/** True when the save holds plot contents (so the player should get a plot back). */
export function hasPlotData(s: SaveData): boolean {
  return s.plot >= 0 || s.owned.length > 0 || s.vault > 0 || Object.keys(s.furnace).length > 0;
}

export type Logger = Pick<Console, 'error' | 'warn'>;

/**
 * Fire-and-forget saves. At most one write per account is in flight; saves requested meanwhile are
 * coalesced into the latest one. Failures are logged (never the data) and never thrown.
 */
export class SaveQueue {
  private inflight = new Map<string, Promise<void>>();
  private next = new Map<string, SaveData>();

  constructor(
    private readonly store: SaveStore,
    private readonly log: Logger = console,
  ) {}

  enqueue(accountId: string, data: SaveData): void {
    if (this.inflight.has(accountId)) {
      this.next.set(accountId, data);
      return;
    }
    this.run(accountId, data);
  }

  private run(accountId: string, data: SaveData): void {
    const p = Promise.resolve()
      .then(() => this.store.save(accountId, data))
      .catch((err: unknown) => {
        this.log.error('[saves] save failed for an account:', err instanceof Error ? err.message : 'unknown error');
      })
      .then(() => {
        this.inflight.delete(accountId);
        const queued = this.next.get(accountId);
        if (queued) {
          this.next.delete(accountId);
          this.run(accountId, queued);
        }
      });
    this.inflight.set(accountId, p);
  }

  /** Resolves once nothing is being written (or waiting to be written) for the account. */
  async settled(accountId: string): Promise<void> {
    for (let p = this.inflight.get(accountId); p; p = this.inflight.get(accountId)) await p;
  }

  async flush(): Promise<void> {
    for (const id of [...this.inflight.keys()]) await this.settled(id);
  }
}
