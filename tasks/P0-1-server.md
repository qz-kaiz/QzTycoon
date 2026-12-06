# P0-1 (server): Colyseus island room with synced player positions

**Branch:** `server/p0-foundations` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
A minimal, authoritative Colyseus server that the Phase 0 client can join to see other players move.

## Context
- Read `PLAN.md` §3 and `CLAUDE.md`. The shared contract is in `shared/src/` (import from `@forgefall/shared`). The client is being built at the same time against the same contract, so **use the exact field and message names in `shared/src/types.ts` and `shared/src/messages.ts`.**
- Latest versions: `colyseus` 0.18.x, `@colyseus/schema` 5.x, `@colyseus/testing` 0.18.x. Check the 0.18 docs/typings for the correct server bootstrap API (`defineServer`/`defineRoom` or `Server` + transport). Do not guess the 0.16 API.
- The root uses npm workspaces. TypeScript source runs directly (no build step): use `tsx` for both `dev` (watch) and `start`.

## Files to create
- `server/package.json`: name `@forgefall/server`, `"type": "module"`, depends on `@forgefall/shared` (`"*"`), scripts:
  - `dev`: `tsx watch src/index.ts`
  - `start`: `tsx src/index.ts`
  - `typecheck`: `tsc -p tsconfig.json`
  - `test`: `vitest run`
- `server/tsconfig.json` extending `../tsconfig.base.json` (add Node types and whatever decorator settings @colyseus/schema 5 needs).
- `server/src/index.ts`: HTTP + WebSocket server on `process.env.PORT ?? DEFAULT_SERVER_PORT`.
  - `GET /health` → `200 {"ok":true}` (Render health check).
  - CORS: allow origins from env `ALLOWED_ORIGINS` (comma-separated); default to allowing `http://localhost:5173` and `http://127.0.0.1:5173`.
  - Register room `ROOM.ISLAND` → `IslandRoom`.
- `server/src/schema/IslandState.ts`: `PlayerState` and `IslandState` schema classes whose fields match `PlayerStateShape`/`IslandStateShape` exactly (`players` is a MapSchema keyed by sessionId).
- `server/src/rooms/IslandRoom.ts`:
  - `maxClients = ISLAND_MAX_PLAYERS`, patch rate and simulation interval from `SERVER_TICK_HZ`.
  - `onJoin`: create a `PlayerState`. Name = `options.name` if `isValidName`, else `Dwarf####`. Color = first `PLAYER_COLORS` entry not in use. Spawn evenly on a ring of `SPAWN_RADIUS`, y = 0.
  - `onMessage(C2S.MOVE)`: validate every field with `isFiniteNumber`; clamp x/z with `clampToWorld`; y clamped to `[0, 50]`. Reject moves faster than `PLAYER_WALK_SPEED * SPEED_TOLERANCE` (using time since that player's last accepted move, with a small allowance for the first move and jitter). On rejection, send `S2C.CORRECT_POSITION` with the last accepted position and do not apply the move.
  - Per-client rate limit: drop MOVE messages beyond ~2× `CLIENT_SEND_HZ` per second.
  - `onLeave`: remove the player.
  - Update `state.serverTime` each tick.
- `server/src/systems/movement.ts`: the pure validation function(s) (no Colyseus imports) so they are unit-testable and can later move to `shared/src/logic.ts`.
- Tests (`vitest`): movement validation (normal move OK, teleport rejected, NaN rejected, bounds clamped), plus a room test with `@colyseus/testing` if it works cleanly with 0.18 (two clients join, one moves, the other sees the new position).
- `server/.env.example` documenting `PORT` and `ALLOWED_ORIGINS`.

## Acceptance criteria
- [ ] `npm install` at the repo root succeeds, then `npm run typecheck -w server` and `npm test -w server` pass.
- [ ] `npm run dev -w server` starts and logs the port; `curl http://localhost:2567/health` returns `{"ok":true}`.
- [ ] Two clients can join `island`; positions sync; invalid/teleport moves are corrected.
- [ ] No edits outside `server/` (except `package-lock.json` changes caused by installing your deps).

## How to test
Run the tests, start the server, hit `/health`. If the client branch isn't available, a tiny Node script using `@colyseus/sdk` to join with two clients is fine for a manual check (keep it in `server/scripts/`).

## Report (server-dev)
- Done:
  - `server/` workspace (`@forgefall/server`): Colyseus 0.18.12, @colyseus/schema 5.0.52, @colyseus/testing 0.18.6, tsx. `npm run typecheck -w server` and `npm test -w server` pass (17 tests); root `npm run typecheck` passes.
  - `src/app.ts` builds the `Server` (explicit `WebSocketTransport`, `express` hook for `GET /health` -> `{"ok":true}`, CORS allowlist from `ALLOWED_ORIGINS` applied to `/health` and the matchmaker via `matchMaker.controller.getCorsHeaders`). `src/index.ts` listens on `PORT ?? DEFAULT_SERVER_PORT`. Verified: `npm run dev -w server` logs the port, `curl /health` returns `{"ok":true}`.
  - `IslandRoom` (`ROOM.ISLAND`): maxClients/patchRate/sim interval from shared constants, name validation with `Dwarf####` fallback, first-free color, ring spawn (slot = color index), MOVE validation (type/finite/clamp, y in [0,50]), `CORRECT_POSITION` on rejection, per-client limit of 2x `CLIENT_SEND_HZ` msgs/sec (excess dropped silently), `serverTime` updated per tick, removal on leave.
  - Speed check in pure `systems/movement.ts` uses a distance budget (token bucket: refill at `PLAYER_WALK_SPEED*SPEED_TOLERANCE` b/s, cap 0.5 s worth) rather than a plain dist/dt check. It tolerates jitter and bursts but defeats idle-then-teleport and flooding with tiny moves. Speed is horizontal only (y is just clamped).
  - Tests: movement unit tests (normal, sustained 20 Hz, teleport, idle banking, flooding, invalid payloads, bounds clamp), rate limiter, spawn, and a `@colyseus/testing` room test (two clients, sync visible to the other client, correction message, serverTime, leave). It uses port 2568.
- Not done / untested:
  - Not tried against the real client. WebSocket upgrades have no Origin check (only HTTP CORS headers); fine for Phase 0, revisit with auth in Phase 1.
  - Matchmaker CORS: for a disallowed origin the server returns the first allowed origin in the header (browser blocks it); it does not reject the request.
  - `npm install` warns about unapproved install scripts (esbuild, msgpackr-extract); harmless. `npm audit` reports 17 low/moderate vulns in transitive deps; not addressed.
  - Root `workspaces` lists `client`, which does not exist on this branch; install still worked.
- How to try it: `npm run dev -w server`, then `curl http://localhost:2567/health`. `npm test -w server` for room flow. Client: `new Client('ws://localhost:2567').joinOrCreate('island', { name })`, `room.send('move', {x,y,z,rotY})`.
- Proposed shared changes: none required. Optional: move `applyMove`/`parseMove`/`RateLimiter` and the `MAX_SPEED`/budget constants to `shared/src/logic.ts` if the client wants prediction that matches the server's budget (client should send at most 8 b/s * dt; walking at 20 Hz is well within limits).
- New dependencies (and why): `colyseus` (server framework, bundles ws transport/matchmaker), `@colyseus/schema` (state), `tsx` (run TS directly, per brief), dev: `@colyseus/testing`, `@types/node`. Vitest/TypeScript come from the root.
- New env vars: `PORT`, `ALLOWED_ORIGINS` (documented in `server/.env.example`).
