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
