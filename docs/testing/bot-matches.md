# Bot match report · 15 December 2026

All **1,000 scheduled matches** reached the results screen state. No stalled game, rejected action, client disconnect, or disagreement between connected clients was recorded. The longest game reached round 13 (match 844). Two Quick Hunt issues affected the original run. Both fixes passed a separate 168-match retest and the 74-test village suite.

[Original 1,000 matches](bot-matches-1000.csv) · [Quick Hunt retest](quick-hunt-retest.csv)

## Original results

| Mode                   | Seats       |   Matches | Pack wins | Village wins | Other endings | Longest game in rounds |
| ---------------------- | ----------- | --------: | --------: | -----------: | ------------: | ---------------------: |
| Native offline         | 3–16        |       280 |       190 |           81 |             9 |                      7 |
| Web offline            | 3–16        |       120 |        58 |           56 |             6 |                     10 |
| Hosted WebSocket rooms | 3–16        |       300 |       186 |           99 |            15 |                     12 |
| Anonymous matchmaking  | 3, 6, 8, 16 |       300 |       203 |           97 |             0 |                     13 |
| **Total**              |             | **1,000** |   **637** |      **333** |        **30** |                 **13** |

Other endings comprised 11 Tanner, 10 Fool, 6 White Werewolf and 1 Lovers wins. In matches 187 and 256 everyone died, which invokes the native no-winner rule. Neither reached the stalemate limit.

Each offline mode and the hosted sample covered all 27 preset decks. In 100 hosted games a separate client controlled every seat. The other 200 mixed two or more connected clients with the game’s built-in bots. All matchmaking seats used independent WebSocket clients. The 600 network games used 4,112 client connections in total.

| Matchmaking queue | Seats | Games | Pack wins | Village wins |
| ----------------- | ----: | ----: | --------: | -----------: |
| Quick Hunt        |     3 |    75 |        56 |           19 |
| Classic           |     6 |    75 |        42 |           33 |
| Twilight          |     8 |    75 |        49 |           26 |
| Crossroads        |    16 |    75 |        56 |           19 |

The pack won **63.7%** overall and **75.4%** of Quick Hunt games (172 of 228). The scripted clients picked random legal targets from private information and did not coordinate votes or reason about evidence. Quick Hunt awards ties to the wolf. The built-in AI, deck mix and number of scripted clients varied by mode. Treat these rates as a reason to investigate balance with human play or evidence-driven bots. No win conditions or AI weights changed.

## Issues found and fixed

1. **Eliminated players appeared alive in Quick Hunt.** In 137 of 168 Web and server games the ballot eliminated someone, yet all seats were marked alive. The other 31 ballots had no elimination. The room now reads the engine’s eliminated player ID for private snapshots and the shared display. A regression test covers both an outright vote and a tie.
2. **Quick Hunt accepted track searches.** The regular menu disables tracking for Quick Hunt. When the test sent the exploration option directly, the Web and server rules allowed 80 searches in total. Both now ignore that option, as native play does. The regression test covers 3, 4 and 5 seats.

The retest covered the same 27 Web, 66 hosted and 75 matchmaking configurations with fresh deals. All 123 decisive ballots marked exactly the eliminated player dead. All 45 ties left everyone alive. The runner checked the winner against the published votes. No track searches were offered. These retests and preliminary smoke runs are excluded from the 1,000-match totals.

## Scope and reruns

The native runner uses Godot 4.5.1 headless and the solo room’s command interface. The Web runner calls the actual local JSON bridge in Node with browser event hooks stubbed. Hosted and matchmaking games use the project server on loopback and advance through normal player commands. Checks include phase progress, seating, result completeness and winner membership. Network clients compare public rosters, phases, final roles and winners. This run did not exercise rendering, physical devices, Bluetooth, public internet conditions, ranked accounts or sustained concurrent room load.

Run from the repository root with the workspace dependencies, built game packages, generated offline catalog and Godot 4.5.1 available. Set the executable path for the local installation.

```powershell
$godot = '.superpowers/godot451/Godot_v4.5.1-stable_win64_console.exe'
$dir = New-Item -ItemType Directory -Force -Path .superpowers/matches
$output = Join-Path $dir.FullName 'native.jsonl'
& $godot --headless --path apps/godot --script ../village/bot_matches.gd -- $output
node apps/village/bot_matches.mjs web
node apps/village/bot_matches.mjs hosted
node apps/village/bot_matches.mjs matched
pnpm.cmd --filter @warewolf-party/village test
```

Append `--quick` to any of the three Node commands for the Quick Hunt subset. A numeric first and last match ID instead selects a range within that mode. Each command writes its own JSON Lines file under `.superpowers/matches`. The CSVs preserve the original measurements. IDs identify scenarios. Node seeds control client choices while the server deals independently. The native seed also controls the room. Action, vote, statement and search counts cover scripted clients only. The native runner did not record survivor counts, so those cells are blank.
