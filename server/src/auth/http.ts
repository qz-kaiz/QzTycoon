/** Express routes for /auth/*. CORS and the origin check are applied by app.ts before these. */
import express, { type Request, type Response, type Router } from 'express';
import { AUTH_ROUTES, type AuthErrorResponse } from '@qztycoon/shared';
import { AuthError, type AuthService } from './service.js';

const STATUS: Record<string, number> = {
  invalid_name: 400,
  weak_password: 400,
  bad_request: 400,
  name_taken: 409,
  bad_credentials: 401,
  unauthorized: 401,
  forbidden_origin: 403,
  rate_limited: 429,
  server_error: 500,
};

export function bearerToken(header: string | undefined | null): string | undefined {
  if (!header) return undefined;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m?.[1];
}

function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof AuthError) {
    const body: AuthErrorResponse = { error: err.code };
    if (err.retryAfterMs) {
      body.retryAfterMs = err.retryAfterMs;
      res.setHeader('Retry-After', String(Math.ceil(err.retryAfterMs / 1000)));
    }
    res.status(STATUS[err.code] ?? 400).json(body);
    return;
  }
  console.error('[auth] unexpected error', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'server_error' } satisfies AuthErrorResponse);
}

export function authRouter(auth: AuthService): Router {
  const r = express.Router();
  r.use(express.json({ limit: '4kb' }));
  // Never cache auth responses.
  r.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const handle =
    (fn: (req: Request, res: Response) => Promise<unknown>) =>
    (req: Request, res: Response): void => {
      fn(req, res).then(
        (body) => res.json(body),
        (err) => sendError(res, err),
      );
    };

  r.post(AUTH_ROUTES.REGISTER, handle((req) => auth.register(req.body?.name, req.body?.password, clientIp(req))));
  r.post(AUTH_ROUTES.LOGIN, handle((req) => auth.login(req.body?.name, req.body?.password, clientIp(req))));
  r.get(AUTH_ROUTES.ME, handle((req) => auth.authenticate(bearerToken(req.headers.authorization))));
  r.post(
    AUTH_ROUTES.LOGOUT,
    handle(async (req) => {
      await auth.logout(bearerToken(req.headers.authorization));
      return { ok: true };
    }),
  );
  r.get(AUTH_ROUTES.NAME_AVAILABLE, handle((req) => auth.nameAvailable(req.query.name, clientIp(req))));

  // Malformed JSON bodies from express.json() land here.
  r.use((err: unknown, _req: Request, res: Response, _next: () => void) => {
    void _next;
    if (err && typeof err === 'object' && 'type' in err) {
      res.status(400).json({ error: 'bad_request' } satisfies AuthErrorResponse);
      return;
    }
    sendError(res, err);
  });
  return r;
}
