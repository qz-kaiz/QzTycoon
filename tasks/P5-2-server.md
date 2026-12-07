# P5-2 (server): weapons, lava bombs and riding

**Branch:** `server/p5-weapons` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Finish Phase 5: the War Hammer and Crossbow become real weapons, lava bombs can be forged and thrown,
and players with a Saddle Workshop can ride their big dinos around the islands. Plus two fixes from the
first half of Phase 5.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P5-1-server.md` (and its report). Design doc sections
  "How fighting works" and "Levels, squads and riding".
- **Shared contract (already written, don't edit `shared/`):**
  - `combat.ts`: `WEAPONS` (`damageMult`, `cooldownMs`, `range`, `ranged`, `knockback`, `stunMs`),
    `weaponHitDamage`, `BOMB_PRICE`, `BOMB_MAX`, `BOMB_RANGE`, `BOMB_RADIUS`, `BOMB_COOLDOWN_MS`,
    `bombDamage`, `bombsAffordable`.
  - `economy.ts`: `WeaponId`, `isWeaponId`, `ownedWeapons(owned)`, `hasSaddles(owned)`, upgrades
    `war_hammer`, `crossbow`, `saddle_workshop`, slot `weapon_rack`.
  - `dinos.ts`: `MOUNT_BODIES`, `MOUNT_MIN_RARITY`, `MOUNT_SPEED_MULT`, `canRide`, `mountRefusal`.
  - `world.ts`: `lineOfSight(region, x1, z1, x2, z2)`.
  - Messages: C2S `EQUIP {weapon}`, `THROW_BOMB {x, z}`, `BUY_BOMBS {count}`, `MOUNT {id}`; S2C `BOMB`;
    `HitMessage.kind 'bomb'` and `HitMessage.weapon`; notices `weapon_not_owned`, `weapon_equipped`,
    `target_blocked`, `bomb_none`, `bomb_too_far`, `bombs_locked`, `bombs_full`, `bombs_too_poor`,
    `bombs_bought`, `mount_not_owned`, `mount_too_small`, `mount_no_saddles`, `mount_not_here`,
    `mounted`, `dismounted`. State fields `weapon`, `bombs`, `mount` exist since P5-1.

## What to build
1. **Equip (`C2S.EQUIP {weapon}`):** must be in `ownedWeapons(plot.owned)` else `weapon_not_owned`;
   set `player.weapon`, notice `weapon_equipped` ("War Hammer ready."), save soon. On join (and
   whenever plot upgrades change), a weapon the player no longer owns falls back to `'pickaxe'`.
2. **Attacks use the equipped weapon:** cooldown `WEAPONS[w].cooldownMs` (keep the jitter allowance),
   reach `range` + target radius + slack, damage `weaponHitDamage(w, pickaxeDamage(owned),
   squadPower)`, `HIT.weapon = w`. Ranged weapons need `lineOfSight` from attacker to target (else
   notice `target_blocked`, rate-limited). The hammer pushes the mob or wild dino `knockback` blocks
   straight away from the attacker (through `collideRegion`) and delays its next attack by `stunMs`;
   bosses are never pushed or stunned; players are never pushed. Mining still always uses the pickaxe.
3. **Lava bombs:**
   - `C2S.BUY_BOMBS {count}`: Volcano Island, within `BUTTON_RANGE` of your plot's `weapon_rack` slot
     (`plotLocalToWorld`), owns `war_hammer` (else `bombs_locked`); n = `bombsAffordable(count, bombs,
     cash)`; n = 0 → `bombs_full` if already at `BOMB_MAX`, else `bombs_too_poor`. Charge n ×
     `BOMB_PRICE`, add to `bombs`, notice `bombs_bought` ("Forged 3 lava bombs."), save soon.
   - `C2S.THROW_BOMB {x, z}`: finite numbers, not ko, bombs > 0 (`bomb_none`), one per
     `BOMB_COOLDOWN_MS`, landing point within `BOMB_RANGE` (+ slack) of the thrower (`bomb_too_far`)
     and pulled onto walkable ground of the thrower's region (`collideRegion`). bombs − 1; broadcast
     `S2C.BOMB {thrower, region, x, z}`. Every mob and wild dino in that region within `BOMB_RADIUS` +
     its radius takes `bombDamage(pickaxeDamage, squadPower)`; every other player within
     `BOMB_RADIUS` + `PLAYER_RADIUS` takes it too where `canHitPlayer` allows (PvP rules unchanged).
     One `HIT` per victim with `kind 'bomb'`. Kills, loot, taming credit, knockouts and dino theft go
     through the same paths as weapon hits. Bombs never hurt the thrower.
4. **Riding (`C2S.MOUNT {id}`):** `id === ''` → get off (notice `dismounted`). Else
   `mountRefusal(id, copies, hasSaddles(plot.owned), onSurface && !ko)` → the matching notice; OK →
   `player.mount = id`, notice `mounted`. Automatic dismount (set `mount = ''`) on entering a mine, on
   knockout, and when the ridden dino leaves the collection (theft). Boat trips keep the mount.
   Movement speed check: `PLAYER_WALK_SPEED × MOUNT_SPEED_MULT` while mounted (same tolerance as now).
   `mount` is never saved.
5. **Fix from P5-1, wild dino retarget:** when a passive mob loses its target (left, knocked out), it
   switches to the next-highest damager who is still valid in its region and within its leash, and
   only heads home to heal when there is nobody. A player who hits a wild dino while it walks home
   makes it turn and fight again (today a returning mob ignores hits until it is home and healed).
6. **Notice texts** for all codes above.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass.
- Unit tests (inject time and rand): equip owned / not owned and fallback on join; weapon cooldowns and
  ranges; crossbow blocked by a mine pillar; hammer knockback + stun on a slime but not a boss;
  bomb purchase (locked, full, too poor, partial buy); bomb throw (none, too far, cooldown, splash hits
  two mobs, PvP-safe surface spares players, mine hits players); mount matrix (unknown, not owned,
  too small, no saddles, in a mine) and auto-dismount on portal and on knockout; mounted speed check;
  wild dino retarget and turn-around.
- Room test: buy the War Hammer and a lava bomb on the plot, equip the hammer, sail to the Jungle,
  bomb a wild dino and finish it with the hammer (fast-forward time) to tame it; then (with saddles)
  mount a rideable dino and move faster than walking without being snapped back.

## Report
Append "Report (server-dev)" to this file. Commit often (usage limits may cut you off), don't push.

## Report (server-dev)
- Done: all six items. New pure module `server/src/systems/weapons.ts` (`validWeapon`, `checkEquip`, `checkBuyBombs`, `checkThrow`, `inBlast`, `checkMount`); `combat.ts` gets `inWeaponRange` and `attackReady(now, last, cooldownMs)`; `mobs.ts` gets `knockBackMob` (never bosses or dead mobs; push goes through `collideRegion`; stun delays `nextAttackAt`); `movement.ts` `applyMove` takes a `speedMult` (budget refill and cap scale, mounted = `MOUNT_SPEED_MULT`). `IslandRoom.ts` only wires: handlers `EQUIP`, `BUY_BOMBS`, `THROW_BOMB`, `MOUNT`; `handleAttack` now uses the equipped weapon (cooldown, reach, damage, `HIT.weapon`, ranged needs `lineOfSight` else rate-limited `target_blocked`, hammer knockback on non-boss mobs and wild dinos only). A swing's cooldown is that of the weapon used for the previous swing (`lastAttackCd`), so swapping weapons cannot dodge it. Bombs: bought at the plot's weapon rack (needs the War Hammer), thrown one per `BOMB_COOLDOWN_MS` (50 ms jitter allowance) with a landing point pulled onto walkable ground; splash hits all alive mobs/wild dinos in the region and other players where `canHitPlayer` allows, one `HIT kind 'bomb'` per victim through `strike` (so kills, loot, taming credit, KOs and dino theft share the weapon-hit path); the thrower is never hit. Riding: auto-dismount (silent) on entering a mine (`placePlayer`), on KO, and when theft removes the ridden dino; `MOUNT ''` dismounts with a notice; boat trips keep the mount; `mount` is never saved. Weapon falls back to the pickaxe on join (using the plot's owned list, or the pending plot data if no plot is free yet) and at attack time. Wild retarget (P5-1 fix): a passive mob that loses its target picks the highest damager who is up, in its region and within its leash of home; only with nobody left does it walk home. A hit on a wild dino that is walking home makes it turn and fight. Notice texts: existing codes kept; `weapon_equipped` "War Hammer ready.", `bombs_bought` "Forged 3 lava bombs (25,000 each).", `mounted` names the dino, others unchanged.
- Tests: 183 pass (was 154). New: `systems/weapons.test.ts`, additions to `wild.test.ts` (retarget, leash/region filter, turn-around, knockBackMob incl. boss) and `movement.test.ts` (speed multiplier), and `rooms/IslandRoom.weapons.test.ts` (11 room tests: equip + fallback on rejoin, cooldowns/ranges/damage, crossbow blocked by a mine pillar vs a clear shot, hammer knockback + stun on a slime and none on a boss, bomb purchase matrix, throw matrix with splash on two mobs and a mob out of radius, PvP-safe surface vs mine, mount matrix, auto-dismount on portal/KO/theft, mounted speed vs unmounted snap-back, and the end-to-end flow: buy hammer and bomb on the plot, equip, sail to the Jungle, bomb a wild dino, finish it with the hammer, tamed). Room tests use an injected clock (`timeSource`). `npm run typecheck -w shared -w server` and `npm test -w server` pass; `npm run dev -w server` starts.
- Not done / untested: not run against real Postgres or a client. Bombs ignore line of sight (they can land anywhere in range on walkable ground, including behind a pillar); only the crossbow checks it. The bomb has no per-victim rate limit beyond the 1.5 s cooldown. Mounted dinos have no visible effect server-side other than speed (the state field `mount` is the only signal). A hammer hit on a player does no knockback by design. Weapon fallback is not re-run when upgrades change (upgrades are only ever added, so it cannot happen today); it is enforced on join and on every attack.
- How to try it: `npm run dev -w server`. Own `war_hammer` (plot BUY, needs Jungle unlocked), stand at the weapon rack, send `BUY_BOMBS {count:2}`, `EQUIP {weapon:'hammer'}`, then `THROW_BOMB {x,z}` at a mob or wild dino within 14 blocks; own `saddle_workshop` and a Rare+ big dino and send `MOUNT {id}` (`''` to get off). Tests: `npm test -w server`.
- Proposed shared changes: none required. Nice to have: a pure `bombVictims` and the notice texts in shared; `bombs_bought` text could take the count.
- New dependencies (and why): none.
- New env vars: none.
