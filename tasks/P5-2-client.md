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

## Report (client-dev)
- Done:
  - **Weapon bar** (`ui/WeaponBar.tsx`, bottom centre): slots 1 Pickaxe, 2 War Hammer, 3 Crossbow, G Lava Bomb with the count `n/10`. Owned slots lit, equipped one glows, others greyed with a lock and "Buy at your weapon rack". Keys 1-3 or click send `C2S.EQUIP`. Held model follows `weapon` for every player (state is read from the synced players, so remote players show theirs). Mining always swings the pickaxe (model swapped in for the swing, then back).
  - **Attacks per weapon** (`logic/weapons.ts`: range, cooldown and `lineOfSight` come from `WEAPONS`): hammer = slow overhead smash with a ground shockwave ring, dust and a small camera shake (bigger on a kill); crossbow = aim within 16 blocks, a blocked line shows a red marker over the target and sends nothing, a bolt flies shooter to target on `HIT weapon 'crossbow'` for any shooter in your region. Remote players swing the weapon named in `HIT.weapon`.
  - **Lava bombs**: weapon-rack hover button "Forge lava bomb ($25K)" (visible once the War Hammer is owned; click = 1, shift-click = as many as fit; greyed with the reason: needs hammer / full / too poor) → `BUY_BOMBS`. G or the bomb slot starts aiming: ground ring of `BOMB_RADIUS` under the mouse, red past `BOMB_RANGE`; click throws (`THROW_BOMB`, not sent when out of range or on client cooldown), Esc / right-click cancels. On `S2C.BOMB` (any thrower, same region) a glowing lava ball arcs ~0.5 s, then flash, shock ring, sparks, smoke, scorch mark that fades; camera shake scaled by distance. `HIT kind 'bomb'` uses the normal damage numbers.
  - **Riding**: "Ride" / "Get off" button on every rideable dino (`canRide`) in the Squad panel and on its Dino-dex entry; without a Saddle Workshop a hint "Build a Saddle Workshop on your plot to ride"; disabled in mines. R toggles the last chosen mount (else the strongest rideable). Mounted (any player): the dino rig carries the dwarf on a block saddle (seat from the torso box per body type and scale, `SEAT_TUNING`), walk/run animation from movement speed, dwarf sits (legs forward, gentle bob), mount drawn 1.5x and rider 0.85x so he looks seated on a big beast. Prediction uses `PLAYER_WALK_SPEED x MOUNT_SPEED_MULT`; follow camera higher and further back (eased). A ridden dino that is in your squad is left out of the squad formation.
  - **Notices**: every new code toasts (refusals red via `isWeaponRefusal`), `mounted`/`dismounted`/`weapon_equipped`/`bombs_bought` are normal small toasts.
  - **P5-1 playtest fixes**: HUD arrow to the cheapest upgrade only on Volcano Island; `__dwarfland.rocks` entries now `{ i, alive, region, x, z }` (from `rockLayout`).
  - **Dev hook**: `equip(w)`, `throwBomb(x, z)`, `buyBombs(n)`, `mount(id)`. NOTE: the old getter `__dwarfland.mount` clashed with the method of the same name, so the value is now `__dwarfland.mounted`.
  - **Previews**: `?preview=weapons` (3 dwarfs with pickaxe/hammer/crossbow swinging at a wild dino, a fourth lobbing looping lava bombs; `&view=hammer|bomb|bolt|rack|all`, `&aim=1` shows the reticle and the aim hint, `&view=rack` shows the plot weapon rack with the forge-bomb button, `&cash=`, `&carry=`), `?preview=ride&dino=<id>` (`&view=side|follow|still`, `&d=` side camera distance, `&level=`, `&panel=squad` shows the Squad panel with Ride buttons). Try dinos: tyrannosaurus (hunter), argentinosaurus (longneck), triceratops (horned), ankylosaurus (armored), stegosaurus (plated), iguanodon (duckbill), spinosaurus (sailback), deinosuchus (croc).
  - **Tests**: new `logic/weapons.test.ts` (18 tests): weapon bar slot states, attack decision per weapon (range, cooldown, blocked crossbow), bomb reticle clamp/valid, throw checks, bomb button state (locked/full/too poor/ok), ride button state, pickMount, seat offset per body type and scale, mounted speed, squad-without-mount, refusal codes. `npm run typecheck -w shared -w client`, `npm test -w client` (107 tests) and `npm run build -w client` pass.
  - **Screenshots looked at** (`/tmp/p52shots/`, headless swiftshader): weapon bar (`weapons-all.png`, `hammer.png`), hammer smash with dust (`ham-sheet.png`), crossbow held and a bolt in flight (`bolt-sheet.png`), bomb flight and explosion with flash/ring/sparks/scorch (`bomb-sheet.png`, `aim.png` for the reticle and aim hint), forge-bomb button on the rack (`rack.png`), riding four body types: tyrannosaurus (hunter), argentinosaurus (longneck), triceratops (horned), deinosuchus (croc) (`ride-sheet.png`, `ride-trex2.png`, `ride-tri2.png`), Squad panel with Ride / Get off buttons (`squad.png`).
- Not done / untested:
  - **Nothing was run against the real server** (it is being built in parallel). The whole flow (`EQUIP`, `THROW_BOMB`, `BUY_BOMBS`, `MOUNT`, `S2C.BOMB`, synced `weapon`/`mount`/`bombs`) is built from the shared contract only. Untested live: shift-click buying, the hover button's E key, remote players' held weapon and mount, the hammer shockwave/shake when a real `HIT` arrives, the bolt on a real crossbow `HIT`.
  - Bomb "blocked line" check on throw is not done client-side (only range); the server's `target_blocked`/`bomb_too_far` toasts cover it.
  - Riding in headless was only seen in previews. The shockwave ring is faint on the pale plot floor. Seat height was tuned by eye on four body types; stegosaurus, ankylosaurus, iguanodon and spinosaurus were not looked at.
  - The bolt is drawn when the `HIT` arrives (not at fire time), so it lags the swing by one round trip. Missed shots (no `HIT`) show no bolt.
  - A mounted player in a mine: the server refuses riding there, so no client handling beyond the disabled button.
  - Phone layout of the weapon bar is only a CSS media query, not checked on a device.
- How to try it: `npm run dev -w client` then open `/?preview=weapons`, `/?preview=weapons&view=bomb`, `/?preview=weapons&view=rack`, `/?preview=ride&dino=tyrannosaurus&view=side&d=6`, `/?preview=ride&dino=argentinosaurus&panel=squad`. In a real game: 1/2/3 weapons, G then click to throw (Esc cancels), R ride, K squad panel for Ride buttons.
- Proposed shared changes: none needed. (Nice to have: the server could send a `weapon_equipped` notice only on a successful equip; the client already equips optimistically and the synced state corrects it.)
- New dependencies (and why): none.
