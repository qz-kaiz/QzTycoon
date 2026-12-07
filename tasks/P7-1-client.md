# P7-1 (client): sound and music, loading and menus, tutorial hints

**Branch:** `client/p7-feel` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Phase 7 ("Polish and balance"), first half on the client. The plan asks for "sound effects and music
per island, effects pass, loading and menus, tutorial hints for new players". This wave does sound,
music, loading, menus/settings and the tutorial. The effects pass, the performance pass and the
bundle split come in the next wave, so leave them alone for now.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` (every phase section and the playtest recipe) and the reports at
  the bottom of `tasks/P6-1-client.md`, `tasks/P6-1b-client.md` and `tasks/P6-2-client.md`.
- Look and feel from the design doc: chunky, rounded, cute cartoon shapes, warm colours, glowing
  lava. Islands: Volcano = dark rock and orange lava, Jungle = deep greens with amber glow, Swamp =
  murky teal with glowing wisps. Players are Kaiz and friends on desktop browsers.
- There is no audio in the game yet. There is a sign-in/Play menu (`ui/Menu.tsx`), a goal line in
  the HUD (`nextGoal`, "Walk up to a free plot and claim it"), an edge arrow that points at
  off-screen things (`edgeArrow` in `main.ts`), and the dev hook `window.__dwarfland`.
- No shared changes are planned; propose any in your report. No new npm dependencies without a
  reason in the report; prefer WebAudio synthesis over audio files (nothing to license, tiny
  bundle). If you do add sound files, they must be made by you (generated), small, and committed.

## What to build
1. **Sound effects** (`client/src/audio/`, a small engine on WebAudio):
   - Synthesised SFX for: pickaxe hit (pitch by ore tier), rock break, ore picked up, backpack full,
     deposit at the furnace, vault collect and auto-collect (coins), buying an upgrade, can't afford
     (soft buzz), fossil found, fossil set revived into a dino (a little fanfare), dino gained or
     tamed, your hit landing, getting hit, knocked out, respawn, a dino stolen from you / by you,
     lava bomb throw and explosion, portal or cave enter, boat sailing, eruption warning horn, a low
     rumble while the crater is open, nearby lava drops (rate-limited), UI open/close/click, party
     invite ping, a soft chat ping.
   - World sounds from other players and mobs are quieter with distance and panned left/right from
     the camera. Cap simultaneous voices (about 24) and rate-limit repeats so a busy mine doesn't
     turn into noise.
2. **Music per island** (procedural loops, no files): Volcano Island (warm, mid-tempo, drums, bass,
   pentatonic lead), Jungle (marimba/kalimba plucks, light hand percussion), Swamp (slow, murky pads,
   soft plucks), the mines (a darker ambient drone with sparse percussion, coloured per island), and
   the Crater Depths during an eruption (tense, faster percussion). Crossfade about 2 s on region
   change and duck the music briefly under big moments (revive fanfare, eruption horn). Keep them
   pleasant on repeat: gentle volume, slow variation (seeded so it is the same for everyone), no
   harsh high frequencies.
3. **Audio start and volume:** audio starts on the first user gesture (the Play click) because
   browsers block autoplay. Master, Music and Effects sliders plus a mute toggle (key N and a speaker
   button on the HUD), saved in localStorage. Defaults: music 40%, effects 70%. Pause audio when the
   tab is hidden.
4. **Loading:** after Play, show a loading card ("Stoking the forge...") with real progress (dwarf
   model, first room state) until the first frame is ready, instead of a frozen or empty screen. If
   the server is waking up (Render free tier sleeps), say so ("Waking the server, this can take a
   minute") using the status the net client already has.
5. **Menus and settings:**
   - Title screen polish in `Menu.tsx`: game name "Dwarfland", a short tagline, keep the existing
     sign-in flow and buttons working exactly as now.
   - A gear button on the HUD and Esc (when no panel, card, aim or chat is open) open a game menu:
     Resume, Settings, Controls, Log out. The world keeps running (it's multiplayer); say so in a
     small line.
   - Settings: the three volume sliders and mute; graphics quality Low/Medium/High (pixel-ratio cap
     1 / 1.5 / 2, shadows off / on / on with a larger map, effects density for particles and lava
     rain); camera sensitivity; show FPS. Saved in localStorage and applied live.
   - Controls: every key and mouse action (WASD, Space, drag, scroll, click and hold, E, 1-3, G, R,
     K, B, H, P, M, L, N, Enter, Esc). Shorten the long controls line under the HUD to the basics
     plus "Esc: menu and controls".
6. **Tutorial hints for new players:** a short guided chain shown as the goal line (and the edge
   arrow pointing at the target when it is off screen), each step completed from real game state,
   never by a timer:
   claim a plot → mine a rock (click and hold) → bring the ore to the furnace → collect the vault →
   buy your first upgrade → buy a dropper (automation) → find a fossil → revive a dino at the Fossil
   Lab → put dinos in your squad (K) → enter the Volcano Mine → reach 1,500 power → take the boat to
   Jungle Isle.
   Returning players who already got further skip the steps they've done (derive from state, e.g.
   owning a dropper skips the first five). A "Hide tips" option in the menu turns it off. After the
   last step the goal line goes back to today's `nextGoal`. Text short and friendly.
7. **Small HUD fixes:** wild-dino name tags (`WildTags`, z-index 4) should never draw over the HUD
   columns or panels (check the left column and the minimap); the crack's ENTER button is too
   bright when hovered during an eruption (tone it down to match other hover buttons).
8. **Dev hook and previews:** `window.__dwarfland.audio` (`{ started, muted, music: <track id or
   ''>, volumes }`), `window.__dwarfland.tutorial` (`{ step, text, done }`), `settings`; previews
   `?panel=menu`, `?panel=settings`, `?panel=controls`, `?preview=loading`, `?preview=tutorial&step=<n>`,
   and `?preview=music&track=<id>` (plays one track with a tiny on-screen player so a human can
   listen to every track and effect: a "sound board" listing every SFX with a play button).

## Acceptance criteria
- `npm run typecheck -w client`, `npm test -w client` and `npm run build -w client` pass.
- Unit tests for the pure parts: tutorial step resolution from state (fresh player, mid-way,
  returning player skips), settings load/save with bad localStorage values, volume maths, voice
  limiting/rate limiting, music track choice per region and eruption phase.
- Headless check against the playtest server: Play starts audio (the hook says `started`), the
  music track follows region changes (surface → mine → crater during a forced eruption → Jungle),
  settings persist across a reload, the tutorial advances through at least the first five steps
  with real actions, Esc opens and closes the menu without breaking chat or panels. No console
  errors. Headless Chrome can't hear, so also render a short offline sample of each music track
  (OfflineAudioContext) and check it's not silent and not clipping; say so in the report.
- Screenshots (1280x720) of the title screen, loading card, game menu, settings, controls and two
  tutorial steps in `/mnt/project-files/phase7/` (network mount: use a trailing slash on the folder
  path, don't search the whole folder).

## Report
Append "Report (client-dev)" to this file: done items, tests before/after, screenshots, untested
parts, proposed shared changes, new dependencies. Commit often in your worktree (usage limits may
cut you off), don't push.

## Report (client-dev)
- Done:
  - **Sound** (`client/src/audio/`, no new dependency, no audio files): WebAudio engine (`engine.ts`), 30 synthesised effects (`sfx.ts`: every item in the brief, pitch of the pickaxe hit follows the ore's pickaxe tier), pure maths (`mix.ts`: slider curve, distance gain and left/right pan from the camera, voice cap of 24 with priority, per-sound rate limit, seeded random). Other players' and mobs' sounds are quieter with distance and panned; mine are not. Eruption horn also ducks the music, the revive fanfare ducks it too; a looped low rumble follows the eruption phase and region (`rumbleLevel`); lava drops are rate-limited.
  - **Music** (`music.ts`, `tracks.ts`): 7 procedural tracks (Volcano, Jungle, Swamp, three mines, Crater Depths during an eruption), crossfade 2 s, soft lowpassed bus with a gentle echo, seeded per bar and aligned to the wall clock so everyone hears the same tune. `trackFor(region, phase)` picks the track.
  - **Audio start/volume**: starts on the first gesture (and at Play); Master/Music/Effects sliders + mute (N key and speaker button), saved in localStorage; defaults music 40 %, effects 70 %; the AudioContext is suspended while the tab is hidden.
  - **Loading card** ("Stoking the forge..."): real progress from four facts (dwarf model, connected, first spawn, first stats + inventory), minimum 0.7 s, says "Waking the server, this can take a minute" while the net status is `waking`.
  - **Menus**: title screen with tagline; gear + speaker buttons on the HUD (bottom right); Esc (nothing else open) opens Resume / Settings / Controls / Log out with the "world keeps running" line; Settings: three sliders, mute, quality Low/Medium/High (pixel ratio cap 1/1.5/2, shadows off/on/bigger map, particle and lava-splash density), camera speed, FPS counter, Hide tips; Controls lists every key. All saved and applied live (`logic/settings.ts`). The long HUD hint is now "WASD move, Space jump, drag to look. Click and hold to mine or fight. Esc: menu and controls."
  - **Tutorial** (`logic/tutorial.ts`): the 12 steps from the brief, each completed from real state (the first five derive from owning anything, so a returning player skips them; a few moment-only facts such as "deposited" are kept for the session). Shown as a green tip in place of the next-island goal line (back to `nextGoal` after the last step), with the edge arrow pointing at free plot / nearest rock / furnace / vault / conveyor / Fossil Lab / cave / dock. "Hide tips" in the tip and in Settings.
  - **HUD fixes**: wild-dino name tags now live in their own layer under the HUD (`#hud` is a stacking context of its own, which is why the old z-index 4 never worked), so they never draw over the left column, minimap or panels. The crack's ENTER button uses a new `toneDown` option on `HoverButton` (calmer rim and face glow, hovered or not). I did not visually check this one against the real eruption, only the code path.
  - **Dev hook / previews**: `__dwarfland.audio` (`started, muted, music, volumes`, plus `state, last, played`), `tutorial` (`step, id, text, done`), `settings`, `menu`, `loading`, `openMenu(view)`; previews `?panel=menu|settings|controls`, `?preview=loading[&frac=0.6&waking=1]`, `?preview=tutorial&step=<0-11>`, `?preview=music[&track=<id>]` (sound board: every track, every effect with a play button, and an "offline render check" button).
