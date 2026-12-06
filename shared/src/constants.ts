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

/** Half-size of the square that bounds the whole island (rendering, shadows). */
export const WORLD_HALF_SIZE = 60;
/** Players walk inside this circle around the origin; the beach and sea lie beyond it. */
export const WORLD_RADIUS = 56;

/** The volcano is solid: players can't walk inside this radius around the origin. */
export const VOLCANO_RADIUS = 13;

/** Spawn ring around the volcano (players without a plot spawn here). */
export const SPAWN_RADIUS = 20;

/** Forge plots: PLOT_COUNT squares of PLOT_SIZE blocks, centred on a ring around the volcano. */
export const PLOT_COUNT = 8;
export const PLOT_RING_RADIUS = 40;
export const PLOT_SIZE = 18;
/** Height of a plot's floating buy/claim button above the ground. */
export const PLOT_BUTTON_HEIGHT = 3.9;
/** How close (blocks, horizontal) a player must be to a hovering button to use it. */
export const BUTTON_RANGE = 12;
/** A plot stays reserved for its owner this long after they disconnect. */
export const PLOT_RESERVE_MS = 60_000;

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

/** Chat: longest message (characters) and anti-spam limits (per player). */
export const CHAT_MAX_LENGTH = 120;
export const CHAT_MIN_INTERVAL_MS = 700;
export const CHAT_BURST = 4;
export const CHAT_BURST_WINDOW_MS = 8000;
/** Recent messages a player receives when they join. */
export const CHAT_HISTORY = 30;
/** How long a speech bubble stays above a dwarf's head. */
export const CHAT_BUBBLE_MS = 5000;
