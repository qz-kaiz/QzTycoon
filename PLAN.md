# FORGEFALL — Volcano Forge Tycoon
*Working title. A blocky, cartoon, multiplayer 3D tycoon game that runs in the browser.*

---

## 1. The pitch

Up to 8 players share a volcanic island. Each player claims a **forge plot** on the slopes around a central volcano and grows it from a single pickaxe into a roaring, lava-powered factory. Ore falls from mine shafts, rides conveyors into smelters, and becomes ingots that sell for cash. Cash buys more machines, walls, turrets, and tools.

Other players can **raid** your forge to steal from your vault, and every few minutes the volcano **erupts**: rare ore rains onto the crater, and whoever fights their way in gets it. To compete outside the server, players queue for **The Caldera**, a ranked arena that feeds the global leaderboards.

**Pillars**
1. **Number goes up.** Every 30 seconds you can afford something new.
2. **Your base is yours.** You can see your forge grow, and other players can see it too.
3. **Risk keeps it exciting.** What you've earned can be stolen, and you can steal back.
4. **Short sessions.** One eruption cycle (about 10 min) is a full loop. One arena match takes 3 minutes.

---

## 2. Core game design

### 2.1 The tycoon loop
```
 Mine shafts (droppers) ──▶ ore blocks ──▶ conveyors ──▶ Smelter ──▶ ingots ──▶ Vault
                                                              │                    │
                                                    upgrades ×value          [Collect] ──▶ Cash
                                                                                   │
               Hovering buy buttons (look, read, click to buy) ◀───────────────────┘
```
- **Hovering buy buttons.** Upgrades are bought with big chunky 3D buttons that float and bob above the spot where the machine will go. You buy on purpose; walking over something never spends money.
  - **Idle:** the button floats gently, showing the machine's icon and price. It glows when you can afford it and is greyed out with a lock when you can't.
  - **Hover:** point the mouse at it from within ~12 blocks, or on mobile get near it so it auto-targets. It swells, lifts higher, and opens a floating info card with the name, price, output ("+$40/s"), a short description, and a see-through **ghost preview** of the machine where it will stand.
  - **Click** (or press **E**, or tap): the button squashes down, coins fly out of your cash counter into it, and the machine builds itself with a block-by-block "pop-in" animation. Clicking when you can't afford it makes the button shake and the price flash red.
  - **What comes next:** the next 2–3 buttons in the unlock order appear as you progress, so there is always something to aim for, and a small arrow on the HUD points to the cheapest affordable one.
  - Defenses (walls, turrets, traps) and Reforge use the same button style, so there's only one interaction to learn.
- **Ore tiers:** Stone → Copper → Iron → Gold → Obsidian → Mythril → Magma Core. Each tier unlocks a new shaft line and a new color on the conveyors.
- **Machines:** Shafts, Conveyors, Washers (×1.5), Smelters (×2), Enchanters (×3), Auto-Collector, and the Grand Forge (the final showpiece).
- **Vault.** Ingots pile up visibly in your vault, and you walk to it to collect. The cash isn't safe until you collect it, and that is what makes raids matter.
- **Reforge (rebirth).** Reset your plot for **Embers**, a permanent multiplier and premium currency used for cosmetics and Embers-only machines. This is the long-term hook.
- **Offline earnings:** a capped amount (2h at 25%) waiting when you log back in.

All prices, rates and unlock orders live in **one data file** (`shared/src/economy.ts`), so tuning balance never means editing code.

### 2.2 PvP: raids
- Each plot has a **gate** and buyable **walls**, **lava turrets**, and **trap tiles**.
- **Raid window.** When a plot's shield is down, other players can break the gate (it has HP) and enter. Reaching the vault steals **up to 20%** of the uncollected ingots.
- **Fair-play rules.** Shields protect against griefing:
  - New players are shielded until their first Reforge or 30 minutes of play.
  - A plot that was just raided gets a 10-minute shield.
  - Players can only raid within ±2 levels (net-worth bracket).
  - The owner gets an alert ("⚠ Raid at your gate!") and a speed buff while defending.
