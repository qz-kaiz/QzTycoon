# Dwarfland (repo: QzTycoon): handoff context (updated 2026-12-07, Phase 3)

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
- **Name:** the game is now called **Dwarfland**; the repo name is unchanged.
- **Art:** characters are scripted Blender models exported to glTF (`docs/art-pipeline.md`), while the island and props are code-built. Kaiz's loose style references: a chubby, soft cartoon dwarf, friendly dinos, and volcanoes with glowing lava.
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

## Phase 1 status: built, in four stacked PRs (#1 → #2 → #3 → #4)
Merge them in order. Each PR's base is the previous branch, and GitHub retargets the next one to `main` after each merge.
- **#1 Accounts + origin check** (`phase1/accounts`): name + password accounts with Argon2id hashes, SHA-256-hashed 256-bit session tokens, 90-day sliding sessions, login/sign-up throttling, `/auth/*` routes, and Create account / Log in / Welcome back screens. The game room only seats valid sessions. One avatar per account: a newer tab replaces the older one with close code 4001. Origin checks run on the WebSocket handshake, matchmaking and the auth API.
- **#2 Dwarf avatar** (`phase1/dwarf`): Blender-scripted dwarf (`tools/blender/build_dwarf.py` → `client/public/models/dwarf.glb`) with Idle/Walk/Jump clips and a per-player tunic color. Space jumps (the server caps height at one jump). Orbit camera with drag and wheel.
- **#3 Island + plots** (`phase1/island`): code-built volcano island, a solid volcano with lava streams, and 8 plots. Claiming uses the hovering-button system (`HoverButton`, `Interactor`, `InfoCard`) that Phase 2 buy buttons will reuse. One plot per player. A plot is held 60 s after its owner disconnects and restored when they rejoin.
- **#4 Chat** (`phase1/chat`): sanitized and word-filtered chat with rate limits (700 ms between lines, 4 per 8 s), 30-line history for newcomers, join/leave/claim system lines, speech bubbles, and client-side `/mute Name`.
- **Gate playtest (headless Chrome, two accounts):** sign-up to in-game in about 3–7 s. Both players claimed plots, chatted both ways and saw bubbles. One closed the browser, reopened it, landed on "Welcome back" and got their plot back. No console errors.
- **Tests:** 54 (shared 8, server 36, client 10), plus a real-Postgres check of the store.

## Setup still needed from the user
1. **Supabase:** create a project. Under **Connect**, copy the **Session pooler** URI (Render can't reach the IPv6-only direct host). No API keys are needed: the server talks to Postgres directly and creates its own `dwarfland` schema (RLS on, hidden from Supabase's REST API) on first start.
2. **Render:** deploy the Blueprint (New → Blueprint → this repo). When it asks, set `DATABASE_URL` (the URI above, with the database password; the user pastes it, it is never shared in chat) and `ALLOWED_ORIGINS=https://qz-kaiz.github.io`. `NODE_ENV` and `TRUST_PROXY_HOPS=1` come from `render.yaml`. `DATABASE_CA_CERT` is optional.
3. **Then the coordinator** sets the repo variable `SERVER_URL` to `wss://<render host>` and re-runs the Pages deploy.

Until `DATABASE_URL` is set, accounts live in server memory and vanish whenever the free Render instance sleeps or restarts.

## Known issues / notes
- Plots and positions aren't saved across server restarts yet (Phase 4 saves).
- Only the volcano collides. Trees sit outside the walkable circle, and plot pillars, signs and rocks can be walked through.
- Bundle is about 240 KB gzipped (three + GLTFLoader). Code splitting is still a quick win.
- `tsx watch` sometimes misses edits to server files during `npm run dev`. Restart it if the client and server seem out of sync.
- Lint: two old `any`s in `client/src/net/NetClient.ts`. CI doesn't run eslint.
- Headless playtests: `npm run dev`, then drive the client with Playwright. In dev builds, `window.__dwarfland` exposes `pos`, `plot`, `hovered` and `chat` for assertions. Software-rendered frames are slow, and each frame's step is capped at 0.1 s, so wait on state, not time.
- Phase 1 was built by the coordinator directly rather than through the client-dev/server-dev subagents.

## Next steps
1. Kaiz: Supabase + Render setup above, then send the Render URL.
2. Merge PRs #1–#4 in order, then wire `SERVER_URL` and play the live link with two browsers.
3. **Phase 2 (tycoon loop):** start with `shared/src/economy.ts`. Buy buttons reuse `HoverButton` (icon, price label, info card, ghost preview via `onHoverChange`).
4. **Optional quick wins:** code splitting, a two-browser Playwright smoke test in CI (the dev hook makes it easy), more scripted characters (the friendly dinos from the style references).

