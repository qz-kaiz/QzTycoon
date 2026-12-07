# P7-1 (sim): simulated week of play for the balance pass

**Branch:** `tools/p7-sim` · **Owner:** sim agent · **Folder:** `tools/sim/` only

## Goal
The plan's Phase 7 balance pass "uses a small simulation script that plays a virtual week, so
pacing problems show up before you feel them". Build that script. It plays a casual player's first
week (and a second run after a Reforge) using the game's real numbers and rules, and reports when
each milestone is reached, so the coordinator can tune `shared/src/economy.ts` and friends.

## Target pacing (from the design doc)
A casual player plays an hour or two a day and reaches the Grand Forge in about a week:
- Day 1: Volcano Island. Claim a plot, mine Stone to Gold by hand, smelt and sell, buy the first
  droppers. First fossils and first Common and Uncommon dinos. First trips into the Volcano Mine.
- Day 2-3: Jungle. Reach 1,500 power and buy the boat ticket ($250K). Emerald and Silver ore,
  Epic wild dinos to beat, the Amber Mine. Buy borders and the Saddle Workshop.
- Day 4-5: Swamp. Reach 15,000 power ($25M ticket). Sunstone ore, Legendary wild dinos, the
  hardest monsters. Eruption runs for Mythic pieces start paying off.
- Day 6-7: Grand Forge. Automate every ore type back home, build the Grand Forge, chase Mythics and
  fill the Dino-dex. Then Reforge: each run should be faster than the last.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` (all phase sections), then the rules you are modelling:
  `shared/src/economy.ts` (ores, rocks, mining, upgrades, droppers, furnace, value multipliers),
  `shared/src/dinos.ts` (species, power, levels, fossils and chances, shop, bone dust),
  `shared/src/combat.ts` (strength from squad power, mobs, loot, wild dinos), `shared/src/world.ts`
  (islands, gates, tickets), `shared/src/eruption.ts`, `shared/src/endgame.ts` (income multipliers,
  offline earnings, Grand Forge requirements, Reforge, Embers, Ember shop), and how the server
  applies them: `server/src/systems/economy.ts` (plot production tick), `dinos.ts`, `mobs.ts`,
  `wild.ts`, `endgame.ts`, `server/src/rooms/IslandRoom.ts` (mining, deposit, collect, buy, taming,
  mob loot, fossils). Import from `shared/src/index.ts` wherever you can so the sim follows the real
  numbers automatically. You may import pure server functions too if they don't need a room.
- You must not edit `shared/`, `server/` or `client/`. If the sim needs something they don't
  export, copy the formula into the sim with a comment pointing at the source.

## What to build
1. `tools/sim/week.ts` (run: `npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts`), plus
   whatever modules you want under `tools/sim/`. Deterministic with a seed (`--seed=1`).
2. **Player model** (document every assumption at the top of the file):
   - Schedule: two 45-minute sessions a day (default; `--minutes=45 --sessions=2`), offline
     between them (offline earnings per the real rules: rate, cap, minimum).
   - Online, in time steps of about 1 s: mine by hand (rock HP, pickaxe damage and tier, swing
     time, walking/respawn overhead, backpack size), deposit, smelt (furnace rate and queue),
     collect the vault (or auto-collect once bought). Production from machines runs all the time.
   - Spending: a greedy policy that buys whatever pays back fastest (price / extra income per
     second), including tools that unlock better ores, the washer/smelter/enchanter multipliers,
     droppers (respecting discovery and island requirements), and saves up for island tickets when
     the power gate is met and nothing pays back faster than the next island would.
   - Dinos: fossils from mining at the real chances (by ore and island), sets revived when complete,
     bone dust for missing pieces as the game allows, dino shop purchases when cheap relative to
     income, taming wild dinos it can beat (by squad strength vs the wild dino), duplicates level
     up. Track power and squad power; the power income bonus applies.
   - Mines: once strong enough for a layer, part of each session is spent in the island's mine
     (better ore by hand, mob loot cash, fossils), with a simple risk model (if weaker than the
     monsters, it doesn't go).
   - Eruptions: every 20 min the crater opens for 3 min; if online and the pickaxe can mine Magma
     Core, it joins and mines what a player realistically gets in 3 minutes (shared rocks: assume
     2 other players).
   - Grand Forge as soon as affordable and its requirements are met; then Reforge, buy Ember items
     greedily, and run a second week to show the speed-up.
3. **Output:** a milestone timeline (day and hour of play for: first dropper, first dino, first
   mine trip, 1,500 power, Jungle ticket, borders, Saddle Workshop, 15,000 power, Swamp ticket,
   first Legendary, first Mythic, every ore automated, Grand Forge, first Reforge, second-run Grand
   Forge), plus a per-day table (cash, income per second, net worth, power, dinos owned, species
   found) and the top purchases by money spent. Compare each milestone to the target pacing above
   and flag anything more than a day early or late.
4. **Tuning knobs without editing shared:** command-line overrides that scale groups of numbers in
   the sim's own copy, e.g. `--ore=1.2` (ingot values), `--prices=0.8` (upgrade prices),
   `--fossil=1.5` (fossil chances), `--gate.jungle=1500`, `--gate.swamp=15000`,
   `--ticket.jungle=250000`, `--ticket.swamp=25000000`, `--forge=1e10`, `--minutes`, `--sessions`.
   A `--sweep` mode that tries a few values for one knob and prints the resulting milestone days.
5. `tools/sim/README.md`: how to run it, the assumptions, and how to read the output.

## Acceptance criteria
- The script runs in under a minute and prints the timeline and tables. Same seed, same output.
- `npm run typecheck` from the root still passes (keep the sim out of the workspaces' tsconfig
  includes, or make sure it typechecks cleanly with `npx tsc --noEmit -p tools/sim` using a small
  `tools/sim/tsconfig.json` that extends `tsconfig.base.json`).
- Report the results with today's numbers, and your top 3 suggested changes (which numbers, how
  much, and what the sim says they do to the milestone days). Don't apply them to `shared/`.

## Report
Append "Report (sim)" to this file: what you modelled, the main assumptions, results with current
numbers, the suggested changes with their sweep results, and the limits of the model. Commit often in
your worktree, don't push.
