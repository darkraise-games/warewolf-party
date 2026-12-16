# Ranked Classic retest · 15 December 2026

**All 2,000 players received the right personal standing. Each of 1,000 six-player matches preserved the total points in circulation.** The tests used fresh synthetic accounts, an isolated PostgreSQL database, Redis, a local account API, and the WebSocket game host.

[Final ranks for 2,000 players](ranked-v2-players.csv) · [All 6,000 player results](ranked-v2-results.csv) · [Earlier run](ranked-accounts.md)

## What changed

| Measure                              | Original run |            Retest |
| ------------------------------------ | -----------: | ----------------: |
| Games per player                     |            3 |                 3 |
| Wolf / village team wins             |    535 / 465 |         533 / 467 |
| Average starting rating              |        1,000 |             1,000 |
| Average ending rating                |       997.76 |             1,000 |
| Net change across the ladder         |       −4,480 |                 0 |
| Players reachable in game            |           50 | 2,000 on 40 pages |
| Signed-in personal standings checked |            — |    2,000 of 2,000 |

**Scoring.** Each losing player transfers six points to each winner. With five villagers and one wolf, each villager gains or loses 6 points while the wolf gains or loses 30. A forfeit removes that player from the winning side. If there are no eligible winners, only forfeiting players transfer points to the remaining players and nobody gets a win. With no winners and no forfeits, ratings stay unchanged. Previous ratings and records carry forward. The test checked conservation per match, so the result holds independently of how many games each team won.

**Ties.** Rank is one plus the number of eligible players with a strictly higher rating. Win count and username order rows within a tie. They do not change rank. In this run, 87 players tied at rank 41 with 1,042 points, spanning three pages. The next group shared rank 128. The game pins the signed-in player's rank, wins, games and points above the current page. New accounts get a first-game prompt. The operator dashboard shows shared ranks for the first 50 entries.

## Evidence

- Registered 2,000 distinct accounts and signed all of them in after recreating the API. All 4,000 profile reads matched. The API rejected duplicate email and username registrations.
- Checked 6,000 ranked admissions and 6,000 individual point updates. Each game had six distinct participants. An independent CSV review recomputed the point changes and running totals, then compared the 2,000 final records with the saved ladder.
- Compared the saved ladder and every available public page at 12 checkpoints, including after host restarts at games 500 and 1,000. All 432 page responses matched. After the last restart, each account requested its own standing from page one.
- The game checks exercised paginated standings and shared ranks in English, Vietnamese and Spanish. A separate Godot client verified new-account standings, queue admission, registration, login, save, restore and sign-out. All 76 village tests passed, including forfeits, draws, existing ratings, ties across page boundaries and restoration of a hidden player.

## Scope and repeatability

Twelve accounts went through both full HTTP authentication routes. The other 1,988 used the same registration and login controllers in-process with real password hashing and database writes. All bots used HTTP for profiles and ranked passes. Batches used up to 16 account operations at once, then played one room at a time. These results cover correctness and persistence. They do not establish 2,000 simultaneous connections, internet latency or balance for human players. The lone wolf has greater point swings, which makes short-term standings more sensitive to which roles a player draws.

Follow the [runner setup and commands](ranked-accounts.md#rerun). Each run writes to a fresh directory under `.superpowers/matches`. Run `pnpm.cmd game:check` for the game and localized interface tests. The deals vary between runs.