## The new plan (Phases 2 to 7)
The roadmap in `PLAN.md` §5 (arena, raids) is replaced by the "Dwarfland: Dinos, Areas & Mines Plan" doc
(https://claude.ai/artifact/QxkJYkC4vpTrrR8VkaaKBt): dinos are power, three islands (Volcano, Jungle,
Swamp) gated by power, PvP only in mines (a kill steals one random squad dino unless the killer's squad
power is 3x yours), eruptions every 20 min, Reforge keeps dinos. Order: P2 saves + money loop, P3 dinos,
P4 combat + volcano mine, P5 Jungle + Swamp, P6 eruptions/parties/leaderboards/Reforge/offline, P7 polish.

## Phase 2 status: merged (PR #5)
Ore rocks, hand mining, backpack, furnace, vault, Collect, 17 hover-button upgrades, droppers unlocked
by mining an ore 25 times, saves (`dwarfland.saves`, JSON, v2 since Phase 3). All rules in
`shared/src/economy.ts`.

## Phase 3 status: dinos
264 species (`tools/data/dinosaurs.json` → `python3 -I tools/gen_dinos.py` → `shared/src/dinoData.ts`),
rules in `shared/src/dinos.ts`. Fossils from hand-broken rocks (12%, pity 10), Fossil Lab on every plot
(revive, craft pieces with bone dust), daily 4-species Dino Shop stall, levels from duplicates, power
→ income bonus (cap +50%), Dino-dex (key B). Dinos are code-built (12 body types,
`client/src/entities/dino/`), no Blender. Dev previews without a server: `/?dinos=all|every|herd|shop|dex|lab|hud`.

## Phase 4 status: combat and the volcano mine
Regions, not rooms: the mine is a region of the same room, 1000 blocks east (`shared/src/world.ts`,
`REGIONS`, `PORTALS`, `collideRegion`). Rules in `shared/src/combat.ts` (strength = sqrt(1 + squadPower/100),
mobs, spawns, theft rule). Server systems `server/src/systems/combat.ts` and `mobs.ts`; the room has a
replaceable `timeSource` for tests. Client: `world/mine.ts`, `world/mobs.ts`, `world/Squads.ts`,
`world/portals.ts`, `world/borders.ts`, `ui/SquadPanel.tsx`. Borders (plot safe zone) currently require
the Gold Dropper; Phase 5 should switch the requirement to unlocking the Jungle.
Dev preview: `/?preview=mine&at=<z>`.

## Phase 5 status: Jungle and Swamp, weapons, riding
Six regions in the one room: `volcano` (0,0), `volcano_mine` (1000,0), `jungle` (2000,0),
`jungle_mine` (2000,400), `swamp` (3000,0), `swamp_mine` (3000,400). Boats: `ISLANDS` (power gate +
one-time ticket, `dock`, `arrive`) and `travelCheck` in `shared/src/world.ts`; server
`systems/travel.ts`. Unlocked islands are in player `islands` (saves v4). Island-gated upgrades use
`requiresIsland` (`visibleUpgrades(owned, islands)`, `buyRefusal(..., islands)`); Plot Borders now need
the Jungle. All three mines share one cavern template (`MINE_ORIGINS`, `MOB_SPAWNS` from
`MINE_MONSTERS`). Wild dinos are mobs with kind `wild_dino` + `species` (one per `WILD_SPAWNS`),
passive, tamed by the top damager (`tamerOf`), rerolled on respawn (`rollWildSpecies`); server
`systems/wild.ts` + `mobs.ts`. Weapons (`WEAPONS`, damage = pickaxe hit × mult × strength), lava bombs
(`BOMB_*`), riding (`canRide`, `mountRefusal`, `MOUNT_SPEED_MULT`) in shared; server
`systems/weapons.ts`. Client: `world/outerIsland*`/landmarks/docks, themed mines, travel panel, weapon
bar, bomb aiming, riding. Previews: `?preview=jungle|swamp|volcano&view=orbit|tree|cave|dock|wild`,
`?preview=mine&island=jungle|swamp&at=<z>`, `?panel=travel`, `?preview=weapons&view=hammer|bomb|bolt|rack`,
`?preview=ride&dino=<id>`. Dev hook: the ridden dino is `__dwarfland.mounted` (`mount(id)` sends).

