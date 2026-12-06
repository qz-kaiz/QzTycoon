/** Network + world constants shared by client and server. Tune here, never hard-code elsewhere. */

/** Default local server port. Production uses process.env.PORT. */
export const DEFAULT_SERVER_PORT = 2567;

/** Colyseus room names. */
export const ROOM = {
  ISLAND: 'island',
} as const;

/** Max players per island room. */
export const ISLAND_MAX_PLAYERS = 8;

/** Server simulation + state patch rate (Hz). */
export const SERVER_TICK_HZ = 20;
/** How often the client sends its movement to the server (Hz). */
export const CLIENT_SEND_HZ = 20;
/** How far behind real time remote players are rendered (ms). */
export const INTERPOLATION_DELAY_MS = 100;

/** Player movement (world units = blocks). */
export const PLAYER_WALK_SPEED = 8; // blocks per second
/** Server tolerance multiplier on top of walk speed before snapping a player back. */
export const SPEED_TOLERANCE = 1.5;

/** Island bounds: players are clamped to a square of this half-size around the origin. */
export const WORLD_HALF_SIZE = 60;

/** Spawn ring around the volcano. */
export const SPAWN_RADIUS = 20;

/** Player colors handed out in join order (hex). */
export const PLAYER_COLORS = [
  0xff6b35, 0x4ecdc4, 0xffd23f, 0xa06cd5, 0x3bceac, 0xee4266, 0x7bdff2, 0xc0d461,
] as const;

/** Display name rules (used for the Phase 0 temporary name and Phase 1 accounts). */
export const NAME_MIN = 3;
export const NAME_MAX = 16;
export const NAME_PATTERN = /^[A-Za-z0-9_]+$/;

/** Jumping (blocks, seconds). Peak height = JUMP_SPEED² / (2 · GRAVITY) = 1.8 blocks. */
export const GRAVITY = 40;
export const JUMP_SPEED = 12;
export const JUMP_MAX_HEIGHT = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);
/** Extra height the server accepts above JUMP_MAX_HEIGHT (float error, frame timing). */
export const JUMP_HEIGHT_TOLERANCE = 0.3;
