# P5-1 (client): Jungle and Swamp islands, boats, wild dinos and taming

**Branch:** `client/p5-islands` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Two new islands to sail to: a lush **Jungle Isle** with a giant glowing tree, and a misty **Swamp Isle**
with a sunken temple. Each has new ore rocks, wild dinos roaming the surface, and a cave down into a
themed PvP mine with new monsters and a boss. Boats leave from docks on every island. Wild dinos can be
fought and tamed. New plot machines (two dropper towers, Enchanter, Sunforge, Saddle Workshop and
weapon rack buildings). Same cute, chunky, warm cartoon style as everything else.

Weapons (war hammer, crossbow, lava bombs) and riding come in the next brief (P5-2).

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P4-1-client.md` (and its report). Design doc: "Dwarfland:
  Dinos, Areas & Mines Plan", sections "World", "Three ways to get dinos", "Look and feel".
- **Regions, not rooms:** all six regions are in the one room at world offsets: `volcano` (0,0),
  `volcano_mine` (1000,0), `jungle` (2000,0), `jungle_mine` (2000,400), `swamp` (3000,0),
  `swamp_mine` (3000,400). Render only the local player's region (hide every other region's groups,
  rocks, mobs, players, squads). Plots stay on Volcano Island.
- **Shared contract is written (read, don't edit `shared/`):**
  - `world.ts`: `REGIONS` (each with `island`; Jungle/Swamp surfaces use a round `circle` of
    `ISLAND_RADIUS` 48 around `ISLAND_CENTERS[island]`, with tree/snag `obstacles`, the first being the
    landmark of `LANDMARK_RADIUS` 7), `ISLAND_REGIONS`, `MINE_ORIGINS` (each mine uses the same cavern
    template as the volcano mine), `PORTALS` (adds `jungle_mine_in/out`, `swamp_mine_in/out`; the cave
    mouths sit at the north foot of each landmark), `ISLANDS` (name, `powerGate`, `ticket`, `dock`,
    `arrive`), `DOCK_RANGE`, `travelCheck` (same rules as the server: use it to grey out buttons),
    `WILD_SPAWNS`, `WILD_WANDER_RADIUS`, `collideRegion`/`isWalkable` (prediction everywhere).
  - `economy.ts`: 7 new ores with `ORE_ISLAND` (emerald, silver on the Jungle surface; mythril, amber
    in the Amber Mine; bogsteel, moonstone on the Swamp surface; sunstone in the Sunken Mine),
    `ROCK_COUNT` 99 with `rockLayout(i).region`, new upgrades and slots (`tower_jungle`,
    `tower_swamp`, `enchanter`, `saddle_workshop`, `weapon_rack`; Sunforge = `furnace_5`),
    `requiresIsland`, `visibleUpgrades(owned, islands)` and `buyRefusal(..., islands)` (pass the local
    player's `islands`; refusal `island_locked`).
  - `combat.ts`: 6 new monsters in `MOBS` (Crystal Beetle, Vine Creeper, Amber Golem boss; Bog Lurker,
    Will-o'-Wisp, Mud Titan boss), `MINE_MONSTERS`, `MOB_SPAWNS` for all mines, and wild dinos: kind
    `'wild_dino'` with `species` in mob state, `wildDinoDef(species, island)` (name, radius, hp),
    `WILD_TIER_ODDS`.
  - `messages.ts`: C2S `TRAVEL {island}`; `TeleportMessage.via` ('portal' | 'boat' | 'respawn');
    `DinoGainedMessage.how` adds `'tamed'` (+ `wild` = mob id, `dust` when maxed); new notices
    (`buy_island_locked`, `travel_*`, `island_unlocked`, `tamed`, `tamed_maxed`).
  - `types.ts`: player `islands`, `weapon`, `bombs`, `mount` (the last three are for P5-2); mob
    `species`.
  - The server is built in parallel; build against the contract.

## What to build
1. **Region system for six regions.** Generalise `applyRegion`: one scene group per region (volcano
   island + plots + dino shop, each mine, each outer island), fog/background/lights/camera colliders per
   region, `mobField.setRegion`, RockField and squads filtered by region. On `S2C.TELEPORT` pick the
   transition from `via`: 'boat' = a short boat-trip transition (fade with a little boat bobbing across
   waves, ~1 s), 'portal' = the existing blink, 'respawn' = quick fade.
2. **Jungle Isle** at `ISLAND_CENTERS.jungle`: round island (radius 48) with a sandy beach ring and sea
   to the horizon; rich green ground; the **Giant Tree** landmark at the centre (huge twisted trunk the
   size of `LANDMARK_RADIUS`, buttress roots, a wide layered canopy, glowing amber sap drips); jungle
   trees at the other obstacles (trunk = collision radius, big canopies); instanced ferns, bushes,
   flowers, hanging vines, mossy rocks, a little pond or waterfall as decor (keep paths, rocks and wild
   spots clear); fireflies or pollen motes. Cave mouth at `PORTALS` `jungle_mine_in`: a root-framed cave
   in the tree's base with amber glow and a sign "Amber Mine · PvP zone", hover button "Enter the mine"
   (PvP warning on the card, as on the volcano).
3. **Swamp Isle** at `ISLAND_CENTERS.swamp`: murky green-brown ground with shallow water pools (decor),
   reeds, lily pads, glowing mushrooms, dead twisted trees at the snag obstacles, low fog and drifting
   fireflies; the **Sunken Temple** landmark at the centre (mossy stepped stone temple half sunk in the
   bog, glowing moonstone runes). Cave entrance in the temple's north stairs ("Sunken Mine · PvP zone").
4. **Docks and boats.** At `ISLANDS[id].dock` on every island (Volcano Island: south-west shore; outer
   islands: west shore): a wooden pier reaching into the sea with a moored cartoon boat (gentle bob), a
   lantern post and a "Sail" hover button (usable within `DOCK_RANGE` of the dock; locked with a hint
   when farther). It opens a **Travel panel** (Preact): one card per island (name, a tiny icon,
   "You are here" for the current one). Unlocked islands: "Sail" → `C2S.TRAVEL`. Locked: the power
   gate with a progress bar (your power / needed) and the ticket price (green when affordable), and a
   "Buy ticket & sail" button enabled only when `travelCheck` allows it. Close with Esc. On
   `island_unlocked`: a celebration banner "Welcome to Jungle Isle!" with confetti.
5. **Mines for both islands** from the `createMine` template, parameterised by island (place at
   `MINE_ORIGINS[island]`): Amber Mine (warm brown-green rock, rivers of glowing golden amber instead
   of lava, amber crystals with tiny trapped bugs, roots and vines on the walls); Sunken Mine (dark teal
   stone, murky glowing water channels, sunstone crystals that glow bright yellow, mushrooms, dripping
   water). Signs with each mine's name and boss ("Boss: Amber Golem", "Boss: Mud Titan"); exit arch
   "Back to the surface".
6. **New ore rocks** (RockField, region-filtered, never rendered or picked outside their region):
   emerald (green gem crystals), silver (bright metallic), mythril (blue, softly glowing), amber
   (translucent orange with a little fossil inside), bogsteel (dark green-grey metal with rivets),
   moonstone (pale blue glow), sunstone (bright yellow-orange glow, the most dazzling). Ore chips, HUD
   and discovery bars include them (mostly free via `ORE_IDS`; check the colours).
7. **New monsters** (code-built, same mob framework: interpolation, idle/chase/attack, hit flash, death
   poof, respawn pop-in, HP bars, boss bar): Crystal Beetle (chunky beetle with a faceted crystal
   shell), Vine Creeper (a walking leafy plant that whips with vines), Amber Golem (huge golem of amber
   blocks with fossils inside, glowing core), Bog Lurker (squat swampy blob-frog with glowing eyes),
   Will-o'-Wisp (floating glowing orb with a trail of sparks, hovers at head height), Mud Titan (giant
   mud body with mossy shoulders, a dripping slow stomp).
8. **Wild dinos.** Mobs with kind `'wild_dino'` render with the Phase 3 dino rig of their `species`
   (rebuild when `species` changes on respawn), walking/idle animation from movement, attack animation
   when they hit someone. Name tag "Wild Velociraptor" in its rarity colour (shown when near, hovered
   or damaged) with an HP bar when damaged. Clicking one attacks it (same as mobs; use the def's
   `radius` for range). Info card on hover: "Beat it in a fight to tame it. It only fights back." On
   `S2C.DINO_GAINED how 'tamed'`: hearts and sparkles at the wild dino's spot, it hops and poofs; the
   tamer gets a banner "You tamed a wild Velociraptor!" (rarity colour, "Level 2" if it levelled up,
   "+X bone dust" if `dust`). The new dino then shows up on the plot as usual.
9. **HUD:** an island chip ("Volcano Island" / "Jungle Isle" / "Swamp Isle" + region name in mines)
   and, while some island is still locked, a small goal line: "Next: Jungle Isle · 1,234 / 1,500 power".
   Toasts for the new notices (refusals in red).
10. **Plot machines:** Jungle tower at `tower_jungle` (a tall stacked dropper tower that gains a floor
    per purchased dropper: emerald, silver, mythril, amber, each floor tinted by its ore) and Swamp
    tower at `tower_swamp` (bogsteel, moonstone, sunstone); ore from both reaches the conveyor;
    Enchanter at `enchanter` (stone table with floating glowing runes circling); Sunforge (`furnace_5`:
    a golden-white blazing furnace upgrade of the furnace model); Saddle Workshop at `saddle_workshop`
    (small timber hut with a giant saddle sign); weapon rack at `weapon_rack` (rack showing a hammer and
    a crossbow once bought; P5-2 makes them usable). Island-locked upgrades stay hidden until the island
    is unlocked (`visibleUpgrades(owned, islands)`), and the HUD arrow uses the same rule.
11. **Dev hook and previews:** add `islands`, `weapon`, `bombs`, `mount` and `travel(island)` (via
    `net`) to `window.__dwarfland`; mobs in the hook include `species`. Previews without a server:
    `?preview=jungle`, `?preview=swamp` (surface with landmark, dock, cave, rocks and a few wild dinos),
    `?preview=mine&island=jungle|swamp&at=<z>` (themed mine with its monsters), `?panel=travel`.

## Performance
Each island is a separate group, hidden when you're elsewhere. Instance all repeated decor; emissive
materials instead of many lights (at most one or two point lights per region); fog hides the far sea.
Wild dinos: at most 8 per island. Keep 60 fps in each region.

## Acceptance criteria
- `npm run typecheck -w shared -w client`, `npm test -w client`, `npm run build -w client` pass.
- Unit tests for pure helpers: region → which groups are visible, travel panel card states from
  `travelCheck` (here / sail / need power / too poor / buy & sail), teleport transition from `via`,
  wild dino label text and colour, rock/mob region filter, island-gated upgrade visibility.
- The previews render without errors; check screenshots of the Jungle and Swamp surfaces, both mines
  with monsters, the dock with the travel panel and a wild dino with its name tag, and say which you
  looked at in the report.

## Report
Append "Report (client-dev)" to this file. Commit often (usage limits may cut you off), don't push.

## Report (client-dev)
- Done: everything in the brief. Six regions in one room (one group per island surface and per mine, `applyRegion` via `groupVisibility`, fog/background/sun/camera colliders per region, rocks, mobs, players and squads filtered by region). Jungle Isle (Giant Tree, cave "Amber Mine") and Swamp Isle (Sunken Temple, cave "Sunken Mine"), docks with moored boats and the Sail button on all three islands, Travel panel (cards from `travelCheck`), teleport transitions from `via` (boat = black cover with a bobbing boat over waves ~1.2 s, portal = blink, respawn = quick fade), Amber and Sunken mines, 7 new ore rocks, 6 monsters, wild dinos (species rig, rarity-colour name tag, HP bar when hurt, tame hint on hover, taming hearts/hop/poof and banner with level and bone dust), HUD island chip and "Next: ..." goal line, island-unlock banner with confetti (triggered when `islands` gains an entry), refusal notices in red, island-gated upgrade buttons and HUD arrow (`visibleUpgrades`/`buyRefusal` with `islands`), jungle/swamp towers, Enchanter, Sunforge, Saddle Workshop, weapon rack. Dev hook: `islands`, `weapon`, `bombs`, `mount`, `travel(island)`, mobs with `species` and `region`. Unit tests added for region visibility, travel cards, transitions, wild labels, region filter, island-gated visibility, arrival yaw (89 tests pass).
- Not done / untested: not tested against the real server (no server was started). The boat transition covers the snap instantly (the move is applied on TELEPORT, then the black cover is held and faded; `inMs` is unused). The plot machines were only eyeballed in the `?dinos=herd` preview (towers, Enchanter and Sunforge seen; Saddle Workshop and rack not closely checked). Weapons and riding (P5-2) are untouched. The `tree` and `dock` preview cameras are rough (a canopy can block the tree view).
- How to try it: `npm run dev -w client`, then `?preview=jungle` or `?preview=swamp` (`&view=orbit|tree|cave|dock|wild`, `&yaw=`, `&banner=1`), `?preview=volcano&view=dock&panel=travel`, `?preview=mine&island=jungle|swamp&at=40`, `?dinos=herd&owned=dropper_emerald,enchanter,...` for plot machines. Screenshots checked (in /tmp/p5shots): Jungle orbit and Giant Tree with cave sign, Swamp orbit and Sunken Temple, dock with the Travel panel (here / sail / need power cards), wild dino tags and tamed banner, Amber Mine and Sunken Mine with monsters, plot with towers/Enchanter/Sunforge.
- Proposed shared changes: none. (The `island_unlocked` notice has no island field, so the client detects a newly unlocked island from the `islands` list instead.)
- New dependencies (and why): none.
