# Forgefall — project rules

Blocky multiplayer 3D volcano-forge tycoon. Full design and roadmap: `PLAN.md`.

## Team
- **Coordinator (Opus, main session):** owns `shared/`, `PLAN.md`, `tasks/`, `docs/`. Writes briefs, reviews, merges, playtests, balances.
- **client-dev (Sonnet subagent):** owns `client/`. Definition: `.claude/agents/client-dev.md`.
- **server-dev (Sonnet subagent):** owns `server/`. Definition: `.claude/agents/server-dev.md`.

## Coordinator workflow, per phase
1. Update `shared/` first (messages, schema field names, economy data) so both sides build against one contract.
2. Write `tasks/P<phase>-<n>-client.md` and `tasks/P<phase>-<n>-server.md`. Each brief has: Goal, Context, Files, Acceptance criteria, How to test.
3. Spawn `client-dev` and `server-dev` **in parallel**, each with `isolation: "worktree"`, and tell each one its brief path and branch name (`client/p<phase>-<slug>`, `server/p<phase>-<slug>`).
4. When both report: read the reports and diffs, apply approved "Proposed shared changes", merge both branches into `main`, then run `npm run typecheck && npm test` from the root.
5. Playtest: start the server and two browser clients, walk through the phase gate in `PLAN.md`, and log bugs as the next briefs.
6. Give the user a short phase summary, the live link, and what to try.

## Hard rules
- One owner per folder. Subagents never edit `shared/` or each other's folder.
- The server is authoritative over money, purchases, hits, loot, and scores.
- All tunable numbers live in `shared/src/economy.ts` and `shared/src/constants.ts`.
- No secrets in the repo. Server secrets come from environment variables (Render dashboard); `server/.env.example` documents them.
- No real-money purchases, loot boxes, or other predatory mechanics.
- Every merge to `main` must pass typecheck, tests, and build.

## Commands (after Phase 0)
- `npm install`: install all workspaces
- `npm run dev`: client (Vite) and server (Colyseus) together
- `npm run typecheck` / `npm test` / `npm run build`
