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

## Report (sim)
**Status: done.** `tools/sim/` plays the first week (two 45-minute sessions a day), builds the Grand
Forge, Reforges, plays a second week, and prints the milestone timeline against the targets above
(anything more than a day off is flagged `<<`), what paced the run, a per-day table, the top
purchases and activity counts. `--sweep=<knob>[:v1,v2,...]` reruns it once per value (or per seed);
with `--seeds=5` each row is the median of five seeds.

- Run from the repo root: `npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts` takes about
  2 s; a 4-value sweep with `--seeds=5` about 30 s. The same flags and seed print identical output
  (timings go to stderr). `npx tsc --noEmit -p tools/sim` and `npm run typecheck` pass. Nothing
  outside `tools/sim/` changed except this report.
- Files: `week.ts` (command line, report, sweeps; its header lists every assumption), `sim.ts` (the
  player), `estimate.ts` (income and timing estimates), `combat.ts` (fights), `world.ts` (areas,
  rocks, walking), `knobs.ts` (knobs that patch the in-memory tables), `README.md` (how to run it and
  read the output), `tsconfig.json`.

### What it models
- **Real rules, imported:** every table from `@qztycoon/shared` at run time, and the server's pure
  systems: `tickPlot` once per simulated second while the plot is held (droppers, furnace queue and
  rate, most valuable ore first, auto-collector), `depositOre`, `findFossil` (chance by ore, pity,
  Lucky Pick), `mobFossil`, `reviveDino`, `craftPiece`, `buyDino` (the real daily shop for the week
  starting 2026-12-07), `applyTame`, `offlinePay` (25%, 4 h cap, 1 min minimum) and `planReforge`.
  From shared: `buyRefusal` (discovery, island, prerequisites), `incomeMultiplier`, combat stats,
  wild dino species and stats, and the eruption clock (crater open :17-:20, :37-:40, :57-:00).
- **Copied, with a comment pointing at the source:** the eruption schedule and, when a knob changes
  them, the offline rate and the Embers formula.
- **Approximated:** walking (straight lines with detours around the volcano and through the mines'
  wall gaps, 80% of walking speed, boats instant); mining timing (a swing every 0.42 s, 0.4 s per
  rock, trips of at most 6 minutes); fights (damage-per-second averages against every guard of a
  rock at once); other players (`--others=2`: they share the crater's 10 Magma Core rocks and take a
  standing wild dino after 10 minutes / others on average).

### Main assumptions about the player
- Plays exactly on schedule (16:00 and 19:30, 45 minutes each) with no idle time (`--idle` adds
  some). Counting offline pay, machines earn 2.14 times their per-second rate for each second of
  play.
- Knows the game: goes where it earns most per second (ore through free furnace capacity, monster
  cash, fossils and wild dinos valued as power, ores still to discover), is at the crater when it
  opens, and never starts a fight that would cost over 70% of its health (no knockouts all week).
- Buys the Grand Forge as soon as it can; borders, auto-collector, weapons and the Saddle Workshop
  once they are cheap; everything else by least time to afford plus payback, over plans (an upgrade
  with its missing prerequisites and the furnace upgrades it needs, or a ticket with what it
  unlocks).
- Values a power point by the income bonus it adds plus progress to the next power gate. Revives
  every complete set, crafts the set with the best power per bone dust, buys shop dinos that are
  worth it, tames every wild dino it can safely beat. Squad = the 5 strongest.
- Reforges right after the Grand Forge and buys Ember items in the order Anvil, Bellows, Head Start,
  Memory Stone, Lucky Pick (Anvil first gave the fastest second run). The second run lasts 7 days.

### Results with today's numbers
Seed 1:

