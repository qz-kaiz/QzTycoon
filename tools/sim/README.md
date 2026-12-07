# Week simulation (P7-1)

A script that plays a virtual player's first week of Dwarfland with the game's real numbers and
rules, Reforges at the Grand Forge, plays a second run, and prints when each milestone is reached
next to the design doc's target pacing. It is for the Phase 7 balance pass: change a number with a
knob, run it again, and see what moves.

It reads the live tables from `shared/` (ores, rocks, upgrades, islands, monsters, dinos, fossil
odds, eruptions, endgame) and calls the server's pure systems where they need no room, so it
follows whatever `shared/` says today. It never edits `shared/`, `server/` or `client/`; knobs only
patch the in-memory copy of the tables.

## Run it

From the repo root (needs `npm install`):

```sh
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts                 # today's numbers, seed 1
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts --seed=2        # another seed
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts --forge=1e11 --embers=3 --tower.swamp=30 --mythic=2   # P7-1 report's suggestions
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts --sweep=gate.jungle:1500,2000,3000
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts --sweep=forge --seeds=5   # median of 5 seeds per row
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts --sweep=seed:1,2,3,4,5    # how much luck matters
npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts --trace | less            # every decision
npx tsc --noEmit -p tools/sim                                                       # typecheck the sim
```

One run takes about 1-2 s; a five-value sweep about 10 s (times five with `--seeds=5`). The same
flags and seed always print the same output (timings go to stderr).

### Flags

| Flag | Default | Meaning |
|---|---|---|
| `--seed=N` | 1 | Random seed: fossil rolls, monster loot, wild dino species, other players' timing. |
| `--minutes=M` `--sessions=S` | 45, 2 | Schedule: S sessions of M minutes a day. |
| `--starts=h1,h2` | 16,19.5 | Session start times (hours after midnight). Default: 3.5 h apart, the last at 19:30. |
| `--days=N` | 14 | Stop the first run after N days if it never reaches the Grand Forge. |
| `--days2=N` | 7 | How long the second run (after the Reforge) is played. |
| `--plot=P` | 0 | Which plot (0-7) the player claims; changes walking distances a little. |
| `--ember-order=a,b` | `ember_anvil,ember_bellows,head_start,memory_stone,lucky_pick` | Ember shop buying order. |
| `--trace` | off | Log purchases, trips, tames, revives, eruption runs. |
| `--sweep=knob[:v1,v2,...]` | | One run per value of one knob (or `seed`); prints the milestone days. Without values it tries a default set. |
| `--seeds=N` | 1 | With `--sweep`: each row is the median of N seeds starting at `--seed`. |

### Knobs

Scale knobs multiply a group of numbers (1 = today); the others are absolute values.

| Knob | Default | What it changes |
|---|---|---|
| `--ore` | 1 | x every ingot value. |
| `--ore.volcano` `--ore.jungle` `--ore.swamp` `--ore.magma` | 1 | x ingot values of one island's ores (Magma Core on its own). |
| `--prices` | 1 | x every upgrade price (the Grand Forge too unless `--forge` is set). |
| `--prices.volcano` `--prices.jungle` `--prices.swamp` | 1 | x prices of one island's upgrades: those that need that island, and its droppers (not the Grand Forge). |
| `--tower.jungle` `--tower.swamp` | 1 | x prices of that island's dropper tower floors only. |
| `--drop` | 1 | x every dropper's ore per second. |
| `--fossil` | 1 | x fossil chance from rocks (like Lucky Pick) and from monsters. |
| `--mythic` | 1 | x the weight of Mythic in every fossil odds table (rocks and monsters). |
| `--dust` | 1 | x bone dust it costs to craft a piece. |
| `--shop` | 1 | x dino shop prices. |
| `--wild` | 1 | x wild dino respawn times. |
| `--power` | 1 | x every species' base power. |
| `--magma.tier` | 5 | Pickaxe tier Magma Core needs (6 = Moonstone Pickaxe). |
| `--gate.jungle` `--gate.swamp` | 1500, 15000 | Island power gates. |
| `--ticket.jungle` `--ticket.swamp` | 250000, 25000000 | Boat ticket prices. |
| `--forge` | 0 (= the game's price x `--prices`) | Grand Forge price. |
| `--offline` | 0.25 | Offline earnings rate. |
| `--embers` | game | `EMBER_SCALE`: Embers per Reforge = embers x sqrt(net worth in billions). |
| `--others` | 2 | Other players around: they share the crater's rocks and tame wild dinos too. |
| `--idle` | 0 | Share of each session spent on other things (chat, looking around, menus). |

## How to read the output

**Header**: knobs in use, the schedule, and how much a second of machine income is worth per
second of play once offline pay is counted (2.14x for two 45-minute sessions).

**MILESTONES**: for each milestone, the calendar day and clock time it happened, how far into that
day's play it was ("into day"), the total play time so far, the target from the design doc and a
verdict. "1 day early/late" is noted; more than a day off is flagged with `<<`. Targets: day 1 for
the first dropper, dino and mine trip; days 2-3 for the Jungle gate, ticket, borders and Saddle
Workshop; days 4-5 for the Swamp gate and ticket and the first Legendary and Mythic; days 6-7 for
every ore automated, the Grand Forge and the first Reforge. The run-2 rows show the time since the
Reforge; the second Grand Forge should take less play than the first.

**WHAT PACES THE RUN**: the cash in hand when each island's power gate opened (and the ticket as a
share of it), and how long the Grand Forge took once its requirements were met. If the tickets are
a tiny share and the forge follows within minutes, money is not what paces the game; power is.

