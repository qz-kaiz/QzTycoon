# P2-1 (client): the money loop you can see and touch

**Branch:** `client/p2-money-loop` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Make the Phase 2 money loop playable and satisfying: break ore rocks with your pickaxe, carry ore to
your forge, watch it smelt into an ingot pile, collect cash, and buy upgrades with the hovering 3D buttons.
The style is chunky, rounded, cute cartoon with warm colours and glowing lava (see
`/mnt/project-files/style-inspiration/` if you can read it; otherwise match the existing island look).

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`. Phase 1 code: `client/src/main.ts`, `world/HoverButton.ts`,
  `world/Interactor.ts`, `ui/InfoCard.ts`, `world/PlotView.ts`, `net/NetClient.ts`, `ui/Hud.tsx`.
  The HoverButton/Interactor/InfoCard system is the buy-button system: reuse it, don't fork it.
- **The shared contract is already written:** `shared/src/economy.ts` (ores and colours, `rockLayout`,
  `PLOT_SLOTS`, `UPGRADES`, `visibleUpgrades`, `buyRefusal`, `formatCash`, `DISCOVER_COUNT`,
  `MINE_RANGE`, `MINE_SWING_MS`, stat helpers), `shared/src/messages.ts` (C2S `MINE`/`DEPOSIT`/
  `COLLECT`/`BUY`, S2C `MINED`/`BOUGHT`/`COLLECTED`, new notice codes) and `shared/src/types.ts` (new
  state fields: player `cash`, `carried`, `mined`; plot `owned`, `vault`, `furnace`; `rocks`). Use these
  exactly; the server is being built at the same time. The server is authoritative: never change cash or
  inventory locally except for purely cosmetic prediction.
- Plot-local → world: plot centre `plotLayout(i)` + local (x, z) rotated by `rotY` (same transform
  PlotView already uses for the plot group; parent things to the plot group where possible).

## What to build
1. **Ore rocks:** chunky low-poly boulders with coloured ore crystals (`ORES[ore].color`) at
   `rockLayout(i)`, collidable (players can't walk through them). Broken rocks shrink away in a puff and
   pop back when `alive` returns. Show cracks or a small hp bar when damaged.
2. **Mining:** left-click a rock (raycast, within `MINE_RANGE`) or hold the mouse to keep swinging; send
   `C2S.MINE` at most once per `MINE_SWING_MS`. Dwarf swing animation (code-driven arm/pickaxe swing is
   fine; add a pickaxe mesh to the dwarf's hand), rock shake + chip particles on `S2C.MINED`, floating
   "+2 Copper" text when ore is gained, a red "Pickaxe too weak" shake on `mine_weak_pickaxe`.
3. **Plot stations** (built on every claimed plot): a cute stone furnace with glowing mouth at
   `PLOT_SLOTS.furnace` and a vault (chest/strongroom) at `PLOT_SLOTS.vault`. Each has its own hovering
   action button using the existing button system: **Deposit** over the furnace (shows backpack
   contents) and **Collect** over the vault (shows vault value). Only the owner sees/uses these.
   Furnace glows brighter while smelting (furnace map non-empty); a visible ingot pile in the vault grows
   with `vault` (log scale, instanced ingots in ore colours).
4. **Upgrade buttons:** for the local player's own plot, one hovering button per entry of
   `visibleUpgrades(owned)` at its slot. Idle: bob, icon + price; glow when affordable, grey + lock when
   not (or "Mine 25 Copper by hand" when `buyRefusal` says `not_discovered`). Hover: swell, info card
   (name, price, effect, description, requirement) and a translucent **ghost preview** of the machine.
   Click/E: send `C2S.BUY`; on `S2C.BOUGHT` squash the button, coins fly from the HUD cash counter to it,
   and the machine builds itself with a block-by-block pop-in. Refusal → shake + price flashes red.
   Other players' plots show their bought machines (no buttons).
5. **Machine models** (code-built, blocky and cute, one small module per machine): conveyor belt
   (animated texture/UV scroll) running from the droppers to the furnace, droppers (a hopper with a little
   piston that thunks), washer (water wheel), auto-collector (little robot arm or bellows), smelter line,
   furnace upgrades (bigger/hotter furnace variants), pickaxe/backpack tool bench (a rack showing the
   current tool). Owned machines persist and render from `owned`.
6. **Ore blocks on conveyors:** purely cosmetic instanced cubes in ore colours spawned at each owned
   dropper at its `dropperRate` and sliding along the belt into the furnace. Cap the instance count.
7. **HUD:** cash counter with ticking animation (`formatCash`), backpack "12 / 20" with per-ore chips,
   discovery progress ("Copper 14/25") for ores not yet discovered, a small arrow at the screen edge
   pointing to the cheapest affordable visible upgrade, toasts for notices (reuse existing notice UI),
   flying coins on `S2C.COLLECTED` (smaller, rarer for auto-collect).
8. **Dev hook:** extend `window.__dwarfland` (dev only) with `cash`, `carried`, `owned`, `rocks` so a
   headless playtest can assert on state.

## Performance
Keep draw calls low: instancing for ore blocks, ingots and rock crystals; share geometries/materials; no
per-frame allocations in hot loops. Target 60 fps with 8 plots fully built.

## Acceptance criteria
- `npm run typecheck` (root), `npm test -w client`, `npm run build` pass.
- Unit tests for any pure helpers you add (e.g. cheapest-affordable pick, ingot pile count from vault).
- With the server from `server/p2-money-loop` (or by reading the contract if it is not ready), the full
  loop works in a browser: mine → deposit → smelt → collect → buy → machine appears → droppers feed the
  furnace.

## How to test
`npm run dev`, open http://localhost:5173, create an account, claim a plot. If the server branch isn't
merged yet, test what you can against the contract and say so in the report.

## Report
Append the standard "Report (client-dev)" section to this file, including "Proposed shared changes".
Commit on your branch with clear messages. Do not push.

## Report (client-dev)
- Done:
  - Ore rocks (`world/RockField.ts`): instanced boulders and crystals in ore colours at `rockLayout`, collidable, damage tint/squash, hp bar, shake and chips on `S2C.MINED`, shrink-away puff on break and pop-back on respawn, red shake on `mine_weak_pickaxe`.
  - Mining: press and hold on a rock (raycast, `MINE_RANGE` checked, `C2S.MINE` at most once per `MINE_SWING_MS`); the press does not start a camera drag. Dwarf holds a tier-matched pickaxe and swings it procedurally. Floating "+2 Copper" text.
  - Plot stations (`world/PlotStations.ts`): furnace (glows brighter while `furnace` is non-empty), vault with an instanced ingot pile (log scale, `ingotPileCount`), Deposit and Collect hover buttons (owner only), upgrade hover buttons from `visibleUpgrades(owned)` with price, lock/"Mine 25 Copper by hand" states, info card, translucent ghost preview on hover, refusal flash/shake, block-by-block build pop-in when `owned` grows, benches for pickaxe/backpack, other players' machines render without buttons.
  - Machine models (one module each in `world/machines/`): furnace tiers 1-4, vault, conveyor with scrolling belt texture, droppers with thunking piston, washer wheel, auto-collector, smelter line, tool benches. Cosmetic instanced ore blocks spawn at each dropper's rate and ride the belt into the furnace (cap 48 per plot).
  - HUD: eased cash counter, backpack "n / cap" with per-ore chips, discovery progress bars, screen-edge arrow to the cheapest affordable upgrade, notice toasts, flying DOM coins on buy (cash counter to button) and on `COLLECTED` (fewer for auto).
  - NetClient reads plots/rocks/own stats from state diffs and forwards `mined/bought/collected`; `deposit/collect/buy/mine` senders. Dev hook `window.__dwarfland` has `cash`, `carried`, `mined`, `owned`, `rocks`.
  - Pure helpers with unit tests in `logic/econ.ts` (23 client tests pass).
- Not done / untested:
  - NOT tested against a live server (none available). Verified only: shared+client typecheck, tests, build, and that the menu page loads and renders without console crash in headless Chrome. Mining, station buttons, buy flow, coins, arrow and conveyor blocks are untested at runtime; expect small visual tuning (button heights, deposit/collect button positions, pile placement, swing angles).
  - Remote players' pickaxes always show tier 1 and their swings are not shown (server sends `MINED` only to the miner). No sound yet.
  - Mining by touch/phone not specifically handled. Root `npm run typecheck` not run (server branch pending).
- How to try it: `npm run dev`, create an account, claim a plot, hold the mouse on a rock within 4 blocks, deposit at the furnace button, collect at the vault button, buy upgrades from the floating coins.
- Proposed shared changes: none required. Optional: broadcast a swing event (rock index + player id) so other players see mining animations; the furnace could expose its smelting progress for a visual fill indicator.
- New dependencies (and why): none.
