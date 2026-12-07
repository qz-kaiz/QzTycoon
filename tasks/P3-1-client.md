# P3-1 (client): dinos you can see, plus Phase 2 polish

**Branch:** `client/p3-dinos` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Dinosaurs come alive: cute chunky cartoon dinos (big friendly eyes, rounded blocky shapes, warm
colours, like `/mnt/project-files/style-inspiration/dino-green.png` and `dino-orange.png`) roam every
plot. Finding a fossil, reviving a dino, the Fossil Lab, the Dino Shop stall and the Dino-dex book all
feel delightful. Also fix the Phase 2 rough edges below.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, `tasks/P2-1-client.md` (what Phase 2 built). Design doc:
  "Dwarfland: Dinos, Areas & Mines Plan", sections "Dinosaurs as power" and "Look and feel".
- **Shared contract is written:** `shared/src/dinos.ts` + generated `dinoData.ts` (264 species with
  `body` (12 body types), `color`, `accent`, `scale`, `rarity`, `home`, `funFact`, `meaning`, ...),
  `RARITY_INFO` (names, label colours, pieces per set, dust prices), `dinoLevel`, `dinoPower`,
  `DINO_BIG_LEVEL`, `DINO_SHINY_LEVEL`, `PLOT_ROAM_MAX`, `shopFor`, `shopPrice`, `shopRefusal`,
  `reviveRefusal`, `craftRefusal`, `DINO_SHOP_POS`, `powerIncomeMultiplier`; `PLOT_SLOTS.fossil_lab`.
  Messages: C2S `REVIVE`/`CRAFT_PIECE`/`BUY_DINO`, S2C `FOSSIL_FOUND`/`DINO_GAINED`, new notices.
  State: player `dinos`, `fossils`, `boneDust`, `power`, `shopBought`; island `shopDay`.
  The server is built in parallel; build against the contract.

## What to build
1. **Dino models (code-built, no Blender):** one builder per body type — hunter (big biped, tiny arms,
   big head), raptor (small biped, long tail, feet claws), longneck, horned (frill + horns), armored
   (club tail, shell bumps), plated (back plates), duckbill (crest), domehead, sailback (back sail),
   flyer (wings, hovers/flaps), swimmer (flippers; on land it waddles/bobs), croc (low, long snout).
   Each species = body builder + its `color`/`accent` + `scale` + a deterministic variation (spots,
   stripes or belly colour from a hash of the id). Big round eyes with highlights, rounded blocks
   (bevelled boxes / capsules), flat-shaded toon look matching the dwarf. Share geometries and
   materials per body type/colour; keep each dino at a few draw calls (merge static parts).
   Animations in code: walk cycle (leg swing, body bob, tail sway), idle (breathing, head looks
   around), flyer flap, happy hop. Level ≥ `DINO_BIG_LEVEL` → 20% bigger; level `DINO_SHINY_LEVEL` →
   sparkle + subtle emissive shimmer.
2. **Plot roaming:** each plot shows its owner's top `PLOT_ROAM_MAX` dinos by `dinoPower`, wandering
   inside the plot square (simple steering: pick a random point, walk, idle, avoid machines' footprint
   roughly and each other loosely). Purely cosmetic and client-side. Dinos react to their owner coming
   near (look at them / happy hop). Floating name + level tag only on hover.
3. **Fossil Lab** (free station on every plot at `PLOT_SLOTS.fossil_lab`): a cute dig-site table with
   bones and a brush. Owner sees a hovering **Fossil Lab** button; clicking opens a panel listing species
   with pieces ("Stegosaurus 3/8"), Revive buttons for full sets (send `C2S.REVIVE`), and Craft (bone
   dust price, send `C2S.CRAFT_PIECE`) per found species. Show bone dust total.
4. **Revive moment:** on `S2C.DINO_GAINED` for your own dino: bones fly together over the lab, a puff,
   and the dino pops out with a hop; banner "New dino! Stegosaurus · Legendary · +1,000 power" (or
   "Level 3!"). For others: a smaller puff on their plot. Rarity colour accents from `RARITY_INFO`.
5. **Fossil found:** on `S2C.FOSSIL_FOUND`: a bone pops out of the rock, toast "Fossil: Stegosaurus
   piece 3/8 (+16 dust)"; "New species found!" flourish when `firstFind`; "turned to dust" when
   pieces = 0.