| Milestone | When | Play so far | Target | Verdict |
|---|---|---|---|---|
| First dino, first mine trip, first dropper | day 1, first 7 min | 0.1 h | day 1 | on target |
| First Epic dino | day 1 16:37 | 0.6 h | | |
| 1,500 power; Jungle ticket, borders, Saddle Workshop, Enchanter | day 1 19:58-20:00 | 1.3 h | day 2-3 | 1 day early |
| First eruption run | day 2 16:17 | 1.8 h | | |
| First Legendary dino | day 3 16:20 | 3.3 h | day 4-5 | 1 day early |
| 15,000 power, Swamp ticket | day 3 20:11 | 4.4 h | day 4-5 | 1 day early |
| Every ore automated | day 4 16:13 | 4.7 h | day 6-7 | **2 days early** |
| Grand Forge ($10B), first Reforge | day 4 16:20 | 4.8 h | day 6-7 | **2 days early** |
| First Mythic dino (in run 2) | day 7 16:20 | 9.3 h | day 4-5 | **2 days late** |
| Run 2: every ore automated, Grand Forge | day 4 20:08 | 1.1 h after the Reforge | faster | 22% of the first run |

Median of seeds 1-5 (sweep cells are `day.d`: the day, then tenths of that day's play): Jungle ticket
1.7, Swamp ticket 3.7, first Legendary 3.0, first Mythic 7.2, every ore automated 4.0, Grand Forge
4.0 (4.5 h of play), run 2 1.0 h, 40 Embers. Across seeds most milestones move by 0.3 day or less;
the first Legendary (up to 0.7 day) and the first Mythic (up to 1 day) vary most.

By day (seed 1): cash $20M, $3.1B and $7.4B at the end of days 1-3; the plot makes $37K/s after day 1
and $327K/s from day 2; power 2,508, 6,812 and 17,737; Dino-dex 62, 111 and 135 of 264 (199 by day 7).

What paces the run:
1. **Money stops mattering after about an hour.** Base payback (price / ingot value per second) is
   150-667 s for the Volcano droppers and 2,500-2,667 s for every Jungle and Swamp dropper. With the
   Washer, Smelter Line and Enchanter (x9) and the power bonus at its cap (x1.5 from 5,000 power)
   that becomes 11-49 s and about 3 minutes, before offline pay. Cash piles up: the Jungle gate
   opens with $8M in hand (the ticket is 3% of it), the Swamp gate with $7.3B (0.34%), and the Grand
   Forge, 88% of all money spent in the run, is built 6 minutes after its requirements are met.
2. **Power gates pace the islands.** At the Jungle gate power came 37% from wild tames, 34% from the
   dino shop and 29% from fossils; at the Swamp gate 57% fossils, 34% tames, 9% shop. From day 2
   eruption runs dominate: every Magma Core rock gives a piece (85 Legendary : 15 Mythic) and the
   player gets about 10 per eruption with 2 others around. Over both runs fossils give 82% of power.
3. **The Swamp is over in under half an hour of play:** Swamp ticket at 4.4 h, every ore automated
   at 4.7 h, Grand Forge at 4.8 h. The Swamp tools and droppers (about $1.3B together) were
   affordable the moment the player arrived.
4. **The first Mythic only comes in run 2:** Mythic is 15% of Magma Core pieces, spread over 8
   species of 10 pieces each.
5. **Run 2 is very short** (1.1 h of play): 35 Embers give +70% income, plus the Ember Anvil (x1.5)
   and Head Start.
6. Hand mining is under 10% of income once in the Jungle and about 1% in the Swamp; trips are
   mostly worth it for fossils and wild dinos.

### Suggested changes
All sweeps are medians of seeds 1-5, cells `day.d`. Nothing was applied to `shared/`.

**1. Grand Forge $10B → $100B, and `EMBER_SCALE` 10 → 3** (`economy.ts` `grand_forge`, `endgame.ts`
`EMBER_SCALE`). The forge is the week's goal, but today it is affordable before the Swamp opens. The
Ember change keeps the first Reforge near today's 35-40 Embers (36 with all three changes: the Anvil
and Head Start, as today); at scale 10 a $100B Reforge pays 100 Embers (+200% income) and run 2
stays at 1.1 h.

