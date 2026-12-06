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
}

export interface IslandStateShape {
  /** Keyed by session id. */
  players: Map<string, PlayerStateShape>;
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
