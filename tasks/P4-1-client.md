# P4-1 (client): the volcano mine, combat and squads

**Branch:** `client/p4-combat` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
A cave entrance on the volcano leads into a glowing, dangerous mine: dark rock, lava rivers, crystals,
three depth layers and a boss chamber. Players fight cute-but-menacing monsters and each other with
their pickaxe while their squad of up to 5 dinos follows and fights beside them. Knockouts, dino theft,
vault theft and plot borders are all clear and dramatic. Same cute chunky cartoon style as the rest.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P2-1-client.md`, `tasks/P3-1-client.md`. Design doc:
  "Dwarfland: Dinos, Areas & Mines Plan", sections "World", "Combat, PvP and plot safety".
- **Regions, not rooms:** the mine is in the same room, 1000 blocks east (`MINE_ORIGIN`). Each player
  has a `region` in state; render only the local player's region (hide the island group and its
  instanced stuff while in the mine and vice versa; also hide other-region players, mobs, rocks).
- **Shared contract is written:** `shared/src/world.ts` (`REGIONS` with bounds/obstacles/spawn,
  `collideRegion` for prediction — replace the island clamp + volcano push in the movement code,
  `isWalkable`, `mineLayer`, `MINE_LAYER_Z`, `PORTALS`, `PORTAL_RANGE`, `plotLocalToWorld`),
  `shared/src/combat.ts` (`MOBS` stats incl. radius/boss, `MOB_SPAWNS`, `SQUAD_SIZE`, `strength`,
  `maxHp`, `MELEE_RANGE`, `ATTACK_COOLDOWN_MS`, `SQUAD_RANGE`, `RESPAWN_MS`, `theftAllowed`,
  `VAULT_THEFT_SHARE`), `economy.ts` (ores `obsidian`/`ruby` + colours, `ROCK_COUNT` now includes
  15 mine rocks with `rockLayout(i).region`, `pickaxe_5`, `dropper_obsidian`, `dropper_ruby` with new
  slots, `borders` upgrade + slot + `hasBorders`). Messages: C2S `ATTACK`, `SET_SQUAD`,
  `ENTER_PORTAL`, `STEAL_VAULT`; S2C `TELEPORT`, `HIT`, `KNOCKOUT`, `MOB_LOOT`, `VAULT_STOLEN`;
  new notices. State: player `region`, `hp`, `maxHp`, `ko`, `squad`, `squadPower`; `mobs` map.
  The server is built in parallel; build against the contract.

## What to build
1. **Cave entrance** on the volcano at `PORTALS[0]` (an arched mouth in the volcano wall with
   glowing lava light, wooden supports, a sign "Volcano Mine · PvP zone" with a crossed-swords
   icon). A hovering button "Enter the mine" (existing HoverButton/InfoCard; info card warns: "PvP is
   on. If a player knocks you out, they take one of your squad dinos.") → `C2S.ENTER_PORTAL`. Same for
   the exit portal inside ("Back to the surface"). On `S2C.TELEPORT`: fade to black briefly, snap
   the local player (prediction state too), switch the rendered region, reset the camera behind.
2. **Mine scene** from the shared layout: floor and walls following `REGIONS.volcano_mine.rect`, the
   rock walls and pillars at its `obstacles` (chunky dark rock with glowing cracks), lava rivers along
   the sides (emissive, gently animated), glowing crystals, torches/lanterns, dim warm lighting with
   fog, layer signs ("Layer 1", "Layer 2", "Boss: Lava Golem"), and a big boss chamber. Mine rocks use
   the existing RockField with the new ore colours (obsidian = dark purple glassy, ruby = red gems).
3. **Mobs:** models (code-built): Magma Slime (bouncy glowing blob with cute angry eyes), Cave Bat
   (flapping, hovers at head height), Lava Golem (huge blocky rock body with lava cracks, glowing
   eyes, slow heavy steps). Interpolate positions from state (like remote players), face movement,
   idle/chase/attack animations (attack on HIT kind 'mob' where attacker = mob id), hit flash + knock
   wobble on being hit, death poof when `alive` goes false, pop-in on respawn. HP bar over each mob
   (boss: big HP bar at the top of the screen with its name while in the boss chamber).
4. **Combat input:** left-click a mob or another player (raycast) within `MELEE_RANGE` (+radius) →
   `C2S.ATTACK` at most every `ATTACK_COOLDOWN_MS`; holding the mouse keeps attacking the same target.
   Clicking a rock still mines. Swing animation (reuse the mining swing). Floating damage numbers on
   S2C.HIT (white for your hits, orange for squad, red for damage you take), hit sparks.
5. **Players:** your HP bar on the HUD (with squad power and strength), HP bars over other players'
   heads in PvP contexts. Knockout: on S2C.KNOCKOUT the victim poofs into a cartoon cloud; for you, a
   "Knocked out by Bob" overlay with a 3 s countdown, and if `stolenDino`: a big banner "Bob took your
   Stegosaurus!" (with the dino model running away in a puff). For the killer: "You won Bob's
   Stegosaurus!" banner. Ore lost/gained toasts. Low-HP red vignette.
6. **Squads:** a Squad panel (HUD button + key `K`): pick up to `SQUAD_SIZE` owned dinos (sorted by
   power, rarity colours, thumbnails from the Dino-dex renderer), shows squad power and strength,
   save → `C2S.SET_SQUAD`. Disabled with a note while in a mine. In the mine (and while fighting on
   a plot), your squad dinos follow you in a loose formation (use the Phase 3 dino models), run to and
   lunge at the target on S2C.HIT kind 'squad' (`dino` names which one lunges, others wiggle), and
   bounce happily after a kill. Other players' squads follow them too (from their `squad` state).
7. **PvP indicators:** a red "PvP" badge on the HUD and a subtle red edge glow while in a mine or
   standing on an unprotected plot that isn't yours; green "Safe" on borders-protected plots/surface.
8. **Vault theft and intruders:** on other players' plots without borders, the vault shows a
   hovering "Steal 20%" button (red, info card shows the amount) → `C2S.STEAL_VAULT`. On
   S2C.VAULT_STOLEN: coins fly from that vault to the thief; the owner gets a red alert toast with the
   thief's name. `intruder` notices show as a warning toast with the name.
9. **Borders:** the `borders` upgrade button at its slot (gate), and owned borders render as a
   glowing fence around the plot (soft blue energy fence posts with a shimmering top line) with a gate
   arch. Non-owners bump against it (prediction: treat a bordered plot square as solid for
   non-owners, so you don't rubber-band).
10. **New machines and ores:** Obsidian/Ruby droppers (reuse dropper model, new ore colours) at their
    slots; conveyor reaches the new row; ore chips/HUD/discovery bars include the new ores.
11. **Dev hook:** add `region`, `hp`, `maxHp`, `squad`, `mobs` (id, kind, alive, x, z, hp) to
    `window.__dwarfland`, and add `?dinos=mine` (or `?preview=mine`) dev preview that shows the mine
    scene with all three mob kinds and a squad following a dwarf, no server needed.

## Performance
The mine is a separate group: hide the island when in it. Instanced crystals/torches, simple
emissive materials, at most a few dynamic lights (lava glow via emissive + one or two point lights).
Mobs ≤ 11, squads ≤ 8 × 5 dinos. Keep 60 fps.

## Acceptance criteria
- `npm run typecheck -w shared -w client`, `npm test -w client`, `npm run build -w client` pass.
- Unit tests for pure helpers (target picking by raycast result → message, squad panel selection
  rules, region visibility filter, damage number formatting).
- The mine preview renders without errors; note screenshots in the report.

## Report
Append "Report (client-dev)" to this file. Commit often (usage limits may cut you off), don't push.