- **Revenge.** You get a one-click marker on whoever raided you last.

### 2.3 PvP: eruptions (in-world events)
- Every ~10 minutes there's a 30-second rumble warning, then an eruption. Lava bombs land on the slopes and **meteor ore** crashes into the crater.
- The crater is a free-PvP zone. Meteor ore is worth a lot, and you must carry it home (you move slower while carrying it). If you get knocked out, you drop it.
- This is where players meet and fight without anyone losing their base.

### 2.4 PvP: The Caldera (ranked arena)
- A separate Colyseus room type. Modes: **Free-for-all (6)** and **2v2**, with 3-minute rounds.
- Everyone gets the same loadout, so arena results are pure skill and don't depend on tycoon progress.
- **Elo-style rating** with ranks: Cinder → Ember → Flame → Inferno → Magma Lord.
- Weekly seasons with a cosmetic reward per rank.

### 2.5 Combat
- Melee: **pickaxe** (fast) and **war hammer** (slow, knockback). Ranged: **crossbow** and thrown **lava bombs** (splash).
- Knock-out instead of death: you fall into a cartoon "poof", then respawn at your plot after 3 seconds.
- The server checks every hit (range, cooldown, line of sight). The client shows hits instantly and corrects itself if the server disagrees.

### 2.6 Retention & competition
- **Leaderboards** (global and per-server): Net Worth, Raid Loot (weekly), Arena Rating, Eruption Haul (weekly), Fastest Reforge.
- **Daily quests** (3 per day, rerollable) and **achievements** with badges shown on nameplates.
- **Cosmetics:** hats, beards, pickaxe skins, forge color themes, and conveyor trails. They are earned only, with no real money involved.
- **Login streak** with escalating Ember rewards.

### 2.7 Accounts
Creating an account takes about 10 seconds: **a name and a password, nothing else**. There's no email and no verification step.

- **First visit:** the main menu shows one panel with two tabs, **Create account** and **Log in**. Create needs a name, a password, and the password again; the game checks right away whether the name is free, as you type.
- **Name rules:** 3–16 characters, letters, numbers and underscores, unique regardless of upper/lower case, and run through the same filter as chat. The name you sign up with is the one shown on your nameplate and the leaderboards.
- **Password rules:** at least 8 characters, with a strength bar. That's the only requirement, so it stays easy.
- **Stay signed in:** after creating an account or logging in, the browser keeps a session token. Every later visit goes straight to the Play button with "Welcome back, *name*". The session lasts 90 days and renews each time you play, so a regular player never sees the login screen again.
- **Other devices:** log in with name and password on a phone or another computer. Each device gets its own session.
- **Settings → Account:** change password, log out, and "log out everywhere".
- **Trade-off:** with no email, a forgotten password can't be reset by email. Staying signed in makes this rare, and the account screen will remind players to remember their password.

**Security (server side):**
- Passwords are stored only as **Argon2id hashes**, never in plain text or logs.
- Session tokens are 256-bit random strings. Only their hash is stored in the database, so a database leak doesn't hand out logins.
- The game and the server live on different domains (github.io and onrender.com), so the token is kept in the browser's local storage and sent with each request. Browsers block cookies between those domains.
- Login and sign-up are rate-limited per IP and per name (for example, 5 failed tries means a 1-minute wait) to stop password guessing.
- HTTPS everywhere, and the game connection only opens with a valid session.

> Design guardrail: it should be compelling, not predatory. No real-money purchases, no loot boxes, and every reward is earned through play.

---

## 3. Technical architecture

### 3.1 Hosting (the GitHub link question)
GitHub Pages serves **static files only**. The game ships as two deployable pieces:

| Piece | Where | Cost |
|---|---|---|
| Game client (HTML/JS/models) | **GitHub Pages**, e.g. `https://<you>.github.io/forgefall` | Free |
| Game server (Colyseus, Node) | **Render** web service (free tier to start) | Free; ~$7/mo to stay awake |
| Database (accounts, saves, leaderboards) | **Supabase Postgres** (free tier), used only by the server | Free |