| `--forge` (with `--embers=3`) | Every ore automated | Grand Forge | Play to GF | Run 2 | Embers |
|---|---|---|---|---|---|
| $10B | 4.0 | 4.0 | 4.5 h | 1.3 h | 12 |
| $30B | 4.0 | 4.4 | 5.1 h | 1.5 h | 17 |
| $100B | 4.0 | 5.2 | 6.4 h | 1.5 h | 30 |
| $200B | 4.0 | 6.5 | 8.3 h | 2.1 h | 42 |

At $100B, `--embers` 10 / 5 / 3 gives 100 / 50 / 30 Embers and run 2 in 1.1 / 1.1 / 1.5 h.

**2. Swamp tower floors x30** (Bogsteel Dropper $100M → $3B, Moonstone $250M → $7.5B, Sunstone
$750M → $22.5B). Their payback goes from about 3 minutes to about 90 minutes of plot income, so the
Swamp becomes a stage of its own instead of one shopping trip.

| `--tower.swamp` (with change 1) | Every ore automated | Grand Forge | Play to GF | Run 2 | Embers |
|---|---|---|---|---|---|
| x1 | 4.0 | 5.2 | 6.4 h | 1.5 h | 30 |
| x10 | 4.0 | 5.5 | 6.8 h | 2.0 h | 33 |
| x30 | 5.0 | 6.4 | 8.3 h | 3.0 h | 34 |
| x50 | 6.0 | 7.5 | 9.8 h | 3.5 h | 37 |

**3. Double the Mythic weight in every fossil table** (`FOSSIL_ODDS` `magma_core` mythic 15 → 30 and
`sunstone` 8 → 16; in `MOBS` `amber_golem` and `will_o_wisp` 5 → 10, `mud_titan` 20 → 40). Magma
Core pieces become 26% Mythic instead of 15%.

| `--mythic` (with changes 1-2) | Swamp ticket | First Legendary | First Mythic | Grand Forge |
|---|---|---|---|---|
| x1 | 3.7 | 3.0 | 6.8 (run 2) | 6.4 |
| x1.5 | 3.9 | 3.2 | 5.9 | 6.4 |
| x2 | 3.9 | 3.2 | 5.8 | 6.5 |
| x3 | 4.1 | 3.2 | 4.8 | 6.5 |

The Swamp comes about 0.2 day later, probably because Magma Core then gives fewer Legendary pieces.

**All three together:**

| Median of seeds 1-5 | Jungle | Swamp | Legendary | Mythic | Every ore automated | Grand Forge | Play to GF | Run 2 | Embers |
|---|---|---|---|---|---|---|---|---|---|
| Today | 1.7 | 3.7 | 3.0 | 7.2 | 4.0 | 4.0 | 4.5 h | 1.0 h | 40 |
| Changes 1-3 | 1.7 | 3.9 | 3.2 | 5.8 | 5.0 | 6.5 | 8.3 h | 3.0 h | 36 |
| 1-3 + Jungle gate 2,000 | 2.0 | 4.0 | 3.4 | 5.5 | 5.1 | 6.5 | 8.3 h | 2.9 h | 34 |

With changes 1-3 nothing is more than a day off; the Jungle, the Swamp, the first Legendary and full
automation are each still a day early. Seed 1: Jungle day 1 (1.3 h of play), first Legendary day 3,
Swamp day 3 (4.4 h), every ore automated day 5 16:00, first Mythic day 5 19:40, Grand Forge and
Reforge day 6 19:30 (8.3 h; requirements met at 6.0 h holding $524M, then 135 minutes of saving),
36 Embers (Anvil, Head Start), second Grand Forge day 8 19:30 (3.0 h of play, 36% of the first run).

Optional 4th: Jungle gate 1,500 → 2,000 puts the Jungle on day 2 and the Swamp on day 4 without moving
the Grand Forge (last row). At 3,000 the Jungle is 2.4 but the Grand Forge slips to 7.0.

Other levers tried (median of 5 seeds):
- Tickets don't matter: a Swamp ticket of $25M, $250M or $2.5B gives the same milestones (the player
  holds 30-300 times the ticket price when a gate opens).