## Phase 6 status: eruptions, endgame, Dino-dex rewards (part 1)
Eruptions run on a fixed wall-clock schedule (`shared/src/eruption.ts`, `eruptionAt`): every 20 min a
60 s warning, then the Crater Depths (region `crater`, circle at (1200, 0)) open for 3 min through the
`crater_in` crack in the Volcano Mine (`eruptionOnly` portal); the seal moves everyone left inside to
`CRATER_EXIT` with their ore. Every room sees the same phase. State:
`eruptionPhase`, `eruptionEndsAt` (serverTime ms), `eruptionCycle` (seeds the client-only lava rain,
`lavaDropsBetween`). Magma Core (`magma_core`, $1M ingot, eruption-only, no dropper) sits on the last
10 rock indices; every Magma Core rock gives a Legendary/Mythic piece (`FOSSIL_CHANCE_BY_ORE`).
Endgame (`shared/src/endgame.ts`): the Grand Forge ($50B since the Phase 7 balance pass, needs every ore automated and the Swamp)
enables Reforge (`C2S.REFORGE` at the forge): resets cash, machines (except borders) and discoveries,
pays `embersForReforge(netWorth)` Embers (+2% income each, forever, `embersEarned`); the Ember shop
(`EMBER_ITEMS`, `C2S.BUY_EMBER`, key H) sells forever-machines (Ember Anvil x1.5, Ember Bellows
droppers +50%), perks (Memory Stone, Head Start, Lucky Pick) and hats. Hats (`HATS`, `C2S.SET_HAT`)
also come from completing an island's Dino-dex (`found` = species ever owned; `completedIslands`):
+5% income, a hat and a name-tag badge per island. Income = `incomeMultiplier({power, found,
embersEarned, emberItems})`. Offline earnings: 25% speed for up to 4 h (`offlineEarnings`), paid to
cash on join with a `WELCOME_BACK` popup. Saves v5 also keep leaderboard stats (`power`, `earned`,
`bestNetWorth`, weekly baseline `week`). Server: `systems/eruption.ts`, `systems/endgame.ts`.
Client: `world/crater.ts`, `world/crack.ts`, `world/eruptionFx.ts`, `world/machines/grandForge.ts`,
`entities/hats.ts`, `ui/Endgame.tsx`, `ui/EmberPanel.tsx`. Previews: `?preview=crater`,
`?preview=eruption&phase=warning|open`, `?preview=grandforge[&reforge=1]`, `?preview=hats`,
`?panel=embers`. Playtest server: `POST 127.0.0.1:2599/eruption {"phase": "open"}` jumps the volcano,
`/grant` also takes `embers`, `emberItems`, `found` ('all' or island ids), `hat`, `vault`.

## Phase 6 status: parties, minimap, leaderboards (part 2)
Parties (`shared/src/social.ts`, server `systems/parties.ts` `PartyBook`): up to `PARTY_MAX` 4, invites
last 60 s (`C2S.PARTY_INVITE`/`PARTY_RESPOND`/`PARTY_LEAVE`, `S2C.PARTY_INVITE`), state `player.party`
(shared id, '' = none, not saved; leaving the room leaves the party, a party of one disbands).
`canHitPlayer` refuses same-party hits (`attack_party`) for melee, bombs and squad dinos. Monster cash
is split with `splitCash` among members in the region within `PARTY_SHARE_RANGE` (separate fossil
rolls); a beaten wild dino is tamed by every member of the pool that did the most damage. A party
member's boat trip takes along members at the same dock who already have the ticket (`party_sailed`).
Leaderboards (`systems/leaderboards.ts`, `AccountStore.leaderboardRows`): Total Power, Richest (best
net worth; weekly = cash earned) and Species Found, all-time and weekly (gains since the ISO week
began), top 50 plus your own row, cached 30 s per process, `C2S.LEADERBOARD` at most 1/s. Client:
`logic/social.ts`, `ui/Social.tsx` (player card from clicking a name tag, party panel P, invite
popups, party list), `ui/Minimap.tsx` (M; party members only), leaderboards panel L. Previews:
`?panel=party`, `?panel=leaderboard`, `?preview=minimap&region=<id>`, `?preview=invite`,
`?preview=playercard`. Dev hook: `party`, `invites`, `leaderboards`, `minimap`, `players`,
`nameTagScreen(id)`, `card`. A three-player headless playtest passed: name-tag invite, panel invite,
eruption rush through the crack, Magma Core, no friendly fire, crater seal, shared slime cash, boat
together, leaderboards, leave, disconnect. The Postgres leaderboard query has not been run
against the real database.