The free Render tier sleeps after 15 minutes idle, so the first visitor waits ~30–60 seconds. The loading screen will handle this ("Waking the volcano…"). Upgrade to the paid tier at launch.

### 3.2 Stack
- **Language:** TypeScript everywhere, in an npm-workspaces monorepo.
- **Client:** Vite + **Three.js** (rendering), **Preact** + CSS modules (UI and HUD), **Howler.js** (audio), `@colyseus/sdk` (networking).
- **Server:** **Colyseus 0.18** on Node 20, `@colyseus/schema` for state sync, `pg` for Postgres, `@node-rs/argon2` for password hashing.
- **Shared:** types, message definitions, economy tables, and pure game logic (damage math, prices) used by both sides.
- **Tests:** Vitest (unit), Playwright (end-to-end smoke test with two browsers).
- **CI/CD:** GitHub Actions. Lint, typecheck, and test on every PR. On merge to `main`, the client deploys to Pages and Render auto-deploys the server.

### 3.3 Repo layout
```
forgefall/
├─ client/                 # Sonnet A owns this
│  ├─ src/engine/          # renderer, scene, camera, input, asset loader
│  ├─ src/world/           # island, plots, machines, volcano, effects
│  ├─ src/entities/        # player avatar, other players, projectiles
│  ├─ src/net/             # Colyseus client, interpolation, prediction
│  ├─ src/ui/              # Preact HUD, menus, shop, leaderboards
│  └─ src/audio/
├─ server/                 # Sonnet B owns this
│  ├─ src/rooms/           # IslandRoom, CalderaRoom, LobbyRoom
│  ├─ src/systems/         # economy tick, combat, raids, eruptions
│  ├─ src/schema/          # @colyseus/schema state classes
│  ├─ src/db/              # Postgres access, migrations
│  └─ src/api/             # HTTP: leaderboards, profile
├─ shared/                 # Coordinator (Opus) owns this: the contract between client and server
│  └─ src/{messages,economy,constants,types,logic}.ts
├─ tasks/                  # Task briefs and reports, one file per task
├─ docs/                   # Design notes, art style guide
└─ .github/workflows/
```

### 3.4 Networking model
- **Server-authoritative** for everything valuable: money, purchases, hits, raids, ore pickup, leaderboard scores.
- **Movement:** the client simulates its own movement and sends inputs at 20 Hz. The server checks speed and position against limits and snaps back cheaters. Other players are interpolated about 100 ms behind.
- **Patch rate:** 20 Hz state patches. Machine output is computed by the server per tick, and clients animate the ore cosmetically. The server doesn't sync every ore block, only totals and events.
- **Rooms:** `IslandRoom` (8 players, auto-matched), `CalderaRoom` (arena), and an HTTP API for leaderboards and profiles.

### 3.5 Art direction
- **Everything is built from code-made blocks** using Three.js boxes with bevels and flat shading, plus a handful of hand-built low-poly GLB models where needed. That means no asset licensing and very small downloads.
- Palette: basalt greys, glowing orange/red lava, a teal sky, and bright ore colors.
- Toon lighting: one warm sun, a hemisphere fill, soft shadows, light bloom on the lava, and a cartoon outline pass.
- Target **60 fps on a mid-range laptop** and 30+ on phones. Use instancing for conveyors and ore, and reduce detail at distance.

### 3.6 UI direction
- Chunky rounded panels, a big bouncy cash counter, and toast notifications. Buttons squash and stretch when you press them.
- Screens: Loading, Main menu (Play, Caldera, Leaderboards, Locker, Settings), in-game HUD, Shop/Upgrades, Quests, Leaderboards, Profile/Locker, Settings (graphics quality, audio, keybinds), and Reforge confirmation.
- Desktop (WASD + mouse) and **mobile** (virtual joystick + buttons) from Phase 8.

---

## 4. Team & workflow