**PER DAY**: end-of-day cash, machine income per second (all multipliers, full speed), cash earned
per second of play that day (hand mining, machines, monster cash), offline pay collected that day,
net worth (cash + vault + upgrades, as the game counts it), total power, dino copies (levels),
species owned, Dino-dex (species ever found), Embers earned, and play time so far.

**TOP PURCHASES**: money spent per item, per run (dino shop purchases grouped by rarity).

**ACTIVITY**: trips, rocks broken, monsters killed, knockouts, tames, eruption runs and Magma Core
mined, fossil pieces, crafted pieces, revives, shop dinos; where the power came from (fossils
including bone-dust crafting, wild tames, the shop), also at each island gate; the Reforge's net
worth, Embers and Ember items.

**Sweeps** print one row per value: each milestone as `day.d` (calendar day, then tenths of that
day's play already played: `3.4` = day 3, 40% into its play), hours of play to the Grand Forge,
days and hours of play from the Reforge to the second Grand Forge, and the Reforge's Embers.

## The model

### What is real

- **Numbers**: everything comes from `@qztycoon/shared` at run time (`ORES`, `rockLayout`,
  `UPGRADES`, `ISLANDS`, `MOBS`, `MOB_SPAWNS`, `WILD_SPAWNS`, `DINOS`, `FOSSIL_ODDS`, `SHOP_PRICES`,
  eruption timing, `EMBER_ITEMS`...).
- **Plot**: the server's own `tickPlot` (droppers, furnace queue of 500, smelt rate, most valuable
  ore smelted first, auto-collector) once per simulated second while the plot is held, and
  `depositOre`.
- **Dinos**: the server's `findFossil` (fossil chance by ore, pity counter, Lucky Pick), `mobFossil`,
  `reviveDino`, `craftPiece`, `buyDino` (the real daily shop for the real dates of the week starting
  2026-12-07), `applyTame`; `rollWildSpecies` and `wildDinoDef` for wild dinos.
- **Rules**: `buyRefusal`/`visibleUpgrades` (discovery, island, prerequisites), `incomeMultiplier`
  (power cap, Dino-dex islands, Embers, Ember Anvil), `dropperSpeedMultiplier`, `offlinePay` (25%,
  4 h cap, 1 min minimum), `planReforge` (what is kept, Head Start, Memory Stone, Embers),
  `emberRefusal`, combat formulas (`combatStats` uses `weaponHitDamage`, `squadDinoDamage`, `maxHp`,
  `strength`), regeneration, knockouts (ore lost in mines, kept on surfaces), eruption windows on
  the real wall clock (:17-:20, :37-:40, :57-:00).

### What is approximated (and where)

- **Walking** (`world.ts`): straight lines between real positions, with detours around the volcano,
  the outer islands' landmark and through the gaps in the mines' rock walls; trees, pillars, plots
  and players are ignored. The player stops 3 blocks short of a rock, 7 of a dock. Walking speed is
  the real 8 blocks/s at 80% efficiency (`TIMING.walkEfficiency`), 1.6x when riding on a surface.
  Boats are instant (4 s to board and press Sail); a portal costs 1.5 s.
- **Mining** (`estimate.ts` `TIMING`): a swing every 0.42 s (`MINE_SWING_MS` + 5%), 0.4 s per rock
  to re-aim and pick up, at most 6 minutes per trip, waiting at most 15 s for a rock to grow back.
