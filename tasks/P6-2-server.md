# P6-2 (server): parties and leaderboards

**Branch:** `server/p6-social` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Second half of Phase 6. Friends can form a party of up to 4: no friendly fire, shared credit for
monster and wild-dino kills, and boat trips together (the minimap is client-only). Three
leaderboards (Total Power, Richest, Species Found), each all-time and weekly, with your own rank.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, and the report at the bottom of `tasks/P6-1-server.md` (you
  built wave 1: saves v5 already track `power`, `earned`, `bestNetWorth`, `found` and the `week`
  baseline). Design doc section "Friends, Dino-dex and leaderboards".
- **Shared contract (already written, don't edit `shared/`; propose changes in your report):**
  - `social.ts`: `PARTY_MAX` 4, `PARTY_INVITE_MS` 60 s, `PARTY_SHARE_RANGE` 40, `splitCash`;
    `LeaderboardId` / `LeaderboardPeriod` (+ `isLeaderboardId`, `isLeaderboardPeriod`),
    `LEADERBOARD_SIZE` 50, `LEADERBOARD_CACHE_MS` 30 s, `weekKey`, `PlayerStats`, `WeekBaseline`,
    `leaderboardScore(board, period, stats, week, currentWeek)`, `LeaderboardEntry`, `rankRows`
    (best first, ties share a rank, zeros left out).
  - Messages: C2S `PARTY_INVITE {target}`, `PARTY_RESPOND {from, accept}`, `PARTY_LEAVE`,
    `LEADERBOARD {board, period}`; S2C `PARTY_INVITE {from, name, expiresInMs}`, `LEADERBOARD {board,
    period, week, entries, me}`; notices `party_invite_sent`, `party_invite_failed`, `party_full`,
    `party_joined`, `party_left`, `party_declined`, `party_expired`, `attack_party`, `party_sailed`
    (you gave them placeholder texts in wave 1: write real ones).
  - State: player `party` (string, '' = none; members share one id). Already in your schema as ''.

## What to build
1. **Parties** (keep the rules in a pure, tested module, e.g. `systems/parties.ts`):
   - `PARTY_INVITE {target}`: target is another connected player in this room; not already in your
     party (ignore), not in another party (`party_invite_failed`, "Brokk is already in a party."); your
     party not full (`party_full`). One live invite per (inviter, target); re-inviting refreshes it; at
     most one invite per second per inviter. Send `S2C.PARTY_INVITE {from, name, expiresInMs}` to the
     target and notice `party_invite_sent` ("Invite sent to Brokk.") to the inviter.
   - `PARTY_RESPOND {from, accept}`: needs a live invite from `from` (else `party_expired`). Decline →
     `party_declined` to the inviter ("Brokk said no thanks."). Accept → join the inviter's party, or
     create one (id like `p1`, unique per room) for both; full → `party_full` to both. Notice
     `party_joined` to every member ("Brokk joined the party."). Accepting drops the accepter's other
     invites.
   - `PARTY_LEAVE`, and leaving the room (onLeave, including a REPLACED connection), leave the party:
     `party_left` to those who stay ("Brokk left the party.") and to the leaver ("You left the
     party."). A party left with one member disbands (its last member's `party` = '').
   - Invites from or to a player who left are dropped.
2. **No friendly fire:** players in the same (non-empty) party never hurt each other: `ATTACK` is
   refused with `attack_party` ("You can't hurt your party."), lava bombs skip them, squad dinos never
   target them, so no knockouts, ore loss or dino theft between members. Put the check where
   `canHitPlayer` decides today so every path shares it.
3. **Shared kill credit:**
   - A monster kill pays its cash split with `splitCash(cash, n)` among the killer's party members who
     are in the same region, within `PARTY_SHARE_RANGE` of the mob and not knocked out (the killer
     always counts); each gets `MOB_LOOT` with their share and it counts toward their `earned`.
     Each of them rolls the mob's fossil chance separately (`FOSSIL_FOUND` to each finder). A solo
     player is a party of one (unchanged behaviour).
   - A beaten wild dino: pool `damageBy` by party (a solo player is their own pool) and pick the pool
     with the most damage (a tie goes to the pool of the last hitter). Every member of that pool who
     is in the region, within `PARTY_SHARE_RANGE` and not knocked out tames a copy (`applyTame` each:
     dust when maxed, `found` grows, the Dino-dex notice). The pool's top individual damager gets
     `DINO_GAINED` with `wild` (the client turns the wild model into their dino); the others get it
     without `wild`.
4. **Boat together:** when a party member's `TRAVEL` succeeds, every other member standing within
   `DOCK_RANGE` of the same dock (same surface region, not knocked out) who could sail there without
   buying a ticket (`travelCheck` OK and `willUnlock` false) sails too (`placePlayer(..., 'boat')`),
   notice `party_sailed` ("You sailed with Brokk."). Members who would need a ticket stay put.
5. **Leaderboards:**
   - `AccountStore` gets a method returning every account's board inputs, e.g.
     `leaderboardRows(): Promise<{ accountId, name, stats: PlayerStats, week: WeekBaseline }[]>`
     (MemoryStore: from its saves and accounts; PgStore: one query over `dwarfland.saves` joined to
     the accounts table, reading `power`, `bestNetWorth`, `earned`, `jsonb_array_length(found)` and
     `week` from the save JSON with safe casts; don't load whole save blobs if you can avoid it).
   - `C2S.LEADERBOARD {board, period}` (validate; at most 1 request per second per player):
     scores = `leaderboardScore(board, period, stats, week, weekKey(now))`, ranked with `rankRows`,
     cached per process (shared across rooms) per (board, period) for `LEADERBOARD_CACHE_MS`.
     Reply `S2C.LEADERBOARD {board, period, week, entries: top LEADERBOARD_SIZE (rank, name, value),
     me}` where `me` is the requester's row (rank from the full ranked list) or null. Players online
     right now are saved every 30 s, so a board is at most about a minute behind: fine.
   - If the store fails: reply with empty entries and `me` null, log once (never the data).
6. **Notice texts** for the party codes.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass (wait for socket messages
  with the polling helpers, never fixed sleeps for positive checks).
- Unit tests: party module (invite, accept, decline, expire, full, leave, disband, re-invite refresh,
  rate limit); pooled tamer choice; cash split; leaderboard scoring/ranking/caching with MemoryStore,
  weekly vs all-time, `me` outside the top, ties.
- Room tests: two players form a party, can't hurt each other in a mine (attack and bomb), share a
  slime's cash, both tame a beaten wild dino, sail together (and a third player without the ticket
  stays); a leave disbands a party of two; a disconnect leaves the party; `LEADERBOARD` answers with
  ranks and the requester's own row.
- Postgres query: can't be run from here; keep it simple and covered by a unit test of how rows are
  mapped, and say so in the report.

## Report
Append "Report (server-dev)" to this file. Commit often (usage limits may cut you off), don't push.

## Report (server-dev)
- Done: all six items.
  - `systems/parties.ts` (pure): `PartyBook` (invites with 60 s expiry, 1 invite/s per inviter, refresh on re-invite, accept/decline/full/busy, leave, disband at one member, removal on room exit, unique `pN` ids) plus `poolDamage` / `tamingPool` (pooled wild-dino credit, tie to the last hitter's pool, top individual damager).
  - `systems/combat.ts`: `canHitPlayer` takes an optional `party` on each side and returns `attack_party` for the same non-empty party. Attacks, lava bombs and squad dinos all pass through it (`combatant()` now carries `party`).
  - `IslandRoom.ts` (wiring only): `PARTY_INVITE`, `PARTY_RESPOND`, `PARTY_LEAVE`, `LEADERBOARD` handlers; `removePlayer` (leave, onLeave, REPLACED) leaves the party; real notice texts; `mobKilled` splits cash with `splitCash` among members in region, within `PARTY_SHARE_RANGE`, not KO'd (killer always), with separate fossil rolls and a `MOB_LOOT` each; `wildTamed` picks the winning pool, every member nearby tames a copy via `tameFor`, top damager's `DINO_GAINED` carries `wild`; `sailPartyAlong` after a successful `TRAVEL`.
  - `systems/leaderboards.ts`: `rankBoard`, `boardMessage`, `LeaderboardCache` (one store read per 30 s shared across boards and concurrent requests, one cache per store via WeakMap so all rooms share it, failure answers empty, logs once and never logs data), `mapLeaderboardRow`.
  - `AccountStore.leaderboardRows()`: `MemoryStore` (from saves + accounts, raw JSON fields) and `PgStore` (single query over `dwarfland.saves` join `dwarfland.accounts`, reading only the needed JSON fields with `jsonb_typeof` guards).
- Tests: 213 before -> 248 now (+35; 22 files). New: `systems/parties.test.ts` (18: invite/accept/decline/expire/full/busy/refresh/rate limit/leave/disband/pooling/ties/no-friendly-fire), `systems/leaderboards.test.ts` (9: scoring, ranking, ties, `me` outside top, cache window, concurrency, store failure, Postgres row mapping), `rooms/IslandRoom.social.test.ts` (8 room tests: full invite flow with garbage payloads, party_full, disconnect disbands, no attack/bomb on a member while a non-member is hit, slime cash split + separate fossils with a far member excluded, both tame a wild dino with `wild` only for the top damager, sail together with a ticketless member and an outsider staying, leaderboard answers with ranks/`me`/bad payloads/rate limit). Ran the social file 3 times in a row: stable. `npm run typecheck -w shared -w server` and `npm test -w server` pass; dev server starts.
- Not done / untested: the Postgres leaderboard query is not run against a real database (only its row mapping is unit-tested). Invite expiry only matters at respond time (no expiry notice is pushed when it lapses); an expired invite is swept on a tick-free basis (`PartyBook.sweep` exists but the room does not call it; stale invites are cleared on respond, re-invite or player exit, so the map stays tiny). Accepting while already in a different party gives `party_invite_failed` ("Leave your party first."). A wild-dino tamer who is the top damager always gets a copy even if KO'd or far (so solo behaviour is unchanged); other members need to be nearby. Party membership is per room and not saved. Weekly boards show 0-score players as not listed, so a player who has not played this week has no `me` row.
- How to try it: `npm test -w server`; manually, join two clients, send `partyInvite {target: <sessionId>}`, answer with `partyRespond {from, accept:true}`, then `leaderboard {board:'power', period:'all'}`.
- Proposed shared changes: none required. Nice to have: a `NOTICE_TEXT` table shared with the client so wording matches (the party texts use names and are set server-side via `NoticeMessage.text`); `PartyInvitedMessage` could carry the inviter's party size.
- New dependencies: none.
- New env vars: none.
