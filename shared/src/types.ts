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
}

export interface IslandStateShape {
  /** Keyed by session id. */
  players: Map<string, PlayerStateShape>;
  /** PLOT_COUNT entries, index = plot index. */
  plots: ArrayLike<PlotStateShape>;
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