- Cutting ingot values moves the end little and slows the start: `--ore` x0.5 / x0.25 gives Grand
  Forge 4.5 / 4.9 and Saddle Workshop 1.9 / 2.3 (today 4.0 and 1.7).
- All prices x3 / x10 gives Grand Forge 4.5 / 7.0, but x10 also delays the first dropper (1.3) and
  the Saddle Workshop (3.6) and pays 114 Embers. Changes 1-2 move the end about as far without
  touching day 1.
- On top of changes 1-3: Magma Core at tier 6 gives Swamp 4.4 and Legendary 4.5 but Mythic 6.9 and
  Grand Forge 7.0; a Swamp gate of 20,000 / 25,000 gives Swamp 4.2 / 4.8 and Grand Forge 6.6 / 7.0.

### Sensitivity
Median of 5 seeds, Grand Forge day / first Mythic day ("-" = not within the two runs):

| | Today: Grand Forge | Today: first Mythic | Changes 1-3: Grand Forge | Changes 1-3: first Mythic |
|---|---|---|---|---|
| `--idle` 0 / 0.15 / 0.3 / 0.45 | 4.0 / 4.4 / 4.8 / 6.4 | 7.2 / 8.7 / 10.2 / - | 6.5 / 6.6 / 7.5 / 8.5 | 5.8 / 6.4 / 7.1 / 11.5 |
| `--others` 0 / 1 / 2 / 4 | 3.7 / 3.6 / 4.0 / 4.7 | 5.6 / 5.8 / 7.2 / 8.4 | 6.0 / 6.0 / 6.5 / 7.0 | 4.2 / 4.4 / 5.8 / 6.8 |
| `--minutes` 20 / 30 / 45 / 60 / 90 | 7.0 / 5.3 / 4.0 / 3.3 / 2.5 | 13.3 / 10.0 / 7.2 / 5.3 / 3.6 | 9.5 / 8.0 / 6.5 / 5.4 / 4.2 | 9.5 / 7.6 / 5.8 / 4.1 / 3.2 |
| `--sessions` 1 / 2 / 3 | 6.6 / 4.0 / 3.0 | 12.1 / 7.2 / 4.8 | 10.8 / 6.5 / 4.6 | 9.4 / 5.8 / 3.4 |

- Across the design's "hour or two a day" (2 x 30 to 2 x 60 minutes), changes 1-3 put the Grand Forge
  on day 8.0 to 5.4 (today 5.3 to 3.3). A player on one 45-minute session a day would need 10.8 days.
- Today the Grand Forge takes 4.0-4.7 h of play whatever the schedule, because power paces the run.
  With changes 1-3 money paces the end again, so offline pay (capped at 4 h per break) matters: from
  5.7 h of play with 2 x 20 minutes to 9.7 h with 2 x 90.
- Idle time and crowded craters hit the first Mythic hardest. A fairer stand-in for a casual player
  may be `--idle=0.3`: Grand Forge 7.5, first Mythic 7.1 with changes 1-3.

### Limits of the model
- Not calibrated against real players. Timing and policy numbers are reasoned guesses, and the player
  is an efficient expert: it knows where the best rocks are, when the crater opens and that stone
  rocks give fossils fastest. Real casual players will be slower, especially early.
- One player in an idealised world: no PvP (vault raids, dino theft, crater fights), no parties or
  lava bombs, no other players on the islands' rocks, no lag, no learning curve. Other players only
  share the crater's rocks and claim wild dinos.
- Fights are damage-per-second averages: no dodging or kiting, and no bad luck either; the player
  never starts a risky fight, so it is never knocked out.
- The buying policy is greedy, one plan ahead. Borders, the auto-collector, weapons and the Saddle
  Workshop are bought by fixed rules rather than valued; Ember items in a fixed order.
- Walking is approximated (straight lines with detours, 80% efficiency) and boats are instant.
- Calendar days hold for one schedule only; see the sensitivity table for others.
- The first Mythic is the noisiest milestone: it depends on luck, how many players share the crater,
  and idle time.
- The dino shop uses the real daily offers for the week starting 2026-12-07; another start date
  changes them a little.