6. **Dino Shop stall** at `DINO_SHOP_POS`: a colourful market stall with a sign and the 4 shop dinos
   standing on little pedestals (their real models, slowly turning). Each has a hovering buy button
   (price, rarity, power; greyed when bought today / too poor / max level), using the existing
   HoverButton + InfoCard (info card shows name, meaning, rarity, power, fun fact). Click → `C2S.BUY_DINO`.
7. **Dino-dex book:** HUD button (and key `B`) opens a book overlay: 264 entries grouped by home island,
   filter by rarity. Unfound = dark silhouette (render the body type's icon/thumbnail in black) and "???";
   found (has pieces or owned) = coloured thumbnail, name, meaning, rarity, period, length, power at
   current level, fun fact, "not technically a dinosaur" badge when `notDinosaur`. Thumbnails: render
   each species once to a small offscreen canvas lazily (cache), or use a 3D preview of the selected
   entry. Progress "37 / 264 found".
8. **HUD:** power counter next to cash (lightning or claw icon, `formatCash`-style short numbers without
   "$"), income bonus "+12% income" tooltip, bone dust.
9. **Phase 2 polish** (from the playtest):
   - Deposit/Collect buttons show a lock when empty: use their own icons (furnace/coins) and just grey
     them, no lock.
   - Plot buttons crowd together: lower and spread them so each sits right over its slot without
     overlapping (smaller scale for less important ones, offset heights by slot).
   - The info card covers the cash counter at the top: place the info card so it never overlaps the HUD
     (e.g. near the hovered button's screen position, clamped to the viewport, or bottom-centre).
   - Show other players' pickaxe tier and swings: no server event exists, so skip the swing; derive the
     pickaxe tier from their plot's `owned`.
10. **Dev hook:** add `dinos`, `fossils`, `boneDust`, `power` to `window.__dwarfland`.

## Performance
8 plots × 20 dinos = 160 animated dinos worst case: share materials/geometries, merge static parts,
animate with cheap transforms (no skinned meshes needed), skip animation for dinos off-screen or far
away (distance LOD: beyond ~45 blocks update at low rate). Keep 60 fps on desktop.

## Acceptance criteria
- `npm run typecheck -w shared -w client`, `npm test -w client`, `npm run build -w client` pass.
- Unit tests for pure helpers (roaming target picking inside a plot, top-N dinos by power, dex grouping).
- A screenshot-able showcase: in dev, `?dinos=all` URL param spawns one of each body type in a row near
  spawn (client-only) so the art can be reviewed quickly. Note it in the report.

## Report
Append "Report (client-dev)" to this file. Commit often, don't push.

## Report (client-dev)
- Done:
  - **Dino models**: 12 code-built body types (`client/src/entities/dino/dinoBodies.ts`), merged vertex-coloured geometry per part, shared per species (ref-counted cache), one shared material (plus a shimmering shiny material). A dino is ~7-12 meshes (torso, head, tail+tip, legs, arms, wings, blob shadow); no skinning. Species colour/accent/scale from `DINO_DATA`, hash-based variation (spots, stripes or plain; belly from main or accent). Big round eyes with highlights, big heads. Animations: walk cycle (legs/arms/tail/body bob), idle (breathing, head looking around), flyer flap + hover, swimmer waddle, happy hop, pop-in. Level >= `DINO_BIG_LEVEL` is 20% bigger; level `DINO_SHINY_LEVEL` gets emissive shimmer plus 3 orbiting sparkles.
  - **Plot roaming** (`world/PlotDinos.ts`, pure helpers in `logic/dinos.ts`): each plot shows the owner's top `PLOT_ROAM_MAX` by `dinoPower`; wander/idle steering inside the plot, off machine footprints, loose separation, picks the roomiest of a few random spots, greets the owner (look + hop) within 6 blocks. Distance LOD (quarter-rate beyond 45 blocks, hidden beyond ~130). Hover name+level+rarity tag (`ui/DinoTag.ts`). Reserved plots keep showing their dinos.
  - **Fossil Lab** model + owner-only hover button (opens `LabPanel`: pieces pips, Revive / Level up, Craft with bone dust, dust total). **Revive moment**: bones fly together over the lab, puff, dino pops out with a hop, banner "New dino! X · Rarity · +N power" or "Level N! ...". Others' dinos: small puff. **Fossil found**: bone pops out of the rock, floating text, toast "Fossil: X piece 3/8 (+16 dust)", "New species found!" banner on `firstFind`, "turned to dust" text for 0 pieces.
  - **Dino Shop stall** at `DINO_SHOP_POS` (awning, sign with the day, bunting, 4 pedestals with the real models slowly turning, hovering price buttons using HoverButton + InfoCard; greyed when bought today / too poor / max level; click sends `C2S.BUY_DINO`). Restocks when `shopDay` changes.
  - **Dino-dex** (HUD button + key `B`, Esc closes): 264 entries grouped by home island, rarity filter, progress bar "N / 264 found", silhouettes + "???" for unfound, detail pane (name, meaning, rarity, period, length, diet, power at current level, fun fact, "Not technically a dinosaur" badge). Thumbnails rendered lazily by one shared offscreen renderer (`entities/dino/thumbnail.ts`), cached, only when scrolled into view.
  - **HUD**: power (lightning) with "+N% income" and tooltip, bone dust chip, banner.
  - **Phase 2 polish**: Deposit/Collect keep their own icon and just grey (no padlock; `keepIconWhenLocked`); plot buttons lowered, smaller (0.8 size) and heights staggered per slot (`BUTTON_HEIGHTS`); info card now sits above the button but flips below / goes bottom-centre so it never covers the cash/HUD column, and is clamped to the viewport; other players hold the pickaxe tier of their plot (swing skipped as briefed).
  - **Net**: `NetClient` now emits `selfInventory`, `playerDinos` (all players), `shopDay`, `fossilFound`, `dinoGained` and has `revive`, `craftPiece`, `buyDino`. Dev hook `window.__dwarfland` gained `dinos`, `fossils`, `boneDust`, `power` (and `plotViews`).
  - **Tests**: 50 client tests pass (new: roaming target picking, top-N dinos, dex grouping, lab rows, banner/toast text, rig grounded/compact for all 12 bodies, palette determinism). `npm run typecheck -w shared -w client`, `npm test -w client`, `npm run build -w client` pass. `vite.config.ts` chunk-size warning limit raised to 1200 kB (dino data pushed the bundle to ~1.06 MB).
- Not done / untested:
  - **Not tested against the real server** (not available): the new net handlers (`selfInventory`, `playerDinos`, `fossilFound`, `dinoGained`, `shopDay`) and the actual button flows (revive, craft, buy dino, hover cards on the stall) were only type-checked and exercised through the dev previews below. State parsing assumes `players[*].dinos/fossils` are MapSchema-like (`forEach`), `shopBought` array-like, as in `shared/src/types.ts`.
  - The bone/revive effect timing assumes `DINO_GAINED` and the state patch arrive close together; a dino that appears more than 2.5 s after the player's first list is treated as "new" and pops out of the lab.
  - Roaming herds can look crowded on a plot with 20 big species; sizes were tuned by eye (`DINO_WORLD_SCALE` = 0.29 in `DinoModel.ts`). Phone/touch layout of the dex and lab (Phase 8) is only roughly handled by a narrow-screen CSS rule.
  - Art is first-pass: shapes read well and are cute, but long-neck/swimmer proportions and the horned frill would benefit from another art pass. No blink animation.
- How to try it: `npm run dev -w client` then (dev only, no login or server needed):
  - `/?dinos=all` one species per body type in a row near a ground disc far from the island; `/?dinos=every` all 264 species in a grid; `/?dinos=<body>` (e.g. `?dinos=hunter`) all species of a body type; add `&species=tyrannosaurus,pteranodon`, `&lvl=5|10` (big / shiny), `&walk=1`, `&cam=x,y,z,tx,ty,tz`.
  - `/?dinos=herd` a plot with 22 roaming dinos; `/?dinos=shop` the Dino Shop stall; `/?dinos=dex`, `/?dinos=lab`, `/?dinos=hud` the Dino-dex, Fossil Lab panel and HUD with fake data.
  - Headless screenshots: Playwright with `--use-gl=angle --use-angle=swiftshader` works (used for all of the above).
- Proposed shared changes: none required. Optional: a `DINO_ROAM_SIZE` or per-species display scale if the coordinator wants dino sizes tuned from `shared` rather than the client constant; and a `S2C.FOSSIL_FOUND` field for the rock index so the bone could pop from the exact rock (the client currently uses the last mined rock).
- New dependencies (and why): none. (Uses three's `RoundedBoxGeometry` and `BufferGeometryUtils.mergeGeometries` from `three/addons`.)
