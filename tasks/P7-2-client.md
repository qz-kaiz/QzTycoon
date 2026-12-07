# P7-2 (client): effects pass, performance with a full server, bundle split

**Branch:** `client/p7-polish` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Second half of Phase 7 on the client. The plan asks for an "effects pass" and a "performance check
with many dinos and players on screen". The design doc names the moments that should feel great:
"a fossil set clicking together into a living dino, coins flying into a hover button, a dropper's
first ore block, the eruption warning, and a stolen dino teleporting away in a puff." Also split the
bundle so the first load is lighter, and fix a few small things from the last playtest.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` (every phase section, especially "Phase 7 status") and your
  report at the bottom of `tasks/P7-1-client.md`. Existing effects: `world/Fx.ts`, `world/BoneFx.ts`,
  `world/WeaponFx.ts`, `world/eruptionFx.ts`, the coin fly-in in `ui/Hud.tsx` (`.coinFx`), the audio
  in `client/src/audio/` (hook new moments to sounds that already exist; add a sound only if a
  moment has none). Quality settings (Low/Medium/High, effects density) are in your P7-1 work: new
  effects must respect them.
- A full server is 8 players. Each plot shows up to `PLOT_ROAM_MAX` roaming dinos (client-side,
  `world/PlotDinos.ts`); dino geometry is cached per species (`entities/dino/DinoModel.ts`). Squads
  follow players in mines, mobs and wild dinos live in their regions.
- No shared changes are planned; propose any in your report. No new dependencies without a reason.

## What to build
1. **The five moments:**
   - **Revive:** at the Fossil Lab the pieces fly together into a skeleton outline, snap with a
     flash and a shock ring, then the dino pops out with confetti in its rarity colour (bigger and
     longer for Legendary/Mythic), with the fanfare that exists.
   - **Buying:** coins fly from the cash counter into the hover button you bought, the button
     squashes and pops, the new machine appears with a little build-up (scale from 0 with an
     overshoot, a dust puff).
   - **First ore of a new dropper:** when a dropper you just bought drops its first block, a
     sparkle burst and a floating "+1 Copper!" style label, once per dropper.
   - **Eruption warning:** screen-edge orange glow pulsing with the countdown, ash particles
     falling on Volcano Island and in the mine, the sky tinting redder, a short camera shake on the
     warning and on opening (respect a "reduce camera shake" toggle; add it to Settings).
   - **Stolen dino:** a purple-black puff where it stood, a streak flying off toward the thief (or
     away, for the victim), and the existing banner; the thief sees the reverse (puff arriving).
2. **General polish:** hit sparks and damage numbers sized by damage, a knocked-out star swirl, a
   level-up glow ring when a duplicate levels a dino, a soft glow under rare-or-better dinos on
   plots, and footstep dust when running. Keep everything cheap (pooled particles, no per-frame
   allocations) and within the quality setting's effects density.
3. **Performance pass:**
   - Add `?preview=stress`: 8 plots, each with a full set of machines and `PLOT_ROAM_MAX` roaming
     dinos of mixed body types (including big Mythics), 8 dwarfs walking about, a squad of 5 behind
     4 of them, and a mine-style crowd of mobs, all client-side with no server.
   - Measure with `renderer.info` (draw calls, triangles, geometries, textures) and CPU time per
     frame (update + render submit) for Low/Medium/High, before and after. Headless Chrome uses
     software rendering, so judge by draw calls, triangles and CPU time rather than FPS.
   - Fix what's expensive. Ideas (measure, don't assume): share materials, merge static plot
     meshes per plot, instanced meshes for repeated decor and rocks, hide or simplify dinos beyond
     a distance, update far dinos' animations at a lower rate, limit shadow casters to nearby
     objects, cap the pixel ratio by quality, frustum-cull roaming dinos on other plots. Target at
     Medium in the stress scene: under 350 draw calls and under 8 ms CPU per frame on this machine
     (say what you got if you can't reach it). No visible change at High when nothing is far away.
4. **Bundle split:** a separate cacheable vendor chunk for three.js (Vite `manualChunks` or
   equivalent), lazy-load the dev previews/showcase code and anything not needed for the first
   frame (e.g. the sound board, rarely opened panels if it helps). Report the sizes before/after
   (gzip). Target: the entry chunk under 250 KB gzip. Remove the raised `chunkSizeWarningLimit`
   if the chunks are now small enough. Make sure the GitHub Pages build (`VITE_BASE`) still works:
   `VITE_BASE=/QzTycoon/ npm run build -w client` and check the asset URLs in `dist/index.html`.
5. **Small fixes from the playtest:**
   - On a fresh start the tutorial tip "Walk up to a free plot and claim it with its button"
     repeats the plot chip right above it ("Walk up to a free plot and claim it"); while the
     tutorial shows that step, the chip should just say "No plot yet".
   - The edge arrow's label can sit on top of the weapon bar (seen as "Free plot" over the
     weapon slots); keep the arrow clear of the bottom bar and the bottom-right buttons.
6. **Sound board on the live site:** today `?preview=music` only works in dev builds, so the owner
   can't listen to the tracks on the live page. Make that sound board (only that preview) work in
   production builds too, lazy-loaded so it adds nothing to the first load, with a link back to the
   game. It needs no server.
7. **Dev hook:** `window.__dwarfland.perf` (`{ drawCalls, triangles, cpuMs, quality }`, averaged over
   the last second) and previews for each moment: `?preview=revive&rarity=<r>`, `?preview=buyfx`,
   `?preview=firstdrop`, `?preview=eruption&phase=warning` (existing, now with the new effects),
   `?preview=stolen`.

## Acceptance criteria
- `npm run typecheck -w client`, `npm test -w client` and `npm run build -w client` pass; unit tests
  for any new pure logic (particle pools, distance LOD rules, first-drop tracking).
- The stress preview numbers before/after in the report, per quality level.
- Bundle sizes before/after in the report; the Pages-base build checked.
- Headless check against the playtest server: buy an upgrade, buy a dropper and see its first
  block, revive a dino (grant pieces with `/grant`), force an eruption warning, and have one bot
  account knock out another in a mine to steal a dino (`/grant` dinos, squads and teleports); no
  console errors. Screenshots (1280x720) of each moment and the stress scene to
  `/mnt/project-files/phase7/` (network mount: trailing slash on the folder path, don't search the
  whole folder).

## Report
Append "Report (client-dev)" to this file: done items, perf and bundle numbers before/after, tests
before/after, screenshots, untested parts, proposed shared changes, new dependencies. Commit often in
your worktree (usage limits may cut you off), don't push.

## Report (client-dev)
- Done:
  - Bundle split (item 4): `vendor-three`, `vendor-net`, lazy `SoundBoard` chunk; `chunkSizeWarningLimit` removed. Live `?preview=music` sound board works in production builds (lazy). Pages build checked: `VITE_BASE=/QzTycoon/ npm run build -w client` gives `/QzTycoon/assets/...` URLs for the entry, both vendor modulepreloads and the CSS in `dist/index.html`.
  - Performance pass (item 3): `?preview=stress[&view=plot]` (+ dev `?lod=off` for "before", `?noglow=1`), perf meter, plot static baking, frozen far dinos/dwarfs/mobs, far plot LOD, following shadow box, per-quality pixel ratio. Numbers below.
  - Five moments (item 1): revive (bones fly in, snap flash and ring, hold by rarity, then shock rings + confetti in the rarity colour, bigger waves and DOM confetti for Legendary/Mythic, small camera shake); buying (ring and dust puff at the button, coins fly-in and the machine pop-in already existed); first ore of a freshly bought dropper (sparkles, ring, "+1 Ore!" label, once per dropper, `FirstDropTracker`); eruption warning (pulsing orange screen-edge glow, red sky tint layer, falling ash on Volcano Island and its mine, camera impulses on warning/open, "Reduce camera shake" setting silences impulses and the rumble); stolen dino (purple-black puff, streak to the thief and a puff on arrival, for everyone who sees the knockout).
  - Polish (item 2): hit sparks and damage numbers scaled by damage, star swirl over a knocked-out dwarf, level-up glow ring + flash + sparkles on duplicates, soft glow disc under rare-or-better dinos (Medium/High only), footstep dust while running. All pooled (`world/MomentFx.ts`, `RingPool`) and scaled by the quality's effects density.
  - Small fixes (item 5): plot chip says "No plot yet" while the tutorial tip is up; the edge arrow is kept above the weapon bar and the bottom-right buttons (`clearArrowOfBars`, tested).
  - Dev hook (item 7): `window.__dwarfland.perf` (drawCalls, triangles, cpuMs, renderMs, quality, geometries, textures, programs); previews `?preview=revive&rarity=<r>`, `buyfx`, `firstdrop`, `stolen`, `eruption&phase=warning`.
- Perf, stress scene at 1280x720, headless software GL, averaged over a second. "Before" is the same scene with `?lod=off` (no baking, no LOD, no frozen far meshes), which is the pre-P7-2 behaviour; "after" is the default.

  | view | quality | draw calls before -> after | triangles before -> after | CPU ms before -> after |
  |---|---|---|---|---|
  | orbit (all plots in view) | Low | 6882 -> 456 | 2.57M -> 1.47M | 45.8 -> 9.2 |
  | orbit | Medium | 11443 -> 611 | 3.85M -> 2.24M | 54.1 -> 11.5 |
  | orbit | High | 11443 -> 1345 | 3.85M -> 3.44M | 73.0 -> 18.1 |
  | plot (standing at plot 1) | Low | 6004 -> 546 | 2.30M -> 1.59M | 34.8 -> 15.0 |
  | plot | Medium | 10600 -> 1062 | 3.62M -> 2.45M | 45.0 -> 15.8 |
  | plot | High | 10593 -> 2226 | 3.60M -> 3.70M | 55.8 -> 19.7 |

  The Medium target (under 350 draw calls, under 8 ms) is NOT met: 611 / 11.5 ms in the orbit view and 1062 / 15.8 ms in the plot view. What is left is mostly live dinos near the camera (about 10 meshes each, drawn again in the shadow pass; one full plot is ~126 dino meshes) plus the animated machine parts of the nearest plots. Ideas not done: fewer shadow-casting dino parts, merging a dino's rigid parts when it stands still, a lower Medium `dinoDetailDist`. Draw calls count the shadow pass. Headless CPU time includes software-GL driver work, so real hardware should be faster, but I could not verify that.
- Bundle (gzip): before one 1,305.9 kB chunk (375.0 kB gz). After: entry `index` 501.7 kB (164.9 kB gz), `vendor-three` 648.2 kB (162.7 kB gz), `vendor-net` 179.7 kB (56.1 kB gz), `SoundBoard` 1.5 kB (0.8 kB gz), CSS 47.1 kB (9.7 kB gz). Entry is under the 250 kB gz target; the first load totals ~383 kB gz because the vendor chunks are still needed (they cache across deploys).
- Tests: client 203 passing (was 201 at the start of this resume, 18 files); new tests for momentFx math, `FirstDropTracker`, `clearArrowOfBars`, pool and LOD rules. Typecheck, tests and both builds pass.
- Headless check against the playtest server (two accounts, medium quality): claimed plots, bought a conveyor then a dropper (first block fired, no console errors), forced an eruption warning (glow, tint, ash), `/grant` teleport into the Volcano Mine, hit and knocked out the other account and won its Tyrannosaurus (banner, puff, streak). Zero console errors in either page. Screenshots in `/mnt/project-files/phase7/` named `p72-*.png` (1280x720): live-buy-conveyor, live-buy-dropper, live-first-ore, live-eruption-warning, live-hit, live-stolen-thief, live-stolen-victim, stress, stress-plot, plus preview shots buyfx, firstdrop, stolen, eruption, r3 (revive).
- Not done / untested:
  - The revive moment was NOT driven against the server: `/grant` has no fossil pieces field, so I checked it through `?preview=revive` only (flash and ring visible in the screenshot; I did not capture the confetti frame or the dino popping out). The "skeleton outline" is the flying bones converging plus a snap flash and ring, not a separate outline model.
  - The live screenshots are single frames at random moments, so several do not clearly show the effect (the first-ore and stolen frames mostly show the surroundings). The victim screenshot is after the respawn.
  - Medium perf target missed (above). Real-GPU frame rate not measured. The player's footstep dust is own-player only (remote dwarfs do not kick dust).
  - Eruption glow strength was judged by eye in one screenshot; it may want tuning.
- How to try it: `npm run dev` then `?preview=revive&rarity=mythic`, `?preview=buyfx`, `?preview=firstdrop`, `?preview=stolen`, `?preview=eruption&phase=warning`, `?preview=stress[&view=plot][&lod=off]`; read `__dwarfland.perf` in the console. Production sound board: `?preview=music`.
- Proposed shared changes: a `fossils` field on the playtest `/grant` (tools, not `shared/`) would let a headless run drive the revive flow. No shared schema changes needed.
- New dependencies (and why): none.
