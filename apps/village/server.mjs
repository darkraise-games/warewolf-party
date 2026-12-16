import { readFileSync } from 'node:fs';
import { createVillageServer } from './transport.mjs';
import { createManagement } from './management.mjs';
import { remoteConfig } from './operator.mjs';
import { homedir, networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
const port = Number(process.argv[2] || 17971);
const host = process.env.VILLAGE_BIND || '127.0.0.1';
const matchmaking = process.env.VILLAGE_MATCHMAKING === '1';
const remote = remoteConfig(process.env);
const managed =
  process.env.VILLAGE_MANAGEMENT !== '0' &&
  (matchmaking || !!remote.admin || process.env.VILLAGE_MANAGEMENT === '1');
const server = createVillageServer(resolve(process.argv[3] || '../godot/exports/web'), {
  matchmaking,
  remote,
  file:
    managed || matchmaking
      ? process.env.VILLAGE_STATE || resolve(homedir(), '.werewolf-party-server.json')
      : undefined,
  rankKey: matchmaking ? process.env.VILLAGE_RANK_KEY : undefined,
});
if (managed) {
  const localFile = process.env.VILLAGE_LOCAL_ADMIN_HASH_FILE;
  const digest = localFile ? readFileSync(localFile, 'utf8').trim() : undefined;
  const admin = createManagement(server.management, remote.admin, digest);
  admin.on('error', () => {
    console.error('Management port unavailable.');
    process.exit(1);
  });
  const bind = remote.admin
    ? process.env.VILLAGE_ADMIN_BIND || '127.0.0.1'
    : localFile
      ? host
      : '127.0.0.1';
  admin.listen(Number(process.env.VILLAGE_ADMIN_PORT || 17972), bind, () => {
    console.log(
      'Management  ' + (remote.admin?.origin || 'http://127.0.0.1:' + admin.address().port),
    );
    start();
  });
} else start();
function start() {
  server.listen(port, host, () => {
    console.log('Werewolf: Lies by Firelight listening on ' + host + ':' + port);
    if (matchmaking) console.log('Online matchmaking is open.');
    if (remote.game) console.log('Game  ' + remote.game.origin);
    else if (host === '0.0.0.0')
      for (const a of Object.values(networkInterfaces()).flat()) {
        if (a.family === 'IPv4' && !a.internal)
          console.log(
            'Party host  ws://' +
              a.address +
              ':' +
              port +
              '    •    Browser  http://' +
              a.address +
              ':' +
              port,
          );
      }
  });
}
