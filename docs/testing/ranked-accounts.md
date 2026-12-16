# Account and ranked play test · 15 December 2026

**2,000 unique accounts completed registration, login and three Ranked Classic games each.** All 6,000 rating updates matched the results. The host retained the standings after both restarts.

[Final standings for all 2,000 bots](ranked-players.csv) · [6,000 player results](ranked-results.csv) · [Test runner](../../apps/village/bot_accounts.mjs)

## What passed

| Check                                                              | Verified |
| ------------------------------------------------------------------ | -------: |
| Unique registrations and database rows                             |    2,000 |
| Logins after recreating the NestJS application                     |    2,000 |
| HTTP profile reads matching player identity                        |    4,000 |
| Duplicate registration requests rejected with HTTP 409             |   2 of 2 |
| Ranked passes issued over HTTP and accepted over WebSocket         |    6,000 |
| Completed six-seat games                                           |    1,000 |
| Correct individual point changes and running totals                |    6,000 |
| Saved standings and public top 50 compared with calculated results | 12 of 12 |

The API rejected a repeated email and a repeated username separately. Every login returned the same profile ID, username and email as registration. The host restarted after games 500 and 1,000. The runner compared the host’s saved records and public leaderboard every 100 games and after each restart. A separate review of the CSV verified six unique players per game, three results per player, the winning team size, every rating transition and all final standings.

The headless Godot client also completed registration, login, ranked admission, private save, automatic save, concurrent save conflict handling, restore and sign-out in a separate disposable environment. All 59 targeted API tests and 74 village tests passed. The shared bot player also completed 32 additional Web, hosted and anonymous matchmaking games. Pilot and regression checks are excluded from the totals.

## Ranking findings

| Wins in three games | Final points | Players |
| ------------------: | -----------: | ------: |
|                   3 |        1,048 |     219 |
|                   2 |        1,016 |     719 |
|                   1 |          984 |     765 |
|                   0 |          952 |     297 |

**The top 50 hid 169 players tied for first.** The host orders equal ratings by wins, then username. All 219 unbeaten accounts had the same rating and win count. Alphabetical order determined which 50 were visible. Consider showing a shared rank and each signed-in player’s own standing. The standings CSV reports the full sort order. Only the first 50 rows were visible on the public board.

**The average rating fell from 1,000 to 997.76.** Each player gained 16 for a win or lost 16 for a loss. A six-seat Classic game has one wolf and five villagers, so a wolf win removes 64 points across the room and a village win adds 64. Wolves won 535 matches and the village won 465. The resulting total change of −4,480 points matches that rule. The clients picked random legal actions, so this sample cannot establish long-term balance for human players. The ranking rules were left unchanged.

## Test boundaries

The test ran locally with disposable PostgreSQL 16 and Redis 7 containers, real NestJS modules, Prisma migrations, and the game’s WebSocket host. The account batches used up to 16 operations in parallel. Twelve accounts used the full HTTP registration and login routes. The other 1,988 used the same controllers in-process, including input validation, password hashing, storage and login checks. The HTTP sign-in quota remained unchanged. Every account used HTTP for profile reads and ranked passes. Games ran one room at a time with six connected clients. This run does not establish capacity for 2,000 simultaneous connections or public internet traffic.

Elapsed batch times were 29.72 seconds for registration, 26.26 seconds for login and 54.74 seconds for ranked play. Account times include profile reads. Ranked time includes queueing, rating checks and host restarts. No real player accounts or production standings were used.

## Rerun

Run from the workspace root with dependencies installed, shared packages built, Prisma client generated, Docker running and the local images `postgres:16-alpine` and `redis:7-alpine` available.

```powershell
pnpm.cmd --filter @warewolf-party/api build
$env:UV_THREADPOOL_SIZE = '16'
node apps/village/bot_accounts.mjs
node apps/village/bot_accounts.mjs --godot .superpowers/godot451/Godot_v4.5.1-stable_win64_console.exe
```

Use `--smoke` for a 20-player pilot. The optional Godot check uses ports 19782 and 19786 and accepts the local Godot executable path. Each run prints its own folder under `.superpowers/matches`. The main run writes the result log, host community file and summary there. Deals vary on each run.
