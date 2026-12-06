import { Server, WebSocketTransport, matchMaker } from 'colyseus';
import { ROOM } from '@forgefall/shared';
import { IslandRoom } from './rooms/IslandRoom.js';

export const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

export function parseAllowedOrigins(env: string | undefined): string[] {
  const list = (env ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_ALLOWED_ORIGINS;
}

/** Build the game server (not yet listening). */
export function createGameServer(allowedOrigins: string[] = parseAllowedOrigins(process.env.ALLOWED_ORIGINS)): Server {
  const isAllowed = (origin: string | null | undefined): origin is string =>
    !!origin && allowedOrigins.includes(origin);

  // Matchmaking HTTP CORS: only echo allowed origins (default would echo any origin).
  matchMaker.controller.getCorsHeaders = (headers: Headers) => {
    const origin = headers.get('origin');
    return { 'Access-Control-Allow-Origin': isAllowed(origin) ? origin : allowedOrigins[0] ?? '' } as Record<string, string>;
  };

  const server = new Server({
    transport: new WebSocketTransport(),
    greet: false,
    express: (app) => {
      app.use((req: any, res: any, next: () => void) => {
        const origin = req.headers.origin as string | undefined;
        if (isAllowed(origin)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
        next();
      });
      app.get('/health', (_req: unknown, res: any) => {
        res.status(200).json({ ok: true });
      });
    },
  });
  server.define(ROOM.ISLAND, IslandRoom);
  return server;
}
