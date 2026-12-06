import { DEFAULT_SERVER_PORT } from '@qztycoon/shared';

/** Game server WebSocket URL (VITE_SERVER_URL in builds, localhost in dev). */
export const SERVER_WS_URL: string = import.meta.env.VITE_SERVER_URL || `ws://localhost:${DEFAULT_SERVER_PORT}`;

/** The same server's HTTP origin, for the auth API. */
export const SERVER_HTTP_URL: string = SERVER_WS_URL.replace(/^ws(s?):\/\//, 'http$1://').replace(/\/$/, '');
