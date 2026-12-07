# P5-1 (server): Jungle and Swamp islands, boats, wild dinos and taming

**Branch:** `server/p5-islands` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Two new islands join Volcano Island in the same room: **Jungle Isle** and **Swamp Isle**, each with a
surface (new ore rocks, wild dinos) and a PvP mine underneath (best ore, new monsters, a boss). Players
reach them by boat from a dock, after meeting a power gate and buying a one-time ticket. Wild dinos
roam every island's surface; beat one in a fight and it is yours. New plot machines (Jungle and Swamp
dropper towers, Enchanter, Sunforge) and island-gated upgrades (borders now need the Jungle).

Weapons (war hammer, crossbow, lava bombs) and riding come in the next brief (P5-2). Add their state
fields now (below) but don't build their messages yet.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P4-1-server.md` (and its report). Design doc:
  "Dwarfland: Dinos, Areas & Mines Plan", sections "World", "Three ways to get dinos", "Combat".
- **Regions, not rooms (unchanged decision):** every region is in the one island room at its own world
  offset: `volcano` (0,0), `volcano_mine` (1000,0), `jungle` (2000,0), `jungle_mine` (2000,400),
  `swamp` (3000,0), `swamp_mine` (3000,400). Plots stay on Volcano Island only.
- **Shared contract is written (read these files, don't edit `shared/`):**
  - `shared/src/world.ts`: `IslandId`, `ISLAND_IDS`, `isIslandId`, `REGIONS` (each has `island`;
    outer surfaces use `circle` bounds + tree obstacles), `ISLAND_REGIONS`, `ISLAND_CENTERS`,
    `MINE_ORIGINS`, `PORTALS` (now also `jungle_mine_in/out`, `swamp_mine_in/out`), `ISLANDS`
    (power gate, ticket, `dock`, `arrive`), `DOCK_RANGE`, `travelCheck`, `WILD_SPAWNS`,
    `WILD_WANDER_RADIUS`, `lineOfSight` (P5-2).
  - `shared/src/economy.ts`: 7 new ores (`ORE_ISLAND`), `ROCK_COUNT` now 99 (indices 0..38 unchanged;
    `rockLayout(i).region` says where each rock is), `rockRespawnMs`, new upgrades (`pickaxe_6/7`,
    `furnace_5` Sunforge, Jungle tower droppers emerald→silver→mythril→amber, Swamp tower droppers
    bogsteel→moonstone→sunstone, `enchanter`, `saddle_workshop`, `war_hammer`, `crossbow`),
    `UpgradeDef.requiresIsland`, `islandUnlocked`, `buyRefusal(..., islands)` (new refusal
    `island_locked`), `visibleUpgrades(owned, islands)`, `WeaponId`, `isWeaponId`, `ownedWeapons`,
    `hasSaddles`, `SaveDataV4` (adds `islands`, `weapon`, `bombs`).
  - `shared/src/combat.ts`: `MobKind` now = `MonsterKind | 'wild_dino'`; `MOBS` has the 6 new monsters
    and a `wild_dino` template; `MobDef` gains `passive` and `wanderRadius`; `MOB_SPAWNS` covers all
    three mines (Volcano ids unchanged); `MINE_MONSTERS`; wild dinos: `WILD_TIER_ODDS`,
    `WILD_RESPAWN_MS`, `wildDinoDef(species, island)`, `wildPool`, `rollWildSpecies`, `tamerOf`,
    `TAME_MAXED_DUST_PIECES`, `islandOfRegion`. (Weapons/bombs helpers are for P5-2.)
  - `shared/src/dinos.ts`: `FOSSIL_ODDS` for the new ores; riding helpers (P5-2).
  - `shared/src/messages.ts`: C2S `TRAVEL` (+ `EQUIP`, `THROW_BOMB`, `BUY_BOMBS`, `MOUNT` for P5-2);
    `TeleportMessage.via`; `DinoGainedMessage.how` adds `'tamed'` with `wild` and `dust`; HitMessage
    `kind: 'bomb'` / `weapon` (P5-2); new notice codes (P5 block).
  - `shared/src/types.ts`: player `islands`, `weapon`, `bombs`, `mount`; mob `species`.

## What to build
1. **Schema:** player `islands` (ArraySchema<string>), `weapon` (string, default `'pickaxe'`), `bombs`
   (number, 0), `mount` (string, `''`); MobState `species` (string, `''`). `rocks` has `ROCK_COUNT`
   entries; `mobs` holds every `MOB_SPAWNS` entry plus one wild dino per `WILD_SPAWNS` entry (keyed by
   the spawn id).
2. **Saves v4:** `sanitizeSave` returns v4. v1–v3 upgrade with `islands: []`, `weapon: 'pickaxe'`,
   `bombs: 0`. Sanitize: islands = distinct valid `IslandId`s except `'volcano'`; weapon valid
   (`isWeaponId`) else `'pickaxe'`; bombs integer clamped 0..`BOMB_MAX`. `mount` is never saved.
   Everyone still joins on Volcano Island.
3. **Travel (`C2S.TRAVEL {island}`):** not ko, action rate limit. Use `travelCheck(island, region,
   x, z, player.islands, player.power, player.cash)` with the server's authoritative position (allow a
   small slack like other range checks). Refusals → notices `travel_not_at_dock`,
   `travel_same_island`, `travel_need_power` ("Jungle Isle needs 1,500 power. You have 1,234."),
   `travel_too_poor` ("A boat ticket to Jungle Isle costs $250K."); `unknown` → ignore. On success:
   if `willUnlock`, take the ticket from cash, add the island to `islands`, notice `island_unlocked`
   ("Welcome to Jungle Isle!"), system chat "Kaiz sailed to Jungle Isle for the first time!", and save
   promptly. Then move the player to `ISLANDS[to].arrive` in that island's surface region with
   `TeleportMessage.via = 'boat'` (portals send `'portal'`, respawns `'respawn'`). Clear combat targets
   on any region change (as portals do). Islands already unlocked never need power again (a stolen dino
   must never strand anyone). Put the pure parts in a small `systems/travel.ts` if it helps.
