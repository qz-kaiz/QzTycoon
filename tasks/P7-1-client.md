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
