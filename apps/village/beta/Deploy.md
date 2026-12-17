# Werewolf: Lies by Firelight closed beta deployment

For a Linux x86-64 Docker host, download **Werewolf-Lies-by-Firelight-Compose.zip** from the GitHub Release. The small ZIP contains Compose configuration, the startup script and this guide. Docker pulls the game (including the Web client) and account service from Docker Hub as `darkraise/warewolf-party-village` and `darkraise/warewolf-party-accounts`. Players joining by browser only need the game URL.

## Start the services

The existing gateway for **ww.quangtc.dev** handles DNS, certificates, HTTPS, secure WebSockets and the tester allowlist. Compose runs four services continuously. The short-lived `setup` job creates missing keys and preserves the existing ones. No container takes ports 80 or 443.

1. Use Docker Engine with current Compose v2 or Docker Desktop in Linux container mode. Extract the ZIP to an empty folder. Keep the hidden files. Run the commands from the folder containing `compose.yaml`.
2. Pick the gateway location below. The default works for a gateway running directly on the Docker host. To change settings, copy `.env.example` to `.env` beside `compose.yaml`. Keep `BETA_DOMAIN=ww.quangtc.dev` for the included native clients.
3. Public Docker Hub repositories allow anonymous pulls. Sign in anyway to avoid the anonymous pull rate limit, or if the repositories are private. Run `docker login -u YOUR_DOCKER_HUB_USERNAME` once as the Docker operator. At the password prompt enter a [Docker Hub personal access token](https://docs.docker.com/security/for-developers/access-tokens/) with read-only access. Keep it out of `.env`.
4. Pull the release and start the stack.

```sh
docker compose pull
docker compose up -d --no-build --wait
docker compose ps -a
```

`village`, `accounts`, `postgres` and `redis` should be healthy. A successful `setup` exits with code 0. Account migrations run automatically. The operator password and ranking keys persist across updates.

**Local build option** — The existing **Werewolf-Lies-by-Firelight-Host.zip** and **Werewolf-Lies-by-Firelight.zip** include Dockerfiles and build inputs. For these archives skip the Docker Hub login and pull steps and use `docker compose up -d --build --wait`. The first build downloads packages and Prisma engines. The latter ZIP also includes the Windows player.

## Connect the existing gateway

| Gateway location | Game upstream | Account upstream |
| --- | --- | --- |
| Process on this host | `http://127.0.0.1:17971` | `http://127.0.0.1:3000` |
| Container on a shared Docker network | `http://werewolf-game:17971` | `http://werewolf-accounts:3000` |
| Separate machine on a private network | `http://PRIVATE_IP:17971` | `http://PRIVATE_IP:3000` |

**Gateway on the host** — Use the first row with the default Compose command. To avoid local port conflicts, set `BETA_PORT` and `BETA_API_PORT` and use the corresponding host ports in the gateway.

**Gateway in Docker** — Set `BETA_GATEWAY_NETWORK` in `.env` to an existing trusted Docker network shared with your gateway. Use the following startup command. For a local build ZIP, replace `--no-build` with `--build`. Keep both file arguments for later Compose commands in this installation. The two DNS aliases above stay stable when containers are recreated. PostgreSQL and Redis remain on the project network.

```sh
docker compose -f compose.yaml -f compose.network.yaml up -d --no-build --wait
```

**Gateway on another machine** — Set `BETA_UPSTREAM_IP` to the Docker host's private interface IP. Permit traffic to the two upstream ports only from the gateway over a trusted private network or VPN. The operator port always publishes to host loopback.

### Routes for ww.quangtc.dev

1. Terminate HTTPS at the gateway and apply the closed beta access policy to the entire hostname, including WebSocket upgrades and API requests. Native clients need direct HTTPS and WSS access without a browser login interstitial.
2. Route the following exact paths to the account upstream, preserving the full path. Allow authorization and content type headers. These are the only account routes the game needs.

| Method | Path |
| --- | --- |
| POST | `/api/v1/auth/register` |
| POST | `/api/v1/auth/login` |
| GET, PUT | `/api/v1/traveler` |
| GET, PUT | `/api/v1/traveler/sets` |
| POST | `/api/v1/traveler/ranked` |

3. Send remaining paths to the game upstream. Preserve the original `Host` and `Origin`, support HTTP/1.1 WebSocket upgrade at `/`, and allow long-lived connections. The Web client, local game assets and matchmaking share this upstream.
4. Keep port 17972, PostgreSQL and Redis off the public gateway. The dashboard uses its own login and a separate listener.
5. For per-player sign-in rate limits, configure the gateway to replace client-supplied forwarding headers with the actual client IP. Set `TRUSTED_PROXY_CIDRS` to the gateway IP or narrow trusted network as seen by the API. The default trusts no forwarded addresses, so users behind a proxy may share a rate limit.

### Verify the deployment

Open **https://ww.quangtc.dev** from an invited network. Register an account, save a traveler, save a custom game set, reload it from **My sets** and join a private game from a second browser profile. Confirm that the gateway denies uninvited clients. Use six distinct accounts for ranked Classic.

The direct game port serves the Web client and gameplay only. Browser login, cloud saves and ranking require both routes through the same origin. Windows and Android use the same hostname automatically. Keep it stable when moving servers. Update DNS and transfer the persistent data to the new deployment.

## Open the dashboard

Open **http://127.0.0.1:17972** on the server. Use the username **operator**. Retrieve the generated password privately.

```sh
docker compose exec -u root village cat /operator/password
```

For remote operations, forward the loopback port over SSH and keep the tunnel open while using the dashboard. Replace the SSH username and hostname with your own.

```sh
ssh -N -L 127.0.0.1:17972:127.0.0.1:17972 operator@your-server
```

The dashboard can pause queues, close rooms, review reports, suspend players and inspect standings. Limit Docker access to trusted operators.

## Upgrade from a bundled gateway

Configure your existing gateway and its tester policy before switching traffic. Pause queues, finish active games and take a backup as described below. In the old folder run `docker compose down`, including `-f compose.yaml -f compose.https.yaml` before `down` if the old HTTPS option was enabled. Keep the volumes. Extract the new release into a fresh folder using the same project name. Use the new `.env.example`. The old `BETA_BIND` and `BETA_TESTERS` settings no longer apply. Set the tester allowlist on your gateway. The startup job reuses your previous operator password.

## Operate and update

```sh
docker compose ps -a
docker compose logs --tail 80 accounts village
docker compose stop
docker compose up -d --wait
```

Before updating, pause matchmaking in the dashboard and let active rooms finish. A restart ends in-progress games and clears queues. Named volumes retain accounts, saves, operator credentials, rankings, reports and signing keys. Keep the Compose project name `werewolf-beta` across releases. Avoid `down -v` and deleting volumes.

**Backups** — Stop the stack before making a consistent backup. Take a protected snapshot of the server and all Docker volumes for this project. Include the separate `.env` file if used. For a volume-level backup on a Linux host using the default project name, run the following from a new private backup directory after stopping the stack.

```sh
umask 077
for volume in $(docker volume ls -q --filter label=com.docker.compose.project=werewolf-beta)
do
  docker run --rm -v "$volume:/data:ro" node:22-bookworm-slim tar -C /data -czf - . > "$volume.tgz" || exit 1
done
```

Keep these files private. The database, API keys, game key, community data and operator credentials belong together. To test a restore, use an isolated host with empty Docker storage and the matching release. Run `docker compose create --no-build` in its extracted folder to create empty project volumes (use `--build` for a local build ZIP). From the protected backup directory restore each archive to its corresponding empty volume, then start the stack from the release folder.

```sh
for archive in werewolf-beta_*.tgz
do
  volume=${archive%.tgz}
  docker volume inspect "$volume" >/dev/null || exit 1
  docker run --rm -i -v "$volume:/data" node:22-bookworm-slim tar -C /data -xzf - < "$archive" || exit 1
done
```

**Updates and switching from local builds** — Each Compose ZIP pins both application images by digest. Extract the next release to a fresh folder, copy your existing `.env`, and run `docker compose pull` there before interrupting play. Keep the project name and gateway settings unchanged. After draining rooms and backing up, run `docker compose down` in the old folder and `docker compose up -d --no-build --wait` in the new one. For a local build ZIP, skip the pull and use `--build`. Verify login, cloud progress, one room and standings before reopening the queues. Retain the previous ZIP, its images and matching backup. If a migration needs to be reversed, restore the matching backup before restarting the previous release.

## Troubleshooting

- **Pull denied or rate limited** — Check the Docker operator's Docker Hub login and read access to both image repositories. Keep the images referenced by older release ZIPs available for rollback.
- **Port already allocated** — Stop standalone launchers or adjust the upstream ports. Check that your gateway uses the same ports.
- **Web game opens but login fails** — Check the four API paths, the production hostname, path preservation and `docker compose logs --tail 60 accounts`. Direct port 17971 alone cannot serve browser accounts.
- **WebSocket disconnects** — Verify the root WebSocket upgrade, original Host header, idle timeouts and tester policy.
- **Dashboard unavailable** — Use the numeric loopback address with port 17972 and the operator credentials. Check the SSH tunnel if remote.
- **Certificate pending** — Verify DNS and HTTPS on your gateway. Compose health checks only cover the internal services.
