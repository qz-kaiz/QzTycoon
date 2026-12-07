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
