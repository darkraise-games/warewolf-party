import { parseEnv } from 'node:util';
import { bakeAtlas } from './atlas.mjs';
import { villages } from './landscapes.mjs';
import { build } from 'esbuild';
import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
await mkdir('../godot/exports/web', { recursive: true });
await mkdir('../godot/exports/android', { recursive: true });
await mkdir('../godot/exports/windows', { recursive: true });
await writeFile('../godot/exports/.gdignore', '');
await copyFile('mic.worklet.js', '../godot/exports/web/index.voice.worklet.js');
const dest = '../godot/art';
await mkdir(dest, { recursive: true });
const atlas = dest + '/world_atlas.png';
const terrain = bakeAtlas();
if (!existsSync(atlas) || !(await readFile(atlas)).equals(terrain)) await writeFile(atlas, terrain);
await build({
  absWorkingDir: process.cwd(),
  entryPoints: ['server.mjs'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  outfile: 'dist/host.cjs',
});
await build({
  absWorkingDir: process.cwd(),
  entryPoints: ['local.mjs'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  outfile: '../godot/exports/web/local.js',
  minify: true,
});

// Export data only. Native nearby play runs entirely in GDScript.
const { catalog } = await import('./room.mjs');
const { layout } = await import('./village-clues.mjs');
for (const { id } of catalog.roles) {
  const name = id.toLowerCase() + '.png';
  const source = '../../assets/portraits/' + name;
  const output = dest + '/' + name;
  if (!existsSync(output) || !(await readFile(source)).equals(await readFile(output)))
    await copyFile(source, output);
}
const { moves } = await import('./council.mjs');
const layouts = {};
for (const deck of catalog.decks) {
  if (deck.id === 'quick') continue;
  layouts[deck.id] = {};
  for (let i = deck.min; i <= catalog.maxSeats; i++)
    layouts[deck.id][i] = layout(deck.id, i).filter((r) => r.count > 0);
}
// The beta deployment and both native clients share one stable DNS name.
// The Web player always uses its own page origin at runtime.
const beta = parseEnv(await readFile('beta/.env.example', 'utf8'));
const domain = process.env.BETA_DOMAIN || beta.BETA_DOMAIN;
const gameOrigin = process.env.VILLAGE_GAME_ORIGIN || 'https://' + domain;
const endpoint = new URL(gameOrigin);
if (endpoint.protocol !== 'https:' || endpoint.origin !== gameOrigin)
  throw Error('Supply a beta hostname or a complete VILLAGE_GAME_ORIGIN HTTPS origin.');
const onlineServer = 'wss://' + endpoint.host;
const accountServer = process.env.VILLAGE_ACCOUNT_ORIGIN || gameOrigin;
if (
  accountServer &&
  (!accountServer.startsWith('https://') || new URL(accountServer).origin !== accountServer)
)
  throw Error('VILLAGE_ACCOUNT_ORIGIN must be an HTTPS origin without a path.');
await writeFile(
  dest + '/offline.json',
  JSON.stringify({ catalog, layouts, moves, onlineServer, accountServer, villages }),
);
