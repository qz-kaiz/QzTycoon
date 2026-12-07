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
  /** Region the player is in (RegionId). Clients render only their own region. */
  region: string;
  hp: number;
  maxHp: number;
  /** True while knocked out (waiting RESPAWN_MS). */
  ko: boolean;
  /** Mine squad: up to SQUAD_SIZE owned dino ids. */
  squad: ArrayLike<string>;
  /** Power of the squad dinos (sets strength in fights). */
  squadPower: number;
  /** Phase 5: islands unlocked with a boat ticket (IslandId; Volcano Island is always open). */
  islands: ArrayLike<string>;
  /** Phase 5: equipped weapon (WeaponId). */
  weapon: string;
  /** Phase 5: lava bombs carried (0..BOMB_MAX). */
  bombs: number;
  /** Phase 5: dino id being ridden, or ''. Never saved: everyone joins on foot. */
  mount: string;
  /** Phase 6: species ever owned (Dino-dex rewards, name-tag badges). Never shrinks. */
  found: ArrayLike<string>;
  /** Phase 6: unspent Embers. */
  embers: number;
  /** Phase 6: Embers ever earned (income bonus). */
  embersEarned: number;
  /** Phase 6: Ember shop items owned (EmberItemId). */
  emberItems: ArrayLike<string>;
  /** Phase 6: Reforges done. */
  reforges: number;
  /** Phase 6: hat worn (HatId), '' for the plain cap. */
  hat: string;
  /** Phase 6 wave 2: party id ('' = not in a party). Players with the same id are in one party. */
  party: string;
}

export interface MobStateShape {
  /** Spawn id (also the MapSchema key). */
  id: string;
  /** MobKind. */
  kind: string;
  /** RegionId. */
  region: string;
  x: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  /** False while dead and waiting to respawn. */
  alive: boolean;
  /** Session id of the player it is chasing, or ''. */
  target: string;
  /** Phase 5: for kind 'wild_dino', the species (dino id); '' for monsters. */
  species: string;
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
  /** Keyed by spawn id: monsters (MOB_SPAWNS) and wild dinos (WILD_SPAWNS). */
  mobs: Map<string, MobStateShape>;
  /** Server time in ms since room creation; advanced every tick. */
  serverTime: number;
  /** Phase 6: eruption phase now (EruptionPhase: 'calm' | 'warning' | 'open'). */
  eruptionPhase: string;
  /** Phase 6: serverTime (ms) at which the current eruption phase ends. */
  eruptionEndsAt: number;
  /** Phase 6: eruption cycle number (seeds the lava rain: lavaDropsBetween). */
  eruptionCycle: number;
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
