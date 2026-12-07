# P4-1 (server): combat, squads, mobs and the volcano mine

**Branch:** `server/p4-combat` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Add the volcano mine (a PvP cavern with mine ores, monsters and a boss), server-authoritative combat
(pickaxe hits, squad dinos, mobs), knockouts with dino theft, vault theft on plots without borders,
and borders that make a plot a safe zone. Everything stays in the one island room.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P2-1-server.md`, `tasks/P3-1-server.md`. Design doc:
  "Dwarfland: Dinos, Areas & Mines Plan", sections "World", "Combat, PvP and plot safety".
- **Design decision:** regions, not rooms. The mine lives in the same room as the island, 1000 blocks
  east (`MINE_ORIGIN`). Each player has a `region`; plots, chat and saves are unaffected by going down.
- **Shared contract is written:**
  - `shared/src/world.ts`: `RegionId`, `REGIONS` (bounds, obstacles, spawn, `pvp`), `collideRegion`,
    `isWalkable`, `mineLayer`, `PORTALS` / `PORTAL_BY_ID` / `PORTAL_RANGE`, `PLAYER_RADIUS`, and
    `plotLocalToWorld` (now shared: switch `systems/stations.ts` to it).
  - `shared/src/combat.ts`: `SQUAD_SIZE`, `strength`, `maxHp`, `playerHitDamage`, `MELEE_RANGE`,
    `ATTACK_COOLDOWN_MS`, `SQUAD_ATTACK_MS`, `SQUAD_RANGE`, `squadDinoDamage`, `squadPower`,
    `cleanSquad`, `RESPAWN_MS`, `REGEN_DELAY_MS`, `REGEN_PER_S`, `theftAllowed`, `VAULT_THEFT_SHARE`,
    `VAULT_THEFT_COOLDOWN_MS`, `INTRUDER_ALERT_MS`, `MOBS`, `MOB_SPAWNS`.
  - `shared/src/economy.ts`: ores `obsidian`/`ruby`, `ROCK_COUNT` now includes 15 mine rocks
    (`rockLayout(i).region`), `rockRespawnMs(i)`, `pickaxe_5`, `dropper_obsidian`, `dropper_ruby`,
    `borders` upgrade + `hasBorders`, `SaveDataV3` (adds `squad`).
  - `shared/src/dinos.ts`: `rollFromOdds` (mob fossil loot), FOSSIL_ODDS for mine ores.
  - Messages: C2S `ATTACK`, `SET_SQUAD`, `ENTER_PORTAL`, `STEAL_VAULT`; S2C `TELEPORT`, `HIT`,
    `KNOCKOUT`, `MOB_LOOT`, `VAULT_STOLEN`; new notice codes. State: player `region`, `hp`, `maxHp`,
    `ko`, `squad`, `squadPower`; `MobStateShape`; `IslandState.mobs`.

## What to build
1. **Schema:** new player fields, `MobState`, `IslandState.mobs` (one per `MOB_SPAWNS` entry, created
   in onCreate). Rocks array now has `ROCK_COUNT` entries (mine rocks included).
2. **Regions and movement:** players join in `volcano`. `applyMove` validates against the player's
   region: reject moves where `!isWalkable(region, x, z, slack)` (snap back with CORRECT_POSITION as
   now), keep the speed check. Remove the island-only clamp from the hot path (use `collideRegion`
   where you previously clamped). Moves are ignored while `ko`.
3. **Portals:** `ENTER_PORTAL {id}`: portal in the player's region, within `PORTAL_RANGE`, not ko →
   set region, reset motion to the destination, send `S2C.TELEPORT` (region, x, y=0, z), and also
   update the player state x/z. Leaving a mine clears combat targets.
4. **Mining in mines:** existing mining works for mine rocks (range uses the rock's world position;
   the player must be in the rock's region). Mine rocks respawn after `rockRespawnMs(i)`. Fossil odds
   come from the ore (already in FOSSIL_ODDS).
5. **Squads:** `SET_SQUAD {ids}`: refused with `squad_in_mine` inside a mine region; `cleanSquad`
   against owned dinos; store in `squad`, recompute `squadPower` (also whenever dinos change, e.g. a
   revive level-up or theft), `maxHp = maxHp(squadPower)` (scale current hp proportionally), notice
   `squad_saved`. Saved in SaveDataV3 (v2 saves upgrade with an empty squad; sanitize: owned only,
   max SQUAD_SIZE).
6. **Combat rules — who can hit whom (one helper, unit tested):**
   - Mobs: any player in the mob's region, mob alive.
   - Players: both in the same region and not ko, not the same player, and either the region is a
     mine (`REGIONS[r].pvp`), or both stand inside the same plot square (`isOnPlot`) on the surface
     and that plot does NOT have borders. Otherwise notice `attack_no_pvp`.
7. **ATTACK {target}:** cooldown `ATTACK_COOLDOWN_MS` (≈50 ms jitter), attacker alive, target valid
   (above), distance ≤ `MELEE_RANGE` + target radius (mob radius from MOBS, players `PLAYER_RADIUS`)
   + 0.5 slack else `attack_too_far`. Damage = `playerHitDamage(pickaxeDamage(owned), squadPower)`.
   Broadcast `S2C.HIT` (kind 'player'). Sets the attacker's current target (for squad attacks) and, for
   a player target, makes the victim's current target the attacker (so their squad fights back).
   Mining and attacking share no cooldown.
8. **Squad attacks:** every `SQUAD_ATTACK_MS` per player with a non-empty squad, alive, in a region
   where their target is valid and within `SQUAD_RANGE`: damage = sum of `squadDinoDamage` over squad;
   broadcast one HIT (kind 'squad', `dino` = a random squad member for the animation). If there is no
   current target, pick the nearest mob within `SQUAD_RANGE` that is chasing this player.
9. **Mobs (server AI, in the tick, per mob, using elapsed time):** idle near spawn (small wander);
   aggro the nearest valid player within `aggroRange` (players in the mob's region, not ko); chase at
   `speed` with simple steering, using `collideRegion` to stay out of walls; attack when within
   `reach` + player radius every `attackMs` (broadcast HIT kind 'mob'); leash home when farther than
   `leashRange` from spawn (heal to full on reaching home). Dead mobs: `alive=false`, respawn after
   `respawnMs` at their spawn with full hp. Keep mob x/z updates to the tick rate; round to 2 decimals.
10. **Mob kills:** the player who lands the killing blow (pickaxe or their squad) gets `cash`
    (S2C.MOB_LOOT) and rolls `fossilChance` → `rollFromOdds(fossilOdds)` → same path as rock fossils
    (FOSSIL_FOUND, dust, max-level → dust). Boss kills: system chat "Kaiz defeated the Lava Golem!".
11. **Damage to players, knockouts, respawn:** hp ≤ 0 → `ko = true`, broadcast `S2C.KNOCKOUT`:
    - Carried ore: by a player → moved into the killer's backpack up to their capacity (rest lost); by a
      mob → lost. `lostOre` = total the victim had.
    - By a player in a pvp context: if `theftAllowed(killer.squadPower, victim.squadPower,
      victim.squad.length)`, pick a random squad dino: remove the species entirely from the victim
      (dinos + squad), add its copies to the killer (cap at DINO_MAX_LEVEL; overflow copies → dust at
      `dustPrice` each), recompute both powers/squadPowers/maxHp, notices `dino_stolen` (victim) and
      `dino_won` (killer), system chat "Kaiz took Bob's Stegosaurus!". Include `stolenDino`.
    - After `RESPAWN_MS`: hp = maxHp, ko = false, teleport to the region's spawn (mine) or to the
      player's plot spawn / the ring spawn (surface), notice `knocked_out` with who did it.
    - Regen: no damage taken or dealt for `REGEN_DELAY_MS` → +`REGEN_PER_S` × maxHp per second.
    - Mobs drop their target when it is ko.
12. **Vault theft:** `STEAL_VAULT {plot}`: thief on the surface, within `BUTTON_RANGE` of that plot's
    vault (`plotLocalToWorld` + `PLOT_SLOTS.vault`), not its owner, not ko; plot has an owner (online
    or reserved) and no borders (`vault_steal_protected`); per-plot cooldown `VAULT_THEFT_COOLDOWN_MS`
    (`vault_steal_cooldown`); vault > 0. Take floor(VAULT_THEFT_SHARE × vault) → thief cash; broadcast
    `S2C.VAULT_STOLEN`; owner gets `vault_stolen_from_you` (if online) and a chat line.
13. **Intruders and borders:** a non-owner entering an unprotected plot square → owner notice
    `intruder` (rate `INTRUDER_ALERT_MS` per intruder). A plot with borders: non-owners can't enter —
    a move that ends inside its square is rejected (CORRECT_POSITION back to the last good position)
    and they get `plot_has_borders` (rate-limited). Players already inside when borders are bought are
    pushed out to the plot's spawn point.
14. **Stations need the surface:** deposit, collect, buy, revive, craft, buy-dino, steal and claim all
    require region `volcano` (a mine player can't use plot buttons across regions).
15. Notice texts for every new code. Keep all existing tests green; update any that assumed
    `ROCK_COUNT` = 24 or island-only movement.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass.
- Tests (inject time and rand): portal use and range; region-aware movement; attack rules matrix
  (mine pvp, surface plot pvp with/without borders, off-plot surface no pvp, different regions);
  cooldown and range; squad attack damage and auto-targeting; mob aggro/chase/attack/leash/respawn with
  fake time; mob kill loot (cash + fossil); knockout: ore transfer, theft allowed/blocked by the 3x
  rule, max-level overflow to dust, respawn and regen; vault theft rules and cooldown; borders block
  entry and push out; squad save/load (v2 → v3 upgrade).
- Room test: player A and B enter the mine, B (stronger squad) knocks out A, A's squad dino moves to B;
  A respawns at the mine spawn. Second room test: kill a slime and get cash.

## Report
Append "Report (server-dev)" to this file. Commit often (usage limits may cut you off), don't push.

## Report (server-dev)
- Done: everything in the brief. New pure systems: `server/src/systems/combat.ts` (who-can-hit-whom matrix, range, cooldown, damage, regen, ore transfer, dino theft with max-level dust overflow, vault-theft rules, plot borders, portals), `systems/mobs.ts` (idle wander, aggro, chase, attack interval, leash + heal, respawn, collision via `collideRegion`). `systems/movement.ts` `applyMove` is now region-aware (`isWalkable`, plus a veto callback for borders); out-of-bounds moves are now rejected (snap back) instead of clamped. `systems/economy.ts` `mineRock` takes `region` (mine rocks only work from inside the mine); mine rocks respawn via `rockRespawnMs`. `systems/dinos.ts` has `mobFossil` (mob fossil rolls, no pity counter). `systems/stations.ts` re-exports shared `plotLocalToWorld`. Schema: player `region/hp/maxHp/ko/squad/squadPower`, `MobState`, `IslandState.mobs`. Saves: `sanitizeSave` returns v3 (v1/v2 upgrade with an empty squad; squad sanitized to owned, distinct, at most SQUAD_SIZE). IslandRoom handles ATTACK, SET_SQUAD, ENTER_PORTAL, STEAL_VAULT, squad auto-attacks (current target, else nearest mob chasing you), mob attacks, knockouts (ore to killer up to capacity, dino theft via `theftAllowed`, KNOCKOUT broadcast), respawn after RESPAWN_MS (mine spawn / plot spawn / ring spawn), regen, mob kill loot (cash, fossil, boss chat), intruder alerts, border move-blocking and push-out on purchase, stations/claim/buy-dino require the surface and not ko. Room has `timeSource` (tests fast-forward it) and `placePlayer` (portal, respawn, push-out).
- Tests: 121 pass (`combat.test.ts`, `mobs.test.ts`, `IslandRoom.combat.test.ts` with the A-vs-B mine knockout + theft + respawn, slime kill for cash and a fossil, squad auto-attack, surface no-pvp, vault theft/cooldown/borders/push-out; saves v2 to v3; mining region). `npm run typecheck -w shared -w server` and `npm test -w server` pass; `npm run dev -w server` starts.
- Not done / untested: not run against real Postgres (save JSON is just a new field, no migration needed). No client playtest. Disconnecting in the mine removes the player (no combat-log penalty), and they rejoin on the surface. Mob steering is simple: a mob can slide along a wall but may not path around large obstacles. Only one slime fossil roll per kill, no party loot split (Phase 6). Reserved (offline) plot owners get no `vault_stolen_from_you` notice, only the chat line.
- How to try it: `npm run dev -w server`; join, walk to the cave portal (`PORTALS[0]`), `ENTER_PORTAL {id:'volcano_mine_in'}`, `ATTACK {target: mobId}`. Tests: `npm test -w server`.
- Proposed shared changes: none required. Suggest moving `canHitPlayer`/`plotAt`/`checkVaultSteal`/`stealDino` math from `server/src/systems/combat.ts` into `shared/src/logic.ts` only if the client wants to preview PvP/borders. Note: `shared` `MOB_SPAWNS` mob kinds all use the same melee flow; ranged mobs would need a new field.
- New dependencies (and why): none.
- New env vars: none. Added `server/vitest.config.ts` (`fileParallelism: false`) because both room test files boot the fixed @colyseus/testing port.
