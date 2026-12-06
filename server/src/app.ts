import { Server, WebSocketTransport, matchMaker } from 'colyseus';
import type { NextFunction, Request, Response } from 'express';
import { ROOM } from '@qztycoon/shared';
import { authRouter } from './auth/http.js';
import { AuthService } from './auth/service.js';
import { MemoryStore } from './auth/store.js';
import { createIslandRoom } from './rooms/IslandRoom.js';

export const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

export function parseAllowedOrigins(env: string | undefined): string[] {
  const list = (env ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_ALLOWED_ORIGINS;
}

/**
 * Origin policy: browsers always send `Origin` on cross-site fetches and WebSocket upgrades, so a
 * request that carries an Origin not on the list came from someone else's web page and is refused.
 * Requests without an Origin come from non-browser clients (tests, bots); they cannot ride a
 * player's browser, and they still need a valid session token to join a room.
 */
export function makeOriginCheck(allowedOrigins: string[]) {
  return (origin: string | null | undefined): boolean => !origin || allowedOrigins.includes(origin);
}

export interface GameServerOptions {
  allowedOrigins?: string[];
  auth?: AuthService;
  /** Number of reverse proxies in front of the server (Render: 1). Used to find the client IP. */
  trustProxyHops?: number;
}

/** Build the game server (not yet listening). */
export function createGameServer(opts: GameServerOptions = {}): Server {
  const allowedOrigins = opts.allowedOrigins ?? parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  const auth = opts.auth ?? new AuthService(new MemoryStore());
  const originOk = makeOriginCheck(allowedOrigins);
  const isListed = (origin: string | null | undefined): origin is string => !!origin && allowedOrigins.includes(origin);

  // Matchmaking HTTP CORS: only echo allowed origins (default would echo any origin).
  matchMaker.controller.getCorsHeaders = (headers: Headers) => {
    const origin = headers.get('origin');
    return { 'Access-Control-Allow-Origin': isListed(origin) ? origin : (allowedOrigins[0] ?? '') } as Record<string, string>;
  };

  const server = new Server({
    transport: new WebSocketTransport({
      // Game connection origin check: refuse the WebSocket handshake from foreign web pages.
      beforeUpgrade: (_request, context) => {
        if (!originOk(context.headers.get('origin'))) return new Response('forbidden origin', { status: 403 });
      },
    }),
    greet: false,
    express: (app) => {
      app.set('trust proxy', opts.trustProxyHops ?? Number(process.env.TRUST_PROXY_HOPS ?? 0));
      app.use((req: Request, res: Response, next: NextFunction) => {
        const origin = req.headers.origin;
        if (isListed(origin)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Max-Age', '600');
          res.setHeader('Vary', 'Origin');
        }
        if (req.path.startsWith('/auth/')) {
          if (!originOk(origin)) {
            res.status(403).json({ error: 'forbidden_origin' });
            return;
          }
          if (req.method === 'OPTIONS') {
            res.status(204).end();
            return;
          }
        }
        next();
      });
      app.get('/health', (_req: Request, res: Response) => {
        res.status(200).json({ ok: true, store: auth.store.kind });
      });
      app.use(authRouter(auth));
    },
  });
  server.define(ROOM.ISLAND, createIslandRoom(auth, originOk));
  return server;
}
