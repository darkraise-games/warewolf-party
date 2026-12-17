# Werewolf: Lies by Firelight

*Gather around. Trust no one.*

A social deduction game for Windows, Web and Android. Follow a trail of stolen testimony across 30 villages in a six-act campaign, host a nearby party or join an online match. The game supports English, Spanish and Vietnamese.

[Player guide](docs/GODOT_GAME.md) · [Development and testing](docs/README.md) · [Server deployment](apps/village/beta/Deploy.md)

## Run from source

Install Git LFS before cloning. Use Node.js 22.18 or newer, pnpm 10.28.2 and the standard Godot 4.5.1 editor. Set `GODOT_BIN` if the editor is outside your PATH. On Windows, PowerShell users can substitute `pnpm.cmd` for `pnpm`.

```sh
git lfs pull
pnpm install --frozen-lockfile
pnpm game
```

The first launch builds the shared rules and village host, prepares the role portraits and world atlas, generates the offline game catalog, and imports Godot resources. Run it once before opening `apps/godot/project.godot` in the editor.

## Play in a browser

Install the matching Godot Web export templates and start Docker. From the repository root run

```sh
pnpm game:export Web
docker compose up -d --build --wait
```

Open [the local game](http://127.0.0.1:17971). The development gateway serves WebSockets and account requests on the same origin. PostgreSQL stores accounts, saved game sets and traveler progress. Redis supports the account service. Set a private `VILLAGE_RANK_KEY` in your local root `.env` to enable ranked entry. Guest play works without it.

Use `docker compose stop` to stop the local stack while preserving player data. Re-export Web after changing the game and restart the village service after rebuilding the server bundle. For a standalone guest server without Docker, run `pnpm game:host` after the Web export.

## Repository map

| Path | Responsibility |
| --- | --- |
| [apps/godot](apps/godot/) | Game scenes, controls, 3D travelers, village soundtracks, localization, native solo and nearby play |
| [apps/village](apps/village/) | Online rooms, browser solo rules, bots, matchmaking, voice relay, dashboard, exports and packaging |
| [apps/api](apps/api/) | Account API, authentication, cloud saves, custom sets, ranked entry and database migrations |
| [packages/game-engine](packages/game-engine/) | Session state, role actions, voting and win conditions |
| [packages/shared](packages/shared/) | Catalog, schemas, validation and saved session compatibility |
| [assets/portraits](assets/portraits/) | Role card illustrations indexed by role ID |

## Check and package

```sh
pnpm --filter @warewolf-party/api exec prisma generate
pnpm exec turbo run lint type-check test --no-daemon --concurrency=2
pnpm game:verify
```

See the [build guide](docs/GODOT_GAME.md#run-from-source) for native toolchains and delivery locations. A Windows release build uses

```sh
pnpm.cmd game:export Windows Web Android
python apps/village/archive.py
```

Every push or merge to `main` that passes CI builds the two Linux server images, pushes them to Docker Hub as `darkraise/warewolf-party-village` and `darkraise/warewolf-party-accounts`, tests a digest-pinned Compose bundle as a fresh host and then creates a GitHub Release (`vX.Y.Z`, patch bump by default) with that bundle attached. Run **Release server images** manually to bump the minor or major version. Images carry the version, `latest` and `sha-<commit>` tags. The workflow needs a `DOCKERHUB_TOKEN` repository secret: a Docker Hub access token for `darkraise` with read and write access. The [deployment guide](apps/village/beta/Deploy.md) explains how to install and upgrade that bundle. The manual Web workflow produces a downloadable artifact. No workflow deploys to a running host.