### 4.1 Roles
| Agent | Model | Owns | Never touches |
|---|---|---|---|
| **Coordinator** (me) | Opus | `shared/`, `PLAN.md`, task briefs, reviews, merges, integration, playtesting, balance | — |
| **Client Dev** | Sonnet | `client/` | `server/`, `shared/` (proposes changes instead) |
| **Server Dev** | Sonnet | `server/` | `client/`, `shared/` (proposes changes instead) |

### 4.2 The loop for each phase
1. **Contract first.** I write or extend `shared/` (message types, schema field names, economy data) so both devs build against the same interface.
2. **Briefs.** I write `tasks/P<phase>-<n>-client.md` and `...-server.md` with goal, files, acceptance criteria, and test steps.
3. **Parallel build.** Both Sonnets run at the same time, each in its own git worktree and branch (`client/p2-tycoon`, `server/p2-tycoon`).
4. **Reports.** Each dev appends a report to its brief: what was done, what's untested, and any proposed changes to `shared/`.
5. **Review and merge.** I review both diffs, apply any approved contract changes, merge to `main`, and run the full game.
6. **Playtest gate.** I launch the server and two browser clients, play through the phase's acceptance checklist, and record bugs as the next tasks.
7. **You check in.** At the end of each phase I send you a short summary, the live link, and what to try.

### 4.3 Rules that keep two agents from colliding
- One owner per folder; `shared/` changes only go through me.
- No new dependency without a line in the report explaining why.
- Every task ends with `npm run typecheck && npm test` passing.
- Small tasks (half a day of agent work at most). When a task turns out big, split it rather than stretching it.

---

## 5. Roadmap

Each phase ends with a playable build on the live link.

### Phase 0 — Foundations
- **Me:** monorepo, TypeScript config, ESLint/Prettier, `shared/` skeleton, CI workflow, GitHub Pages deploy action, Render blueprint (`render.yaml`).
- **Client:** Vite + Three.js scene; colored cube for each connected player; WASD movement.
- **Server:** Colyseus `IslandRoom` that syncs player positions; health-check endpoint.
- ✅ **Gate:** two browsers on the deployed GitHub link see each other's cubes move.

