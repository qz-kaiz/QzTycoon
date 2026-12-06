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