- **Fights** (`combat.ts`): resolved from damage per second. Player damage = best weapon's real hit
  damage at its cooldown + the squad's real damage each second, x 0.8 for misses and chasing.
  Every monster within its aggro range + 5 blocks of a rock fights you when you mine it, all at
  once, each hitting at its damage / attack interval; no dodging, knockback, stun or bombs. The
  player never starts a fight that would cost over 70% of its health, waiting for regeneration
  first, so it is (almost) never knocked out.
- **Other players** (`--others`): in the crater they mine the same 10 Magma Core rocks as fast as
  the player; on the islands a standing wild dino is tamed by one of them after an exponential time
  with mean 600 s / others. They don't mine the islands' rocks, fight, raid or steal.
- **Eruptions**: when the pickaxe can mine Magma Core and a window opens during a session, the
  player plans its trips to be at the crack when it opens, mines until the crater seals or the
  backpack is full, and walks home.

### Player policy (`sim.ts` `POLICY`)

- Sessions follow the schedule exactly; each session is a loop of plot visit (deposit, collect,
  Fossil Lab, buy, dino shop) then one activity: an eruption run, or a trip to the area that earns
  the most per second (ore value through the furnace that is free, monster cash, fossils and wild
  dinos valued in power, ores still to be discovered).
- **Buying**: the Grand Forge the moment it is affordable; comfort items (borders, auto-collector,
  War Hammer, Crossbow, Saddle Workshop) once they cost under 2 minutes of income and half the
  cash; everything else by least (time to afford + payback time), where a candidate is a plan: an
  upgrade plus the prerequisites it still needs (a conveyor, the dropper before a multiplier), plus
  the next one or two furnace upgrades when it adds droppers (a dropper alone can clog a slow
  furnace), and boat tickets alone or with what they unlock. Income counts machines at 2.14x for
  offline pay. When a plan isn't affordable it saves for it, buying its first steps if they don't
  lower income, and comes back from a trip as soon as cash + vault cover it.
- **Discovery**: an ore that an upgrade is waiting on (everything else in place, price within 30
  minutes of income) is worth 5 minutes of income spread over the units still to mine, so the
  player goes and mines 25 of it (this matters after a Reforge without Memory Stone).
- **Dinos**: one power point is worth the income bonus it adds over an hour (until the +50% cap),
  plus 30 minutes of income spread over the gap to the next island's power gate (at most 2 minutes
  of income per point), and at least 0.05 s of income; a new species adds 2 minutes of income. The
  Fossil Lab revives every complete set and crafts the set with the best power per dust (a new
  species counts 25% more), saving dust when that set isn't affordable yet. The dino shop buys any
  offer worth its price within half the cash. Wild dinos are tamed when the fight is safe. The squad
  is always the 5 strongest dinos (set outside mines).
- **Reforge** right after the Grand Forge; Embers buy Ember items in `--ember-order`.

## Limits

- Not calibrated against real players. The timing and policy numbers are reasoned guesses; the
  player knows the game and plays efficiently (it knows that stone rocks give fossils fastest, where
  the best rocks are, when the crater opens). Real casual players will be slower, especially on
  day 1. Use `--idle` to see how much slower play changes the picture.
- One player in an otherwise idealised world: no PvP (vault raids, dino theft, crater fights), no
  parties, no other players on the island rocks, no lag, no learning curve.
- Fights are averages, not simulations: no dodging or kiting, but no bad luck or extra monsters
  pulled by mistake either. The player is careful, so it is never knocked out.
- The greedy policy is short-sighted by design (one plan ahead); it can't value things like
  borders or weapons, so those use simple rules.
- Calendar days depend on the schedule. Hours of play carry over better, but not exactly, because
  offline pay is a bigger share of income for short sessions. With today's numbers the Grand Forge
  takes 4.3-4.5 h of play: day 4 with two 45-minute sessions a day, day 6 with one
  (`--sweep=sessions`).

## Files

- `week.ts`: command line, report and sweeps (header lists the assumptions).
- `sim.ts`: the simulated player (sessions, trips, buying, dinos, eruptions, Reforge).
- `estimate.ts`: fast estimates the decisions use (area income, fossil value, plot income) and the
  player's timing.
- `combat.ts`: the fight model.
- `world.ts`: areas, rocks, guards, walking distances.
- `knobs.ts`: the tuning knobs and how they patch the tables.
