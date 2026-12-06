# P0-1 (client): Three.js scene with live multiplayer cubes

**Branch:** `client/p0-foundations` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Open the page, get a 3D island scene, move your cube with WASD, and see everyone else's cube move smoothly in real time.

## Context
- Read `PLAN.md` §3 and `CLAUDE.md`. The shared contract is in `shared/src/` (import from `@forgefall/shared`). The server is being built at the same time against the same contract, so **use the exact field and message names in `shared/src/types.ts` and `shared/src/messages.ts`.**
- Latest versions: `three` 0.187.x, `vite` 8.x, `@colyseus/sdk` 0.18.x (the client SDK; `colyseus.js` is the old name). Check the 0.18 SDK typings for the correct `Client`, `joinOrCreate`, and state-callback API (`getStateCallbacks` / `Callbacks`). Do not guess the 0.16 API.
- This is placeholder art. The real avatar comes in Phase 1, so keep rendering code organized for that (separate files for scene, player view, input, net).

## Files to create
- `client/package.json`: name `@forgefall/client`, `"type": "module"`, depends on `@forgefall/shared` (`"*"`), `three`, `@colyseus/sdk`, `preact`; scripts:
  - `dev`: `vite`
  - `build`: `vite build`
  - `preview`: `vite preview`
  - `typecheck`: `tsc -p tsconfig.json`
  - `test`: `vitest run --passWithNoTests`
- `client/tsconfig.json` (DOM libs, `jsx: react-jsx`, `jsxImportSource: preact`) and `client/vite.config.ts`:
  - `base: process.env.VITE_BASE ?? '/'` (GitHub Pages serves it from `/<repo>/`).
  - Dev server on port 5173.
- `client/index.html`, `client/src/main.ts`.
- `client/src/engine/`: renderer (antialias, sRGB output, ACES tone mapping, shadows on, resize handling, devicePixelRatio capped at 2), scene, lights (warm sun with shadows + hemisphere fill), a simple third-person follow camera.
- `client/src/world/island.ts`: placeholder island: a big flat basalt-grey block ground (`WORLD_HALF_SIZE` × 2 across), a simple stepped blocky volcano cone at the origin with an emissive orange top, teal sky color and light fog.
- `client/src/entities/PlayerView.ts`: a 1×2×1 beveled-looking box in the player's `color` with a floating name label (canvas texture sprite or CSS2D, your choice) and a small "nose" block so facing is visible.
- `client/src/engine/input.ts`: WASD/arrow movement relative to the camera at `PLAYER_WALK_SPEED`, facing the movement direction.
- `client/src/net/`:
  - Server URL from `import.meta.env.VITE_SERVER_URL`, defaulting to `ws://localhost:${DEFAULT_SERVER_PORT}`.
  - `joinOrCreate(ROOM.ISLAND, { name })`, where name comes from a quick prompt-free default: `Dwarf` + 4 random digits, stored in localStorage (Phase 1 replaces this with accounts).
  - Your own cube is client-predicted (moves immediately); send `C2S.MOVE` at `CLIENT_SEND_HZ` only when changed. On `S2C.CORRECT_POSITION`, snap to it.
  - Remote players: buffer their snapshots and render them `INTERPOLATION_DELAY_MS` in the past with linear interpolation (and shortest-angle rotY lerp) so motion is smooth at 20 Hz.
  - Add/remove PlayerViews as players join/leave; dispose geometry/materials on removal.
- A minimal HUD overlay (Preact is fine, or plain DOM for now): connection status ("Connecting… / Connected / Disconnected – retrying"), player count, your name. If the first connection takes >3 s, show "Waking the volcano… (the free server can take up to a minute)". Retry with backoff on failure.
- Unit tests for the interpolation buffer (pure function/class with no Three.js).

## Acceptance criteria
- [ ] `npm install` at the repo root succeeds, then `npm run typecheck -w client`, `npm test -w client`, and `npm run build -w client` pass.
- [ ] With the server running (`npm run dev -w server`, when available), two browser tabs on `http://localhost:5173` each see both cubes, and movement in one tab appears smoothly in the other.
- [ ] With no server running, the page still renders the scene and shows the retrying status (no crash, no console error spam).
- [ ] `VITE_BASE=/forgefall/ npm run build -w client` produces asset URLs under `/forgefall/`.
- [ ] No edits outside `client/` (except `package-lock.json` changes caused by installing your deps).

## How to test
Run the checks above. If the server branch isn't available in your worktree, verify the no-server behavior and the build; the coordinator will test the two-tab sync after merging.