- Tests before/after: client 183 -> 184 unit tests in 13 files (before this wave: 10 files; new: `logic/settings.test.ts`, `logic/tutorial.test.ts`, `audio/mix.test.ts` covering settings with bad localStorage, tutorial fresh/mid-way/returning, volume maths, voice cap and rate limit, spatial gain/pan, track choice per region and eruption, rumble). Note the 183 figure already included these three files when I first ran it, so "before" for the old suite was lower; typecheck, tests and build all pass.
- Headless check (playtest server + Vite, Chromium with swiftshader, fresh generic account): Play started audio (`started: true, state: running`); loading card gone before the tutorial began; tutorial went claim -> mine -> furnace -> vault -> upgrade -> dropper with real actions (claim, mine, deposit, collect, buy), then fossil/revive/squad/cave/boat from `/grant`; music followed surface `volcano` -> `volcano_mine` -> `crater` (forced eruption) -> `jungle`; Esc opens and closes the menu, Esc closes chat and a panel without opening it; slider + quality change saved and still applied after reload; N muted. No console errors. Sound-effect counters (`audio.played`) showed rock_break, ore_pickup, deposit, coins, buy, ui_open/close/click, portal, horn firing.
- Offline render (OfflineAudioContext in headless Chrome, 48 s each, mono 22 kHz, before the master slider and compressor): all 7 tracks are non-silent and do not clip. peak/rms: volcano 0.56/0.057, jungle 0.39/0.053, swamp 0.45/0.071, volcano_mine 0.24/0.039, jungle_mine 0.24/0.041, swamp_mine 0.23/0.035, crater 0.72/0.066 (the last quarter is as loud as the whole, so no fade-out). All 30 effects also render non-silent; bomb_boom peaked 0.96, so I lowered it (not re-measured). Headless Chrome cannot hear, so nobody has listened to any of it: **Kaiz should open `?preview=music` and listen**, and expect to adjust volumes, tempo and tune.
- Screenshots in `/mnt/project-files/phase7/`: `title.png`, `loading.png` (preview), `menu.png`, `settings.png`, `controls.png`, `tutorial-step1.png`, `tutorial-step6.png` (previews), plus live ones `tutorial-live-mine.png` (with the edge arrow "Free plot"/"Rock"), `tutorial-live-dropper.png`, `crater-eruption.png`, `soundboard.png`, `loading-live.png` (taken after loading had already finished, so it shows the game).
- Not done / untested:
  - Nothing was listened to (see above). Pickaxe tink for my own swings uses the swing impact; my headless run mined with `net.mine`, so the `pick_hit` sound itself was not exercised in the browser (it renders offline fine).
  - Tab-hidden pause is wired (`visibilitychange` suspends and resumes the context) but not exercised.
  - Touch/phone layout is untouched (Phase 8). The gear/speaker buttons sit bottom right; party-invite popups moved up to `bottom: 84px` to clear them.
  - Low/Medium/High effects are applied (pixel ratio, sun shadow on/off and map size, `Fx.density`, `EruptionFx.density`) but I only verified the setting persists, not the frame-rate difference. Lava rocks and their push still happen at every density; only splash effects and scorch marks thin out.
  - The ENTER button tone-down and the wild-tag layer were not compared before/after in a live eruption with wild dinos on screen (the settings preview does show a tag now going under the HUD and the menu).
  - The effects pass, performance pass and bundle split were left alone as briefed. Bundle is about the same size (the audio code is small).
- How to try it: `npm run dev`, then `/?preview=music` (sound board, press Start audio first), `/?panel=menu`, `?panel=settings`, `?panel=controls`, `?preview=loading`, `?preview=tutorial&step=5`. In a real game press Esc, N, and use the gear.
- Proposed shared changes: none needed. Optional: a server-side "tutorial done" flag in the save would let the tutorial skip steps for returning players with no moment-only facts (today it is derived from owned upgrades, dinos, squad, islands, so it works without it).
- New dependencies (and why): none (WebAudio synthesis; Howler.js is not used).
