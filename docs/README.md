# Werewolf: Lies by Firelight documentation

## Play and operate

- [Player guide](GODOT_GAME.md) covers roles, custom sets, conversation, the campaign and online play.
- [Run from source](GODOT_GAME.md#run-from-source) covers Godot setup, exports and packaging.
- [Operating a shared host](GODOT_GAME.md#operating-a-shared-host) covers the local operator dashboard and server options.
- [Deploy and upgrade a beta server](../apps/village/beta/Deploy.md) covers the release bundle, persistent data, gateway and rollback.

## Architecture

The [Godot project](../apps/godot/project.godot) builds the native and Web clients. Native solo and nearby rooms use GDScript. The [village authority](../apps/village/room.mjs) runs the TypeScript rules for browser solo and dedicated games. Each room manages its own phases. The [account service](../apps/api/src/users/traveler.controller.ts) handles cloud saves, custom set revisions and ranked passes.

The [preparation script](../apps/village/prepare.mjs) builds the server and browser bundles, then generates the offline catalog and local copies of the role images. Author portraits in [assets/portraits](../assets/portraits/) using the lowercase role ID and a PNG extension. Each catalog role needs exactly one file. Keep original audio, Godot import settings, scripts, shaders and resource UIDs under version control. Git ignores generated art, export staging and editor caches.

## Design and performance

- [Interface and style](HEARTH_AND_HOWL.md) documents the interface, character models and typography.
- [HUD review](artwork/hud-review.html) and [world map](artwork/world-map.png) show the game interface.
- [Village performance](GAME_PERFORMANCE.md) includes the benchmark commands and historical measurements.

## Verification records

- [2,000-player playtest report](playtests/2026-12-16-2000-bots/index.html)
- [Bot match results](testing/bot-matches.md)
- [Ranked accounts](testing/ranked-accounts.md) and [ranked retest](testing/ranked-v2.md)

Use the [workspace commands](../README.md#check-and-package) for current results. The reports describe the builds tested on their recorded dates. Run integration checks only on fresh disposable databases and Compose projects.