## Phase 7 status: polish and balance (wave 1)
Client: sound and music (`client/src/audio/`: WebAudio synthesis, no files; 30 effects, 7 procedural
tracks per region with crossfades, voice cap and rate limits; volume sliders and mute N), loading
card, game menu (gear button or Esc: Resume, Settings, Controls, Log out), settings (volumes,
quality Low/Medium/High, camera speed, FPS, hide tips), a 12-step tutorial derived from game state
(`logic/tutorial.ts`), wild-dino tags moved under the HUD. Previews: `?panel=menu|settings|controls`,
`?preview=loading`, `?preview=tutorial&step=<0-11>`, `?preview=music` (sound board for every track and
effect: listen there). Server: regions without players sleep (mobs, wild dinos), plot production at
4 Hz, `serverTime` at 4 Hz, save right after offline pay, `party_expired` to the inviter;
`npm run loadtest -w server` (bots, tick/CPU/bytes table: 8 players ~0.2 ms mean tick, ~4% of a
core here). Balance: `tools/sim/week.ts` plays a simulated week (see `tools/sim/README.md`). Tuned
from it: Grand Forge $10B -> $50B, Swamp tower floors x20 (Bogsteel $2B, Moonstone $5B, Sunstone
$15B), `EMBER_SCALE` 10 -> 4, Mythic weight doubled in every fossil table (Sunstone, Magma Core,
Amber Golem, Will-o'-Wisp, Mud Titan). Sim medians (5 seeds, two 45-min sessions a day): efficient
player Grand Forge day 5.3, casual (25% idle) day 6.0, slow (40% idle) day 7.2; Jungle day ~2, Swamp
day ~4.6, first Mythic day 6-8; a second run takes about a third of the first.

## Phase 7 status: polish (wave 2)
Effects for the plan's five moments (`world/MomentFx.ts`, pooled, quality-aware): revive (bones fly
in, snap flash and ring, rarity confetti), buying (coins fly into the button, machine pops in),
a new dropper's first block (`FirstDropTracker`), the eruption warning (edge glow, ash, red sky,
camera shake; Settings has "Reduce camera shake"), a stolen dino (puff and streak). Also hit sparks,
damage numbers, knockout stars, level-up ring, rare-dino glow, footstep dust. Performance:
`?preview=stress` (8 full plots, 160 roaming dinos, dwarfs, squads, mobs) and `__dwarfland.perf`;
static plot meshes baked per plot (`world/bake.ts`), far dinos/dwarfs frozen or simplified, a shadow
box that follows the player; software-GL draw calls in the stress view fell from ~11,400 to ~600
(Medium). Bundle: `vendor-three` and `vendor-net` chunks, entry 165 KB gzip (was one 375 KB chunk).
The sound board (`?preview=music`) also works on the live site. Playtest `/grant` takes `fossils`.

## Phase 7 status: plan audit fixes
After all phases were built, the live game was checked against every item of the plan doc. Three
gaps were closed. The Washer now needs the Iron Dropper and the Auto-Collector the Gold Dropper, as
the plan's unlock order says. Every claimed plot has a Dino Barn (`world/Barn.ts`, `logic/barn.ts`):
the strongest `PLOT_ROAM_MAX` (20) dinos roam, the rest rest inside and one swaps out every 6 to 11 s;
its card lists who is napping and a click (or E at its doors) opens the Squad panel for the owner.
Squad dinos fight in their own style (`SQUAD_STYLE_BY_BODY` in `shared/src/combat.ts`): heavy bodies
rear up and stomp (1.6 s), raptors and domeheads dart (0.6 s), flyers dive (1.3 s), duckbills and
swimmers lunge (1.0 s). The server gives each squad dino its own timer (`squadNext`), first hits
staggered by slot; damage per second is unchanged. Previews: `?preview=barn`, `?preview=squadstyles`.
The audit itself, with the remaining deviations, is in the thread's Claude Doc.

## Headless playtest recipe
`npm run dev`; register with `POST /auth/register` (Origin http://localhost:5173), put the token in
localStorage `dwarfland.session`, click Play, wait ~2 s, probe S and D (W can be blocked by the gold rock at (17.5, 0)) to learn directions, then drive the game with
`window.__dwarfland.net.*` (dev only: mine, deposit, collect, buy, revive, craftPiece, buyDino).
Launch Chromium with `--use-gl=angle --use-angle=swiftshader`.
To jump ahead (cash, dinos, islands, upgrades, teleports) run the playtest server instead of the dev
server: `npx tsx --tsconfig server/tsconfig.json tools/playtest/server.ts` (real game server on 2567,
in-memory accounts) plus `npm run dev -w client`, then `POST 127.0.0.1:2599/grant` with
`{"name": "...", "cash": ..., "dinos": {...}, "squad": [...], "islands": [...], "owned": [...]}`
(see the header of `tools/playtest/server.ts`). It is a local tool only and is never deployed.

## Coordinator notes
- Subagents run in manual worktrees (`git worktree add -b <branch> /home/user/wt-<side> HEAD`), then the
  coordinator merges both into its branch, runs typecheck/test/build, playtests, opens and merges the PR.
- The session's proxy cannot reach onrender.com, so live server health can't be checked from here.
