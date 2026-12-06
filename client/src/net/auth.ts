import {
  AUTH_ROUTES,
  type AccountInfo,
  type AuthErrorCode,
  type AuthErrorResponse,
  type AuthSuccess,
  type MeResponse,
  type NameAvailableResponse,
} from '@qztycoon/shared';
import { SERVER_HTTP_URL } from './serverUrl';

const TOKEN_KEY = 'dwarfland.session';

/** Thrown for answers from the server. Network failures throw a plain TypeError instead. */
export class AuthApiError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    readonly retryAfterMs?: number,
  ) {
    super(code);
  }
}

export function loadToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: the player will just log in again next time */
  }
}

async function call<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(SERVER_HTTP_URL + path, { ...init, headers });
  const body = (await res.json().catch(() => ({}))) as T & Partial<AuthErrorResponse>;
  if (!res.ok) throw new AuthApiError(body.error ?? 'server_error', body.retryAfterMs);
  return body;
}

export const authApi = {
  register(name: string, password: string): Promise<AuthSuccess> {
    return call(AUTH_ROUTES.REGISTER, { method: 'POST', body: JSON.stringify({ name, password }) });
  },
  login(name: string, password: string): Promise<AuthSuccess> {
    return call(AUTH_ROUTES.LOGIN, { method: 'POST', body: JSON.stringify({ name, password }) });
  },
  me(token: string): Promise<MeResponse> {
    return call(AUTH_ROUTES.ME, {}, token);
  },
  async logout(token: string): Promise<void> {
    await call(AUTH_ROUTES.LOGOUT, { method: 'POST', body: '{}' }, token).catch(() => {});
  },
  nameAvailable(name: string): Promise<NameAvailableResponse> {
    return call(`${AUTH_ROUTES.NAME_AVAILABLE}?name=${encodeURIComponent(name)}`);
  },
};

export type { AccountInfo };
