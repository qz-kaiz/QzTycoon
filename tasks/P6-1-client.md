# P6-1 (client): eruptions, the Crater Depths, Grand Forge, Reforge, Embers, hats, Dino-dex rewards

**Branch:** `client/p6-endgame` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
First half of Phase 6 in the game. Every 20 minutes the volcano rumbles, then erupts: lava rains on
Volcano Island and a glowing crack in the Volcano Mine opens into the Crater Depths, a lava cavern
full of Magma Core for 3 minutes. Late game, the Grand Forge (a huge showpiece) lets you Reforge for
Embers, spent in an Ember shop on forever-machines, perks and hats. Completing an island's Dino-dex
gives a name-tag badge and a hat. Coming back after a break shows a "Welcome back" popup. Same cute,
chunky, warm cartoon style with glowing lava contrast.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, and the reports at the bottom of `tasks/P5-1-client.md` and
  `tasks/P5-2-client.md`. Design doc sections "Eruptions", "Reforge", "Offline earnings",
  "Friends, Dino-dex and leaderboards" (everything you need is summarised here and in `shared/`).
- **Shared contract (already written, don't edit `shared/`; propose changes in your report):**
  - `world.ts`: new region `'crater'` "Crater Depths": a circle (`CRATER_ORIGIN` (1200, 0),
    `CRATER_RADIUS` 26), kind `'mine'`, island volcano, spawn (1200, -20); obstacles = a magma pillar
    (r 4, centre) and four lava pools (r 2.5, diagonals at radius 13). `mineLayer('crater', z)` = 4.
    Portals `crater_in` (in `volcano_mine` at local (0, 10), a few steps past the entrance,
    `eruptionOnly: true`) and `crater_out` (crater, near the spawn). `CRATER_EXIT`.
  - `economy.ts`: ore `magma_core` (colour 0xff3d00, $1M ingot); 10 crater rocks are the last rock
    indices (`CRATER_ROCK_COUNT`, `isCraterRock`); upgrade `grand_forge` (slot `grand_forge`, local
    (0, -2.6), $10B, x2 value, `reforge: true`, `hasGrandForge(owned)`); slots `ember_anvil` (3.6,
    2.2) and `ember_bellows` (-3.6, 2.2); `netWorth(cash, vault, owned)`.
  - `eruption.ts`: `ERUPTION_WARNING_MS`, `ERUPTION_OPEN_MS`, `eruptionAt`, lava rain:
    `lavaDropsBetween(cycle, fromMs, toMs)` → drops `{x, z, landAt}` (ms after the crater opened),
    `LAVA_RAIN_FALL_MS` (start each drop's arc this long before it lands), `lavaPush(px, pz, dx, dz)`,
    `LAVA_RAIN_PUSH_MS`.
  - `endgame.ts`: `embersForReforge(netWorth)`, `REFORGE_KEEPS`, `EMBER_ITEMS` (name, description,
    effect, price, kind machine/perk/hat), `emberRefusal`, `EMBER_INCOME_PER`, `emberIncomeMultiplier`,
    `HATS` / `HAT_IDS` / `hatUnlocked` / `hatRefusal`, `ISLAND_HATS`, `ISLAND_BADGES`,
    `completedIslands(found)`, `islandDexProgress(island, found)`, `speciesOfIsland`,
    `DEX_ISLAND_INCOME_BONUS`, `incomeMultiplier({power, found, embersEarned, emberItems})`,
    `powerIncomeMultiplier` (dinos.ts), `dexIncomeMultiplier`, `OFFLINE_MAX_MS`.
  - Messages: C2S `REFORGE` (no payload), `BUY_EMBER {id}`, `SET_HAT {id}` (`''` = plain cap);
    S2C `WELCOME_BACK {awayMs, countedMs, cash}`, `REFORGED {player, embers, embersEarned,
    reforges}`; notices `crater_closed`, `crater_sealed`, `reforge_locked`, `reforged`,
    `ember_owned`, `ember_too_poor`, `ember_bought`, `hat_locked`, `hat_set`, `dex_island_complete`.
    (Party and leaderboard messages are wave 2: ignore them.)
  - State: player `found` (species ever owned), `embers`, `embersEarned`, `emberItems`, `reforges`,
    `hat` (everyone's); island `eruptionPhase` (`'calm' | 'warning' | 'open'`), `eruptionEndsAt`
    (`serverTime` ms when the phase ends), `eruptionCycle` (seeds the lava rain).

## What to build
1. **Crater Depths region.** Render it when the local player is in `crater` (only your own region, as
   today): a round basalt bowl with glowing orange lava cracks, the magma pillar in the middle with
   lava running down, four bubbling lava pools, lava falls down the walls, floating embers, warm red
   light. The 10 Magma Core rocks are big glowing red-orange crystals that pulse (use the RockField
   path; make sure crater rocks only show in the crater). `crater_out` looks like a tunnel up. Check
   the camera and region framing work for a round mine (today's mine code assumes a long cavern).
2. **The crack (`crater_in`) in the Volcano Mine:** calm = a dark seam in the floor with a faint glow;
   warning = brighter, pulsing cracks and sparks; open = a wide glowing fissure with lava light and a
   HoverButton "Crater Depths" (E/click → `ENTER_PORTAL`). While closed the button may show but says
   "Opens during eruptions" (the server answers `crater_closed`).
3. **Eruption show, on every region**, driven only by the state fields:
   - Banner + countdown: warning "The volcano is rumbling! The Crater Depths open in 0:47"; open
     "ERUPTION! Crater open 2:31. Find the glowing crack in the Volcano Mine." (shorter text when you
     are already in the crater). Countdown = `eruptionEndsAt - serverTime`, smoothed between patches.
   - A small HUD chip at other times: "Eruption in 14:02" (time until the crater opens).
   - Camera shake: gentle during the warning on Volcano Island and in the volcano mines, very light on
     the other islands; a short bump when the crater opens.
   - Volcano Island: the volcano's smoke thickens and glows during the warning; during `open` a lava
     fountain and the lava rain: for each drop from `lavaDropsBetween(eruptionCycle, …)` draw a
     glowing rock arcing from the crater top to `(x, z)` over `LAVA_RAIN_FALL_MS`, then a splash and a
     scorch mark that fades. Elapsed open time = `ERUPTION_OPEN_MS - (eruptionEndsAt - serverTime)`.
   - Lava push: if a drop lands within reach of the local player on Volcano Island
     (`lavaPush(...)` not null), slide them to that point over `LAVA_RAIN_PUSH_MS` through
     `collideRegion`, ignoring walking input meanwhile (keeps under the server's speed check), with a
     small hop. Cosmetic: no damage.
   - Show `crater_sealed` as a bigger toast ("The crater sealed! You made it out with your ore.").
4. **Magma Core** everywhere ores show: backpack/HUD lists, floating "+1 Magma Core", furnace and
   vault visuals, fossil popup (Legendary/Mythic as today).
5. **Grand Forge** at slot `grand_forge`: the final showpiece, bigger than any machine (stone and gold
   forge, giant anvil, lava channels, glowing runes, chimney with fire); normal HoverButton purchase.
   Once owned, its button becomes **Reforge**: the info card says "Start a new run with N Embers (+2%
   income each, forever). Resets cash, machines (except borders) and ore discoveries. Keeps your
   dinos, Dino-dex, islands, borders and bombs." with N = `embersForReforge(netWorth(cash, vault,
   owned))`. Clicking opens a confirm dialog ("Reforge for 31 Embers?" Reforge / Not yet); confirm
   sends `REFORGE`. **The owned list can now shrink**: plot machines, buttons, droppers, conveyor
   etc. must disappear cleanly when upgrades go away (today they only ever pop in).
6. **`REFORGED`**: an ember burst on that player's plot as the machines vanish; for yourself, a big
   "Reforged! +31 Embers" overlay that shows your new income bonus. Chat line comes from the server.
7. **Ember shop panel** (HUD button with a flame icon and your unspent Embers, shown once you have
   earned Embers or own the Grand Forge; key **H**): Embers earned and the income bonus ("+62%
   income"), then every `EMBER_ITEMS` card (name, description, effect, price, owned/affordable state,
   Buy → `BUY_EMBER`). A **Hats** section lists every hat with its unlock text, locked/unlocked,
   the one you wear, "Plain cap", click to wear (`SET_HAT`).
8. **Ember machines on plots**: Ember Anvil (slot `ember_anvil`) and Ember Bellows (slot
   `ember_bellows`) models, shown on a plot whose online owner has them in `emberItems`.
9. **Hats** on every dwarf from `player.hat`: Lava Helm (dark rock with lava cracks), Leaf Crown,
   Mushroom Cap (purple, spotted), Golden Helm (shiny gold dwarf helmet), Ember Crown (crown with
   living flames). The dwarf glb has `Cap` and `CapBrim` meshes and a `head` bone: hide the cap while
   a hat is worn and attach the hat to the head bone.
10. **Name-tag badges**: small badges in `ISLAND_BADGES` colours next to a player's name for each
    island in `completedIslands(player.found)`.
11. **Dino-dex**: each island page shows progress toward its reward from `found` (species ever owned,
    which survives theft): "Jungle Isle: 23 / 88 owned. Reward: +5% income, Leaf Crown, Leaf Badge",
    and a "Complete!" ribbon when done. Keep the current silhouette rule for cells (pieces-only
    species still show); just make the reward progress use `found`.
12. **Welcome back popup** on `WELCOME_BACK`: "Welcome back! While you were away (3 h 12 min) your
    forge made $12.4M." When `countedMs < awayMs`, add "(machines run up to 4 hours while you're
    away)".
13. **Income line**: a small "Income x1.42" in the HUD (near power/cash) with a hover breakdown:
    dino power, Dino-dex, Embers, Ember Anvil (from the shared multipliers).
14. **Dev hook and previews**: `window.__dwarfland` gets `eruption` ({phase, endsInMs, cycle}),
    `embers`, `embersEarned`, `emberItems`, `hat`, `found` (count), and methods `reforge()`,
    `buyEmber(id)`, `setHat(id)`; region `'crater'` works with `travel`/portals as other regions.
    Previews: `?preview=crater`, `?preview=eruption&phase=warning|open` (Volcano Island with the
    banner, smoke, fountain and lava rain, no server), `?preview=grandforge` (plot with the Grand
    Forge, `&reforge=1` shows the Reforge card and dialog), `?preview=hats` (a row of dwarfs wearing
    each hat), `?panel=embers`.

## Acceptance criteria
- `npm run typecheck -w shared -w client`, `npm test -w client` and `npm run build -w client` pass.
- Unit tests for the pure parts: countdown/banner text, lava push application, Reforge card text and
  Ember estimate, Ember shop card states, hat list states, Dino-dex reward progress, Welcome back text.
- In a browser against the real server (`npm run dev`): the crack shows in the Volcano Mine; previews
  above render without console errors. Note what you could not see in headless.
- Keep the bundle in check (Phase 7 splits it); don't add dependencies without a reason in the report.

## Report
Append "Report (client-dev)" to this file. Commit often (usage limits may cut you off), don't push.

## Report (client-dev)
- Done: all 14 items. Crater Depths region (basalt bowl, lava cracks, magma pillar, pools, pulsing Magma Core rocks), crack in Volcano Mine (calm/warning/open + "Crater Depths" button), eruption banner/chip/camera shake/smoke/fountain/lava rain with scorch marks, lava push (slides via collideRegion with walking paused), crater_sealed big toast, Magma Core in ore lists, Grand Forge model and Reforge button/card/confirm, REFORGED burst and overlay, Ember shop panel (H) with Hats, Ember Anvil/Bellows models, hats on dwarfs (cap hidden, attached to head bone), name-tag badges, Dino-dex reward progress from `found`, Welcome back popup, Income line with breakdown, dev hook fields/methods. PlotStations now removes machines, buttons, droppers, conveyor blocks and tower floors when the owned list shrinks; Grand Forge purchase button returns.
- Tests (107 before -> 130 after): countdown/banner text, lava push, Reforge text/estimate, Ember card states, hat states, dex reward progress, welcome text.
- Not done / untested: Phase 5 server in the worktree has none of the new state, so against the real server I only verified the game loads and plays with the fields undefined (no console errors; calm eruption, 0 embers). The crack in the mine, the live eruption, real Reforge shrink and lava push were seen only via previews/unit tests, not end to end. Headless runs ~5 fps so animation feel, shake strength and lava-rain timing are unjudged. The hats preview name labels overlap HUD text (preview only).
- How to try it: `?preview=crater`, `?preview=eruption&phase=warning|open`, `?preview=grandforge`, `?preview=grandforge&reforge=1`, `?preview=hats`, `?panel=embers`, plus `&welcome=1|2` and `&overlay=1` on the grandforge preview. Keys: H Ember shop, E on hover buttons. Dev hook: `__dwarfland.eruption/embers/embersEarned/emberItems/hat/found`, `reforge()`, `buyEmber(id)`, `setHat(id)`.
- Proposed shared changes: none.
- New dependencies: none.
- Bundle size: main chunk 1,245.67 kB, 353.73 kB gzipped (CSS 7.43 kB gzipped).