### Phase 1 — Accounts, world & character
- **Me:** auth message and endpoint contract in `shared/` (name and password rules, error codes).
- **Client:** Create account / Log in panel with a live "name available" check and a password strength bar; token saved in local storage with automatic sign-in on later visits; log out. Blocky dwarf avatar (head, beard, body, limbs) with walk, jump and idle animations; third-person orbit camera with collision; volcano island terrain with 8 plots; sky, fog, and lava glow; nameplates showing the account name.
- **Server:** Supabase `accounts` and `sessions` tables; `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, and `GET /auth/name-available`; Argon2id hashing; 90-day sliding sessions; login rate limits; the game room only accepts a valid session. Player join/leave, spawn points, plot claiming, jump/gravity validation, chat (with filtering and rate limits).
- ✅ **Gate:** create an account in under 15 seconds, close the browser, reopen it, and land straight on "Welcome back". Walk around the island with friends, claim plots, chat.

### Phase 2 — The tycoon loop
- **Me:** `economy.ts` v1 (all ore tiers, machine prices, unlock order, and where each button floats on the plot).
- **Client:** **hovering buy buttons**: bobbing idle, affordable glow vs locked grey, mouse-hover raycast within range, swell and info card, ghost preview of the machine, click/E/tap to buy, squash and flying-coins effect, shake when you can't afford it, and the HUD arrow to the cheapest affordable button. Machine build animation; instanced ore blocks on conveyors; vault ingot pile; cash counter.
- **Server:** economy tick; `buy` message validation (owns the plot, in range, item is unlocked, enough cash, not already owned, rate limit); unlock sequence that reveals the next 2–3 buttons; vault and collect; plot state in the schema.
- ✅ **Gate:** start at $0 and reach the Gold tier in ~20 minutes of play, without it feeling slow.

### Phase 3 — UI & feel pass
- **Client:** main menu, loading screen with server wake-up handling, full HUD, upgrade shop panel, toasts, settings (graphics, audio), first sound effects and music.
- **Server:** settings persisted per player (stub until Phase 4), serve the economy data version.
- ✅ **Gate:** someone new can play without any explanation from us.

### Phase 4 — Saves & Reforge
- **Server:** Supabase schema for plots and stats, linked to accounts; save on an interval and on leave; offline earnings; Reforge; change password and "log out everywhere".
- **Client:** "Welcome back" offline earnings popup, Reforge screen with Embers preview, Settings → Account (change password, log out, log out everywhere).
- ✅ **Gate:** close the tab, come back tomorrow, and your forge is still there.

### Phase 5 — Raids
- **Server:** gate HP, walls, turrets, traps, shield rules, raid brackets, steal logic, raid log, combat system v1 (melee, knockout, respawn).
- **Client:** tool switching, swing and hit effects, knockout poof, raid alerts, shield bubble visual, revenge marker, defense buy buttons (same hovering style).
- ✅ **Gate:** a 2-player raid test feels fair from both sides.

### Phase 6 — The Caldera arena
- **Server:** `CalderaRoom`, matchmaking queue, round flow, fixed loadouts, crossbow and lava bomb projectiles, rating updates.
- **Client:** arena map, queue UI, match HUD (timer, kill feed, scoreboard), end-of-match results screen with rating change.
- ✅ **Gate:** a full FFA and a 2v2 match with ratings saved.

### Phase 7 — Competition & retention
- **Server:** leaderboard queries and caching, weekly season reset job, daily quests, achievements, login streak, cosmetics inventory.
- **Client:** leaderboards screen (tabs and your own rank), quest panel, achievement toasts, Locker (cosmetics preview on a rotating avatar), badges on nameplates.
- ✅ **Gate:** every leaderboard fills from real play, and quests reset at midnight UTC.

### Phase 8 — Eruptions, juice & mobile
- **Server:** eruption scheduler, meteor ore spawns, carrying and dropping, crater PvP zone.
- **Client:** eruption cinematics (camera shake, lava bombs, ash particles), meteor trails, sound design pass, mobile touch controls, graphics quality presets, performance profiling.
- ✅ **Gate:** steady 60 fps on desktop and playable on a phone.

### Phase 9 — Launch hardening
- **Server:** rate limits on every message, anti-cheat checks (speed, teleport, hit range, purchase replay), load test with 50 bot clients, error logging, backups.
- **Client:** error boundary and reconnect flow, tutorial hints, credits, a final balance pass with me.
- **Me:** balance spreadsheet review, a full playtest checklist, README with play link, upgrade Render to always-on.
- ✅ **Gate:** **public launch.** Share the link.

### After launch (ideas backlog)
Guilds and co-op forges, new islands (ice biome), trading post, limited-time events, spectator mode for top arena matches, a custom-map editor.

---

## 6. What I need from you along the way
- **Now:** a GitHub account and an empty repo named `forgefall` (or another name you choose). I can create it with `gh` once you're logged in.
- **Phase 0:** a free Render account and a free Supabase account. You sign up and paste the keys into their dashboards; I'll never ask you to give me passwords.
- **End of each phase:** about 10 minutes to play the build and tell me what feels off.

## 7. Risks
| Risk | Plan |
|---|---|
| Free server sleeps or runs out of memory | Wake-up screen now; ~$7/mo paid tier at launch |
| The game gets too big to stay fast | Performance budget per phase, instancing, quality presets |
| Cheating | Server authority from day one and rate limits; Phase 9 hardening |
| Players forget passwords (no email to reset) | 90-day auto sign-in, reminder on the account screen; email recovery could be added later as an option |
| Password guessing or a database leak | Argon2id hashes, hashed session tokens, login rate limits |
| Toxic names or chat | Name and chat filter, mute button, chat rate limit |
| Two agents breaking each other's work | Strict folder ownership, `shared/` contract through me, separate worktrees |
| Balance feels grindy or too fast | All numbers in one data file; I check pacing at every gate |
