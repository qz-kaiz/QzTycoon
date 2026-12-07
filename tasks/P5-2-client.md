# P5-2 (client): weapons, lava bombs and riding

**Branch:** `client/p5-weapons` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Finish Phase 5 in the game: a weapon bar (pickaxe, War Hammer, Crossbow) with big satisfying hits,
lava bombs you forge at the weapon rack and lob at enemies, and riding your big dinos around the
islands with your dwarf in a saddle. Same cute chunky cartoon style.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P5-1-client.md` (and its report). Design doc sections
  "How fighting works" and "Levels, squads and riding".
- **Shared contract (already written, don't edit `shared/`):**
  - `combat.ts`: `WEAPONS` (`name`, `damageMult`, `cooldownMs`, `range`, `ranged`, `knockback`),
    `weaponHitDamage`, `BOMB_PRICE`, `BOMB_MAX`, `BOMB_RANGE`, `BOMB_RADIUS`, `BOMB_COOLDOWN_MS`,
    `bombsAffordable`.
  - `economy.ts`: `WeaponId`, `ownedWeapons(owned)`, `hasSaddles(owned)`, upgrades `war_hammer`,
    `crossbow`, `saddle_workshop`, slot `weapon_rack` (P5-1 already builds the rack and workshop).
  - `dinos.ts`: `canRide`, `mountRefusal`, `MOUNT_SPEED_MULT`, `MOUNT_BODIES`.
  - `world.ts`: `lineOfSight(region, x1, z1, x2, z2)` (crossbow aim check).
  - Messages: C2S `EQUIP {weapon}`, `THROW_BOMB {x, z}`, `BUY_BOMBS {count}`, `MOUNT {id}` (`''` = get
    off); S2C `BOMB {thrower, region, x, z}`; `HitMessage.weapon` and `kind 'bomb'`; notices
    `weapon_not_owned`, `weapon_equipped`, `target_blocked`, `bomb_none`, `bomb_too_far`,
    `bombs_locked`, `bombs_full`, `bombs_too_poor`, `bombs_bought`, `mount_*`, `mounted`, `dismounted`.
  - State: player `weapon`, `bombs`, `mount` (everyone's, so remote players show their weapon/mount).
  - The server is built in parallel against the same contract.

## What to build
1. **Weapon bar (HUD, bottom centre):** slots 1 Pickaxe, 2 War Hammer, 3 Crossbow (owned ones lit,
   others greyed with a lock and "Buy at your weapon rack"), and a Lava Bomb slot (G) with the count.
   Keys 1–3 or clicks → `C2S.EQUIP`; the equipped slot glows. The held model in the dwarf's hand
   follows `weapon` (for remote players too): chunky War Hammer (stone head with metal bands, glowing
   rune), cartoon crossbow. Mining a rock always swings the pickaxe (swap the held model during the
   swing, then back).
2. **Attacking with weapons:** range and cooldown from `WEAPONS[weapon]` (hold-to-attack as now).
   Hammer: slow overhead smash, ground shockwave ring, dust, a little camera shake for big hits.
   Crossbow: aim at a target within range; if `lineOfSight` fails show a small "blocked" marker and
   don't send; on `HIT` with `weapon 'crossbow'` fly a bolt from the shooter to the target (for any
   shooter you can see). Damage numbers as now.
3. **Lava bombs:** at the weapon rack (when the War Hammer is owned) a hover button "Forge lava bomb
   ($25K)" (click = 1; shift-click = as many as fit), greyed with the reason when full or too poor →
   `C2S.BUY_BOMBS`. Throwing: press G (or click the bomb slot) to show a ground reticle under the
   mouse (radius `BOMB_RADIUS`, red past `BOMB_RANGE`), click to throw → `C2S.THROW_BOMB {x, z}`,
   Esc/right-click cancels. On `S2C.BOMB` (any thrower in your region): a glowing lava ball arcs from
   the thrower to the spot (~0.5 s), then a fiery explosion (flash, sparks, smoke puff, scorch decal
   that fades) with camera shake when you're close. `HIT kind 'bomb'` shows damage numbers.
4. **Riding:** in the Squad panel (and the Dino-dex entry of an owned dino) a "Ride" button on every
   rideable dino (`canRide`) when the Saddle Workshop is owned; without it, a hint "Build a Saddle
   Workshop on your plot to ride". `R` toggles riding the last chosen mount (or the strongest rideable
   one) → `C2S.MOUNT`. While `mount` is set (any player): the dino rig carries the dwarf in a saddle on
   its back (seat height and offset per body type and scale), it plays its walk/run animation from the
   movement speed, the dwarf sits (legs forward, gentle bob). Local movement prediction uses
   `PLAYER_WALK_SPEED × MOUNT_SPEED_MULT` while mounted; the follow camera sits a bit higher and
   farther back. A ridden dino that is also in your squad doesn't walk beside you twice.
5. **Notices:** toasts for every new code (refusals red), `mounted` / `dismounted` as small toasts.
6. **Small fixes from the P5-1 playtest:** the HUD arrow to the cheapest upgrade (and its label) only
   shows on Volcano Island (off the island it pointed at "Leather Backpack" from the Jungle);
   `window.__dwarfland.rocks` entries include `region`, `x`, `z` (from `rockLayout`).
7. **Dev hook and previews:** hook gets `equip(w)`, `throwBomb(x, z)`, `buyBombs(n)`, `mount(id)`
   (via `net`); previews `?preview=weapons` (a dwarf showing each weapon and a looping bomb explosion)
   and `?preview=ride&dino=tyrannosaurus` (a dwarf riding that dino around a small loop; try a few
   body types).

## Acceptance criteria
- `npm run typecheck -w shared -w client`, `npm test -w client`, `npm run build -w client` pass.
- Unit tests for pure helpers: weapon bar slot states, attack decision per weapon (range, cooldown,
  blocked crossbow), bomb reticle clamp/valid, bomb button state (locked/full/too poor/ok), ride
  button state, seat offset per body type, mounted speed.
- Check screenshots of the weapon bar, a hammer smash, a crossbow bolt, a bomb explosion and riding
  two different body types, and say which you looked at in the report.

## Report
Append "Report (client-dev)" to this file. Commit often (usage limits may cut you off), don't push.
