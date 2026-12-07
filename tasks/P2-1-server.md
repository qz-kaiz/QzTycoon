# P2-1 (server): saves and the money loop

**Branch:** `server/p2-money-loop` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Make the island room run the Phase 2 money loop authoritatively and save every player's progress to the
database, so a player can mine, smelt, collect, buy upgrades, leave, and find everything there the next day.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, and the new design doc summary below. The full plan is the
  "Dwarfland: Dinos, Areas & Mines Plan"; Phase 2 = saves + money loop only (no dinos, combat, islands).
- **The shared contract is already written:** `shared/src/economy.ts` (ores, rocks, upgrades, all rules
  as pure functions: `buyRefusal`, `visibleUpgrades`, `pickaxeDamage`, `pickaxeTier`, `backpackCapacity`,
  `smeltRate`, `ingotValue`, `dropperRates`, `hasAutoCollect`, `isDiscovered`, `SaveDataV1`),
  `shared/src/messages.ts` (C2S `MINE`/`DEPOSIT`/`COLLECT`/`BUY`, S2C `MINED`/`BOUGHT`/`COLLECTED`, new
  `NoticeCode`s), `shared/src/types.ts` (new fields on `PlayerStateShape`, `PlotStateShape`,
  `RockStateShape`, `IslandStateShape.rocks`). Use these exactly. Do not re-implement rules that exist
  there. The client is being built at the same time against the same contract.
- Existing systems to build on: `server/src/rooms/IslandRoom.ts`, `server/src/systems/plots.ts`
  (PlotRegistry, 60 s reservation), `server/src/auth/pgStore.ts` (Postgres via `pg`, schema `dwarfland`,
  RLS on, migration run at init), `server/src/auth/store.ts` (MemoryStore for dev/tests).

## What to build
1. **Schema** (`server/src/schema/IslandState.ts`): add the new fields with exactly the shared names.
   `cash` float64, `carried`/`mined` `MapSchema<number>` keyed by OreId, `PlotState.owned`
   `ArraySchema<string>`, `vault` float64, `furnace` `MapSchema<number>`, `RockState` and
   `IslandState.rocks` (ROCK_COUNT entries, `ore` from `rockLayout(i).ore`, `hp = ORES[ore].rockHp`,
   `alive = true`).
2. **Mining** (`C2S.MINE {rock}`): validate rock index, rock alive, horizontal distance from the player's
   server-side position to `rockLayout(rock)` ≤ `MINE_RANGE` (+0.75 tolerance), at most one swing per
   `MINE_SWING_MS` per player (allow ~50 ms jitter), `pickaxeTier(owned) >= ORES[ore].pickaxeTier` else
   notice `mine_weak_pickaxe`. Damage = `pickaxeDamage(owned)` (owned = the player's plot's `owned`, or
   none without a plot). When hp hits 0: rock `alive=false`, respawn after `ROCK_RESPAWN_MS` with full hp;
   add `ORES[ore].yield` to `carried` capped by `backpackCapacity`; add to `mined[ore]` the ore actually
   gained (count even if the backpack was full? **No:** count only gained ore). Full backpack → notice
   `backpack_full` (rate-limit this notice to once per 3 s). Send `S2C.MINED` to the miner every swing.
3. **Deposit** (`C2S.DEPOSIT`): needs a plot (`need_plot`), within `BUTTON_RANGE` of the furnace slot
   (`PLOT_SLOTS.furnace`, convert plot-local → world with `plotLayout(plot)`: world = plot centre +
   rotate(local, rotY); write one helper `plotLocalToWorld(plot, x, z)` and propose moving it to shared),
   else `station_too_far`. Moves all carried ore into `furnace` up to `FURNACE_QUEUE_MAX` total
   (`furnace_full` if none fits, `nothing_to_deposit` if empty).
4. **Economy tick** (in the simulation interval, use real elapsed time, not tick counts): for each owned
   plot whose owner is online or reserved: droppers add `dropperRates(owned)` ore/s into `furnace`
   (fractional accumulators kept privately, capped by `FURNACE_QUEUE_MAX`); furnace smelts up to
   `smeltRate(owned)` ore/s (highest-value ore first), each adding `ingotValue(ore, owned)` to `vault`; if
   `hasAutoCollect(owned)`, move vault to cash every 1 s and send `S2C.COLLECTED {auto:true}` at most
   every 5 s (summed).
5. **Collect** (`C2S.COLLECT`): own plot, within `BUTTON_RANGE` of `PLOT_SLOTS.vault`, vault > 0 else
   `vault_empty`. vault → cash, send `S2C.COLLECTED`.