4. **Portals:** `jungle_mine_in/out` and `swamp_mine_in/out` work like the volcano cave (generic by
   `PORTAL_BY_ID`; check nothing is volcano-specific).
5. **Mining everywhere:** rocks in every region (player must be in the rock's region, as now); all
   mine rocks use `MINE_ROCK_RESPAWN_MS` via `rockRespawnMs`; pickaxe tier gates come from `ORES`
   (Mythril/Amber need `pickaxe_6`, Sunstone needs `pickaxe_7`); fossils use `FOSSIL_ODDS` of the
   ore. Discovery (25 by hand) works for the new ores and unlocks their droppers.
6. **Monsters in the new mines:** generic over `MOBS` / `MOB_SPAWNS` (should mostly just work). Boss
   chat for every boss. Knockout by a monster in any mine: drop carried ore, respawn at that mine's
   `spawn` (already region-based; verify). Monsters must never use `passive`.
7. **Wild dinos (new, e.g. `systems/wild.ts`, pure and unit tested):**
   - Create one per `WILD_SPAWNS` entry at room start: `kind 'wild_dino'`, `species =
     rollWildSpecies(island, rand)`, `def = wildDinoDef(species, island)`, hp = def.hp. Mirror
     `species` into MobState.
   - AI: reuse `tickMob`, but passive mobs never pick targets on their own (today `aggroRange` 0 still
     matches a player standing exactly on it: guard with `def.passive`). They only fight whoever hit
     them (`damageMob` sets the target), chase within `leashRange`, attack every `attackMs`, then walk
     home and heal when the target leaves, is knocked out or they are dragged too far. Idle wander uses
     `def.wanderRadius` (monsters keep 2.5).
   - Track damage per player on each wild dino (pickaxe and squad hits; a squad hit counts for its
     owner). Clear it when the dino heals at home or respawns.
   - Beaten: no cash, no fossil roll. `tamer = tamerOf(damageBy, killerId)` (killer = the player whose
     hit or squad landed the last blow). If the tamer is still in the room: +1 copy (level up), recompute
     `power`, refresh squad/maxHp (P4 `refreshSquad`), notice `tamed` ("You tamed a wild Velociraptor!
     It's waiting on your plot."). If they already have `DINO_MAX_LEVEL` copies: give
     `TAME_MAXED_DUST_PIECES × dustForPiece(species)` bone dust instead, notice `tamed_maxed`.
     Broadcast `S2C.DINO_GAINED { player, id, level, how: 'tamed', wild: mobId, dust? }`. System chat
     for Epic or better: "Kaiz tamed a wild Epic Velociraptor!". Save soon (as revive does).
   - Respawn after `def.respawnMs` with a **new** species (`rollWildSpecies`), new def, full hp,
     MobState `species`/`hp`/`maxHp` updated.
   - Anyone in the same region can hit a wild dino (surfaces included; there is no PvP on surfaces,
     but wild dinos are fair game). Squad auto-targeting already picks mobs that chase you: this makes
     your squad help against a wild dino you started fighting.
8. **Knockouts on surfaces:** knocked out by a wild dino: keep your ore (`lostOre: 0`), no theft.
   Respawn on the same island: Volcano Island → your plot spawn / ring spawn (as now); Jungle or Swamp
   surface → `ISLANDS[island].arrive` in that surface region. (P4 always sent surface respawns to
   Volcano Island: fix.) PvP knockouts on plots keep the P4 rules.
9. **Upgrades and machines:** pass `player.islands` into `buyRefusal`; `island_locked` → notice
   `buy_island_locked` ("Unlock Jungle Isle first: sail there from the dock."). New droppers produce
   their ores (generic `dropperRates`), the Enchanter's ×3 stacks through `valueMultiplier`, Sunforge
   smelts 30/s. Owned `saddle_workshop`, `war_hammer`, `crossbow` have no effect until P5-2.
10. **Everything else stays Volcano-only:** plot stations, claim, steal, borders, intruders, dino shop
    (region `volcano`), as in P4.
11. **Notice texts** for every new P5 code you send (leave P5-2 codes for later).
12. **Room size:** `IslandRoom.ts` is 1,230 lines. When you add travel and wild dinos, put their logic
    in systems modules and keep the room as wiring. No big rewrite.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass (keep all existing tests
  green; update any that assumed 39 rocks or 11 mobs).
- Unit tests (inject time and rand): travel matrix (not at dock, same island, need power, too poor,
  unlock charges once and saves, unlocked island free with 0 power, outer island → volcano); save
  v3 → v4 upgrade and sanitize; wild dino creation (species from the island's pool), passive (an
  adjacent player is never targeted until they hit it), fights back, leash heal clears damage,
  taming goes to the top damager (squad damage counts for its owner), max-level → dust, respawn rerolls
  the species; surface knockout by a wild dino keeps ore and respawns on that island; island-locked
  purchase refused; mining a jungle rock requires being in `jungle`.
- Room test: a player with enough power and cash at the Volcano dock sails to the Jungle (ticket
  charged, `islands` contains `jungle`, region `jungle`, TELEPORT via 'boat'), walks into the Amber
  Mine portal and back, then sails home for free. Second room test: tame a Volcano wild dino with
  pickaxe hits (fast-forward time) and get `DINO_GAINED how 'tamed'`.

## Report
Append "Report (server-dev)" to this file. Commit often (usage limits may cut you off), don't push.

## Report (server-dev)
- Done: everything in the brief except P5-2 items. Schema: player `islands/weapon/bombs/mount`, MobState `species`; `rocks` = ROCK_COUNT; `mobs` = MOB_SPAWNS + one wild dino per WILD_SPAWNS. Saves v4 (`sanitizeSave`: v1-v3 upgrade with `islands: []`, `weapon: 'pickaxe'`, `bombs: 0`; islands distinct/valid/not volcano; weapon via `isWeaponId`; bombs clamped 0..BOMB_MAX; `mount` never saved). `C2S.TRAVEL` handler (`systems/travel.ts` `planTravel` wraps shared `travelCheck` plus 0.75 block dock slack and builds the "needs 1,500 power. You have 1,234." / "ticket costs $250K" texts); first trip charges the ticket once, pushes the island, notice + system chat, saves promptly; TELEPORT `via` is 'boat' / 'portal' / 'respawn'; any region change clears the combat target. Portals were already generic by `PORTAL_BY_ID`. Mining, fossils, discovery and new droppers/Sunforge/Enchanter work through the generic shared helpers (`checkBuy` now passes `islands`; `island_locked` -> `buy_island_locked`). Monsters in new mines are generic; boss chat is generic. Wild dinos: `systems/mobs.ts` (`createWildMob`, passive guard, `wanderRadius`, per-player `damageBy`, heal-at-home clears it, passive mob whose attacker left/KO'd walks home, respawn rerolls species/def/maxHp) and `systems/wild.ts` (`applyTame`, `tamerOfMob`, `maxedDust`). Room `wildTamed`: top damager (tie to last hit; squad damage is credited to the owner id) gets +1 copy or bone dust at max level, DINO_GAINED `how: 'tamed'` with `wild` and `dust`, notices, system chat for Epic+, prompt save. No cash or fossil roll for wild dinos. Surface knockout by a wild dino keeps ore (`lostOre 0`); respawn on Jungle/Swamp goes to that island's `arrive` point; Volcano surface still goes to plot/ring spawn.
- Tests: 154 pass (was 121): `travel.test.ts` (matrix), `wild.test.ts` (creation, passive, fights back, leash heal, damage tracking, respawn reroll, tamer, max-level dust), `saveStore.test.ts` (v4), `economy.test.ts` (island-locked buy, region-gated jungle rock, amber/sunstone pickaxe tiers, new dropper, Sunforge 30/s), `IslandRoom.islands.test.ts` (sail to Jungle, Amber Mine portals and back, sail home free, refusals + garbage, wild dinos in state, taming with pickaxe hits and respawn reroll, maxed dust, surface knockout keeps ore and respawns on the island, Amber Mine knockout drops ore). One existing room test (borders purchase) now unlocks the Jungle first since Plot Borders are island-gated. `npm run typecheck -w shared -w server` and `npm test -w server` pass; `npm run dev -w server` starts.
- Not done / untested: P5-2 messages (EQUIP, THROW_BOMB, BUY_BOMBS, MOUNT) have no handlers and weapon/bombs/mount are only stored/saved (a saved non-pickaxe weapon is kept as is; P5-2 should validate it against `ownedWeapons`). Not run against real Postgres or a client. Wild dinos are not despawned when their island has no players (they tick always, like mobs). A wild dino tamed by a player who has left the room is lost (no tamer to give it to). Mob steering is still simple (slides along walls, no pathfinding around trees). A hurt idle wild dino with no attacker walks home to heal (so hp edits in tests must be made right before the hit).
- How to try it: `npm run dev -w server`; give a player power >= 1500 and $250K, stand within 8 blocks of `ISLANDS.volcano.dock`, send `TRAVEL {island:'jungle'}`; hit `wv_1` (or any wild id) with `ATTACK {target}` until it dies. Tests: `npm test -w server`.
- Proposed shared changes: none required. Nice to have: a pure `planTravel`-style helper with notice text in shared, and `WILD_SPAWNS` ids are assumed stable (saves do not reference them).
- New dependencies (and why): none.
- New env vars: none.
