# QzTycoon: handoff context (2026-12-06)

Use this file to pick the project up in a new session. Design and roadmap are in `PLAN.md`, team rules in `CLAUDE.md`.

## Where things are
- **Repo:** https://github.com/qz-kaiz/QzTycoon (public, branch `main`). Clone it into the new project folder: `gh repo clone qz-kaiz/QzTycoon .`
- **Live client:** https://qz-kaiz.github.io/QzTycoon/. It is deployed by `.github/workflows/deploy-pages.yml` on every push to `main`. CI (`ci.yml`) runs typecheck, tests and build.
- **Server:** not deployed yet. `render.yaml` is ready for Render, via New → Blueprint.
- **Database:** not set up yet. Supabase is planned for Phase 1 accounts.

## Decisions made with the user
- **Game:** a blocky, cartoon, Roblox-style tycoon with a **Volcano Forge** theme (it was called "Forgefall" until it was renamed to QzTycoon).
- **Multiplayer:** a **Colyseus** authoritative server on Render, with the client on GitHub Pages and **Supabase Postgres** accessed only from the server.
- **PvP:** **base raids plus a ranked arena** ("The Caldera"), along with eruption events that create a contested crater.
- **Purchases:** **hovering 3D buy buttons** (hover to inspect with an info card and ghost preview, then click, E or tap to buy). Players never walk onto pads to buy.
- **Accounts:** **name and password only**, with no email. Players stay signed in through a 90-day sliding session token in localStorage. The server hashes passwords with Argon2id and stores only hashes of session tokens. Logins are rate-limited. Because there is no email, there is no password reset. Accounts were moved to **Phase 1**.
- **Guardrails:** no real-money purchases or loot boxes.

## Team workflow
- **Opus coordinator:** owns `shared/`, `PLAN.md`, `tasks/` and `docs/`. Writes briefs, reviews, merges and playtests.
- **Sonnet subagents:** `client-dev` owns `client/` and `server-dev` owns `server/`. Their definitions are in `.claude/agents/`.
- **Per phase:**
  1. Update the `shared/` contract.
  2. Write `tasks/P<n>-<k>-{client,server}.md`.
  3. Run both agents in parallel on separate branches.
  4. Merge, then playtest with two browser tabs.
- **Gotcha:** the Agent tool's `isolation: "worktree"` failed with `'$GIT_DIR' too big`, because the path was too long on Windows. The workaround was manual `git worktree add -b <branch> <short path> main`, telling each agent to work only in its worktree's absolute path. A short project path may avoid the problem.
- **Gotcha:** when branches merge, `package-lock.json` conflicts. Take one side, then run `npm install`.

## Stack (versions installed Dec 2026)
- npm workspaces: `shared`, `server`, `client`. TypeScript runs directly, with no build step for shared or server (`tsx`).
- **Server:** colyseus 0.18.12, @colyseus/schema 5.x, @colyseus/testing. The dev script pins `--port 2567`, because the preview launcher's `PORT=5173` leaked into the server. In production the server uses `PORT`.
- **Client:** Vite 8, three 0.187, @colyseus/sdk 0.18 (the old name was colyseus.js), and Preact. `VITE_BASE` is the Pages sub-path and `VITE_SERVER_URL` is the server URL (from the repo variable `SERVER_URL`).
- `npm run dev` runs both. `.claude/launch.json` has the `qztycoon-dev` preview config.

## Phase 0 status: done locally
- **Server:** `IslandRoom` syncs player positions at 20 Hz. Moves are validated with a distance budget, rate-limited, and corrected with `correctPosition`. `/health` responds, and CORS comes from `ALLOWED_ORIGINS`. 17 tests.
- **Client:** placeholder island and volcano, colored cubes with name labels, WASD with a camera-relative follow camera, prediction plus remote interpolation, and a HUD that shows "Waking the volcano…" and retries.
- **Verified:** two browser tabs see each other move, with no errors. All 29 tests pass.
- **Known issues:**
  - Tabs in the same browser share a temporary name. Accounts will fix this.
  - The bundle is about 200 KB gzipped, with no code splitting.
  - WebSocket connections have no Origin check yet. Add one with auth in Phase 1.

## Next steps
1. **The user sets up a Render account** and deploys the Blueprint, then shares the server URL. The coordinator then:
   - sets the repo variable `SERVER_URL` (as `wss://…`),
   - sets `ALLOWED_ORIGINS=https://qz-kaiz.github.io` on Render,
   - redeploys Pages.
2. **The user creates a Supabase project** (needed for Phase 1).
3. **Phase 1:** accounts, the dwarf avatar, the real island with 8 claimable plots, chat. Start by extending `shared/` with the auth contract.
4. **Optional quick wins:** code splitting, a two-browser Playwright smoke test in CI, `docs/art-style.md`.