6. **Buy** (`C2S.BUY {id}`): own plot (`need_plot`); within `BUTTON_RANGE` of the upgrade's slot
   (`station_too_far`); `buyRefusal(...)` mapped to notices (`buy_locked`, `buy_not_discovered`,
   `buy_too_poor`, `buy_owned`; `unknown` → ignore). On success deduct price, push id to `owned`,
   broadcast `S2C.BOUGHT {plot,id}`. Rate-limit with the existing action limiter.
7. **Saves.** New table `dwarfland.saves (account_id uuid primary key references dwarfland.accounts(id)
   on delete cascade, data jsonb not null, updated_at timestamptz not null default now())`, RLS enabled,
   created in the existing migration path (add numbered migrations under `server/src/db/migrations/` if
   you restructure; keep `CREATE ... IF NOT EXISTS` idempotent). A `SaveStore` interface with
   `load(accountId): Promise<SaveDataV1|null>` and `save(accountId, data)`; Postgres and Memory versions;
   picked the same way as the account store (one `DATABASE_URL`). Validate loaded JSON defensively
   (unknown upgrade ids dropped, negative/NaN numbers → 0, unknown ores dropped).
   - **On join:** load the save. Apply cash, mined, carried. If the save owns anything or had a plot:
     give the player a plot automatically (their reserved plot if any, else the saved `plot` index if
     free, else the first free plot; none free → keep the data and assign on the next free plot claim),
     then restore `owned`, `vault`, `furnace` onto it. Send notice `progress_loaded` when anything was
     restored.
   - **When a player claims a plot by hand** and has pending saved plot data, apply it to that plot.
   - **Save** every `SAVE_INTERVAL_MS` per online player, on leave, and when a reserved plot expires
     (the reservation ending must not lose data: save before clearing the plot). Clear a plot's
     `owned`/`vault`/`furnace` when it is freed. Saves must never block the tick (fire and forget with
     error logging; don't overlap saves for the same account).
   - Load failure (DB down) → let the player in with a fresh state but **never overwrite** their save
     for that session (mark it read-only and log).
8. Notice texts for every new `NoticeCode` (friendly, short).

## Acceptance criteria
- `npm run typecheck` (root) and `npm test -w server` pass; existing tests still pass.
- Vitest covers: mining range/cooldown/tier/backpack cap/respawn; deposit and furnace cap; tick math
  (droppers, smelt order and rate, multipliers, auto-collect) with fake time; buy validation including
  range and each refusal; save round trip (MemoryStore) including restore onto a different plot index,
  bad JSON sanitizing, and save-on-reservation-expiry.
- A room-level test (`@colyseus/testing`) where a player mines 25 stone, deposits, collects, buys
  `conveyor` + `dropper_stone`, leaves, rejoins and gets the same plot contents back.
- No secrets in code. Document nothing new unless you add an env var.

## How to test
`npm run dev -w server`, plus the room tests. Postgres check (optional): if you can run a local
Postgres, run the store against it; otherwise say so in the report.

## Report
Append the standard "Report (server-dev)" section to this file, including "Proposed shared changes"
(e.g. `plotLocalToWorld`). Commit on your branch with clear messages. Do not push.

## Report (server-dev)
- Done: schema fields; mining (range, cooldown, tier, backpack cap, respawn, `MINED`, rate-limited `backpack_full`); deposit; time-based production tick (droppers, smelt order/rate, multipliers, auto-collect); collect; buy with refusal-to-notice mapping; `SaveStore` (Memory + Postgres, `dwarfland.saves`, RLS), defensive sanitizing, per-account non-overlapping `SaveQueue`; load on join with plot restore (reserved, saved index, first free, or pending), periodic/leave/reservation-expiry saves, read-only mode after load failure. Tests: 63 passing, including a room-level loop test (mine 26 stone, deposit, collect, buy conveyor + dropper_stone, leave, rejoin, same contents) and a save-on-reservation-expiry test. `npm run typecheck -w shared -w server` clean; dev server starts.
- Not done / untested: Postgres saves store not run against a real Postgres (none available). The room test tops up cash directly because 26 stone cannot pay 250 for the machines. Fixed a float-flooring bug in `tickPlot` (epsilon in floor).
- How to try it: `npm test -w server`; `npm run dev -w server`.
- Proposed shared changes: move `plotLocalToWorld(plot, x, z)` (server/src/systems/stations.ts) into shared/logic.ts; consider the `slotWorld`/`nearSlot` helpers too.
- New dependencies (and why): none.
- New env vars: none.
