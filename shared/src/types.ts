/**
 * Synced state contract. The server's @colyseus/schema classes MUST use exactly these field names
 * and types; the client reads state through these interfaces.
 */

export interface PlayerStateShape {
  /** Session id (also the MapSchema key). */
  id: string;
  name: string;
  /** Hex color from PLAYER_COLORS. */
  color: number;
  x: number;
  y: number;
  z: number;
  /** Facing angle in radians around the Y axis. */
  rotY: number;
  /** Index of the plot this player owns, or -1. */
  plot: number;
  /** Cash (float64; the client floors it for display). */
  cash: number;
  /** Ore in the backpack, by OreId. */
  carried: Map<string, number>;
  /** Ore mined by hand so far, by OreId (DISCOVER_COUNT discovers it). */
  mined: Map<string, number>;
  /** Dino id → copies owned (level = copies). Everyone sees everyone's dinos (they roam plots). */
  dinos: Map<string, number>;
  /** Dino id → fossil pieces waiting at the Fossil Lab. */
  fossils: Map<string, number>;
  boneDust: number;
  /** Total power (sum of dinoPower over dinos), kept in sync by the server. */
  power: number;
  /** Species bought from the dino shop today (UTC). */
  shopBought: ArrayLike<string>;
}

export interface RockStateShape {
  index: number;
  /** OreId of this rock (fixed, from rockLayout). */
  ore: string;
  /** Damage left before it breaks. 0 while broken. */
  hp: number;
  /** False while broken and waiting to respawn. */
  alive: boolean;
}

export interface PlotStateShape {
  index: number;
  /** Session id of the owner while they are online; '' when free or reserved. */
  ownerId: string;
  /** Owner's display name ('' when free). Kept while the plot is reserved. */
  ownerName: string;
  /** Owner's player color. */
  ownerColor: number;
  /** True while the owner is disconnected and the plot is held for them (PLOT_RESERVE_MS). */
  reserved: boolean;
  /** Upgrade ids bought on this plot (machines and tools). Order = purchase order. */
  owned: ArrayLike<string>;
  /** Cash value of ingots waiting in the vault (float64). */
  vault: number;
  /** Ore waiting in the furnace queue, by OreId. */
  furnace: Map<string, number>;
}

export interface IslandStateShape {
  /** Keyed by session id. */
  players: Map<string, PlayerStateShape>;
  /** PLOT_COUNT entries, index = plot index. */
  plots: ArrayLike<PlotStateShape>;
  /** ROCK_COUNT entries, index = rock index (positions from rockLayout). */
  rocks: ArrayLike<RockStateShape>;
  /** Today's UTC day key; the shop's species are shopFor(shopDay). */
  shopDay: string;
  /** Server time in ms since room creation; advanced every tick. */
  serverTime: number;
}

/**
 * Options the client passes to joinOrCreate(ROOM.ISLAND, options). Identity comes from the
 * session token (client.auth.token), never from options.
 */
export type IslandJoinOptions = Record<string, never>;

/** What the room's onAuth resolves to; available as `client.auth` on the server. */
export interface IslandAuthData {
  accountId: string;
  name: string;
}
