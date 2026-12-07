# P3-1 (server): dinos (fossils, revive, bone dust, shop, power, saves v2)

**Branch:** `server/p3-dinos` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Players collect dinosaurs. Breaking ore rocks by hand sometimes digs up fossil pieces; a full set is
revived at the plot's Fossil Lab; duplicates level a dino up; bone dust crafts missing pieces; a daily
dino shop sells 4 named species. Dinos add up to **power**, which boosts income. Everything is saved.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P2-1-server.md` (what Phase 2 built). Design doc:
  "Dwarfland: Dinos, Areas & Mines Plan", section "Dinosaurs as power".
- **Shared contract is written:** `shared/src/dinos.ts` (+ generated `dinoData.ts`): `DINOS`,
  `DINO_BY_ID`, `RARITY_INFO`, `rollFossil(ore, sinceLast, rand)`, `dustForPiece`, `dustPrice`,
  `reviveRefusal`, `craftRefusal`, `dinoLevel`, `dinoPower`, `totalPower`, `powerIncomeMultiplier`,
  `shopDay`, `shopFor`, `shopPrice`, `shopRefusal`, `DINO_SHOP_POS`, `PLOT_ROAM_MAX`. In
  `economy.ts`: `PLOT_SLOTS.fossil_lab`, `ingotValue(ore, owned, incomeMultiplier)`, `SaveDataV2`.
  Messages: C2S `REVIVE`/`CRAFT_PIECE`/`BUY_DINO` (`DinoIdMessage`), S2C `FOSSIL_FOUND`/`DINO_GAINED`,
  new `NoticeCode`s. State: player `dinos`, `fossils`, `boneDust`, `power`, `shopBought`; island
  `shopDay`. Use these exactly; don't re-implement rules.
- Also move `plotLocalToWorld` usage to the shared one if you like: it is NOT in shared yet; keep yours.

## What to build
1. **Schema:** new player fields (`dinos`/`fossils` `MapSchema<number>`, `boneDust` uint32, `power`
   uint32, `shopBought` `ArraySchema<string>`), `IslandState.shopDay` string (set each tick from
   `shopDay(Date.now())`; on day change clear every online player's `shopBought`).
2. **Fossils on mining:** when a rock breaks from a hand swing (existing mineRock path), call
   `rollFossil(ore, runtime.sinceFossil, Math.random)`. On a piece: `fossils[id] += 1`,
   `boneDust += dustForPiece(id)`, reset `sinceFossil`, send `S2C.FOSSIL_FOUND` (firstFind = no pieces
   and no copies before). Otherwise `sinceFossil += 1`. A full backpack does not block fossils.
   If the species is already max level, the piece converts straight to dust (`dustPrice(id)` worth) and
   FOSSIL_FOUND still fires with pieces = 0 (client shows "turned to dust").
3. **REVIVE {id}:** own plot, within `BUTTON_RANGE` of `PLOT_SLOTS.fossil_lab` (world via your
   plotLocalToWorld), `reviveRefusal` → notices (`dino_not_enough_pieces`, `dino_max_level`). Success:
   `fossils[id] -= piecesNeeded(id)` (delete key at 0), `dinos[id] += 1`, recompute `power`, broadcast
   `S2C.DINO_GAINED {how:'revived'}`, system chat line "Kaiz revived a Stegosaurus!" (include "(level 3)"
   when > 1). Rate-limit with the action limiter.
4. **CRAFT_PIECE {id}:** same range/plot rule; `craftRefusal` → notices (`dino_not_found_yet`,
   `dino_max_level`, `dino_too_little_dust`). Success: dust -= price, fossils[id] += 1, send
   FOSSIL_FOUND (dust: negative of price).
5. **BUY_DINO {id}:** within `BUTTON_RANGE` of `DINO_SHOP_POS` (no plot needed); `shopRefusal(id,
   state.shopDay, shopBought, copies, cash)` → notices (`shop_not_in_shop`, `shop_already_bought`,
   `dino_max_level`, `shop_too_poor`). Success: cash -= price, dinos[id] += 1, push to shopBought,
   power, broadcast DINO_GAINED `how:'bought'`, system chat line.
6. **Power income:** smelting uses `ingotValue(ore, owned, powerIncomeMultiplier(owner.power))`. For a
   reserved plot (owner offline) use the power from the last known value (keep it in plot runtime).
7. **Saves v2:** save/load `SaveDataV2`. Loading a v1 save upgrades it (empty dinos/fossils, 0 dust).
   Sanitize: unknown dino ids dropped, copies clamped to [0, DINO_MAX_LEVEL], pieces ≥ 0 integers,
   dust ≥ 0, shopBought only kept if shopDay is today. Recompute power after load.
8. Notice texts for all new codes. Keep existing behaviour and tests green.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass.
- Tests: fossil roll hookup (inject rand: make the room/system take a rand function so tests are
  deterministic), pity counter, first-find flag, max-level-to-dust; revive (range, pieces, level up,
  power recompute, broadcast); craft; shop (day rollover clears shopBought, once per day, cash, range);
  power income multiplier in the tick; v1 → v2 save upgrade and sanitizing; room test: find pieces (with
  injected rand), revive at the lab, leave, rejoin, dino still owned with same power.

## How to test / report
As Phase 2. Append "Report (server-dev)" to this file. Commit often, don't push.

## Report (server-dev)
- Done: all 8 brief items. Schema (player `dinos/fossils/boneDust/power/shopBought`, island `shopDay`); fossil roll on hand-broken rocks via injectable `room.rand` (pity counter in player runtime, first-find flag, max-level pieces become dust with pieces=0); REVIVE / CRAFT_PIECE (own plot + near `fossil_lab`) / BUY_DINO (near `DINO_SHOP_POS`) with notices and system chat; shop day rollover in tick clears every online player's `shopBought`; power income via `PlotRuntime.power` (live owner power, last known/detached power while the plot is held); saves v2 (v1 upgrades, sanitized, shopBought kept only for today, power recomputed on load). Pure rules in `server/src/systems/dinos.ts`. 81 tests pass; typecheck (shared+server) passes; `npm run dev -w server` starts.
- Not done / untested: no Postgres run (saves are a JSON column, no migration needed). Reserved-plot owner whose dinos changed only while offline is n/a. Chat line for a bought dino is "X bought a Y!". Room test for crafting is covered by unit tests only.
- How to try it: `npm test -w server`; set `room.rand = () => 0` in tests for deterministic finds.
- Proposed shared changes: move `plotLocalToWorld` / `slotWorld` / `nearSlot` into shared logic (still in `server/src/systems/stations.ts`); export a `DinoHolder`-style helper for `totalPower` over a Map if wanted.
- New dependencies (and why): none.
- New env vars: none.
