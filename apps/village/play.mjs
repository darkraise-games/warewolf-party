import './prepare.mjs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createVillageServer } from './transport.mjs';
const godot =
  process.env.GODOT_BIN ||
  (process.platform === 'win32' &&
  existsSync('../../.superpowers/godot451/Godot_v4.5.1-stable_win64_console.exe')
    ? resolve('../../.superpowers/godot451/Godot_v4.5.1-stable_win64_console.exe')
    : 'godot');

const imported = spawnSync(godot, ['--path', resolve('../godot'), '--headless', '--import'], {
  stdio: 'inherit',
  timeout: 150000,
});
if (imported.error) throw imported.error;
if (imported.status !== 0) throw Error('Godot asset import failed.');
const smoke = process.argv.includes('--smoke');
if (smoke)
  for (const check of [
    'check_geometry.gd',
    'check_quality.gd',
    'check_motion.gd',
    'check_villages.gd',
    'check_story.gd',
    'check_nearby.gd',
    'check_connections.gd',
    'check_expansion.gd',
    'check_languages.gd',
    'check_wardrobe.gd',
    'check_sets.gd',
    'check_sound.gd',
  ]) {
    const result = spawnSync(
      godot,
      ['--path', resolve('../godot'), '--headless', '--script', resolve(check)],
      { encoding: 'utf8', timeout: 90000 },
    );
    if (result.error) throw result.error;
    const output = result.stdout + result.stderr;
    process.stdout.write(output);
    if (result.status !== 0 || output.includes('ERROR:'))
      throw Error('Village check failed: ' + check);
  }
const native = spawnSync(
  godot,
  ['--path', resolve('../godot'), ...(smoke ? ['--headless', '--', '--smoke'] : [])],
  { encoding: 'utf8', stdio: smoke ? 'pipe' : 'inherit', timeout: smoke ? 95000 : undefined },
);
if (native.error) throw native.error;
if (smoke) process.stdout.write(native.stdout + native.stderr);
if (
  native.status !== 0 ||
  (smoke &&
    (!native.stdout.includes('Godot completed a match') ||
      (native.stdout + native.stderr).includes('ERROR:')))
)
  throw Error('Native game did not exit cleanly');
if (!smoke) process.exit(0);
const server = createVillageServer(resolve('../godot/exports/web'), { matchmaking: true });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const args = [
    '--path',
    resolve('../godot'),
    '--headless',
    '--',
    '--server=ws://127.0.0.1:' + server.address().port,
    '--smoke',
  ];
  const child = spawn(godot, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 95000 });
  let log = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (data) => {
      process.stdout.write(data);
      log += data;
    });
  const [exitCode] = await once(child, 'close');
  if (exitCode !== 0 || !log.includes('Godot completed a match') || log.includes('ERROR:'))
    throw Error('Dedicated game did not exit cleanly');
  const seats = await Promise.all(
    ['en', 'vi', 'es'].map(async (language) => {
      const player = spawn(godot, [...args, '--online', '--lang=' + language], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 85000,
      });
      let output = '';
      for (const stream of [player.stdout, player.stderr])
        stream.on('data', (data) => {
          output += data;
        });
      const [status] = await once(player, 'close');
      const verdict = output.match(/Online verdict for (p\d+) in (\w+)/);
      if (status !== 0 || !verdict || output.includes('ERROR:')) throw Error(output);
      return verdict;
    }),
  );
  if (new Set(seats.map((s) => s[1])).size !== 3 || new Set(seats.map((s) => s[2])).size !== 1)
    throw Error('Expected three distinct seats in the same online game.');
  console.log('Verified a matched Quick Hunt with English, Vietnamese and Spanish clients');
} finally {
  server.close();
}
