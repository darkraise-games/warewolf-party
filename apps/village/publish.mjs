import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const staging = fileURLToPath(new URL('../godot/exports/', import.meta.url));
const destination = 'D:\\Games Test';
const notices = ['Godot-notices.txt', 'Node-LICENSE.txt', 'ws-LICENSE.txt', 'zod-LICENSE.txt'];

async function checksum(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function deliver(source, folder, files) {
  // Check the complete target before touching an existing playable installation.
  for (const file of files) {
    if (!statSync(join(source, file)).isFile()) throw Error('Missing export file: ' + file);
  }
  mkdirSync(folder, { recursive: true });
  for (const file of files) {
    const from = join(source, file);
    const to = join(folder, file);
    // Windows locks running executables. Leave already-current files alone.
    const expected = await checksum(from);
    if (existsSync(to) && (await checksum(to)) === expected) continue;
    copyFileSync(from, to);
    if ((await checksum(to)) !== expected) throw Error('Incomplete export: ' + to);
  }
  console.log('Published ' + files.length + ' files to ' + folder);
}

// Only copy the requested distribution. The staging tree also holds screenshots,
// older APKs and temporary editor projects that do not belong in the test build.
export async function publish(target, source = staging, root = destination) {
  const game = join(root, 'Werewolf-Party');
  if (target === 'Archives') {
    await deliver(source, game, ['Guide.md', 'Deploy.md']);
    await deliver(source, root, ['Werewolf-Lies-by-Firelight.zip', 'Werewolf-Lies-by-Firelight-Host.zip']);
    return;
  }
  const folder = target.toLowerCase();
  const input = join(source, folder);
  const output = join(game, folder);
  const optional = (files) => files.filter((file) => existsSync(join(input, file)));
  switch (target) {
    case 'Windows':
      await deliver(input, output, [
        'Werewolf - Lies by Firelight.exe',
        'node.exe',
        'host.cjs',
        'Host Party.cmd',
        'Local Server.cmd',
        'Play.txt',
        ...optional(notices),
      ]);
      break;
    case 'Web': {
      const required = [
        'index.html',
        'index.js',
        'index.pck',
        'index.wasm',
        'index.worker.js',
        'index.voice.worklet.js',
        'index.webmanifest',
        'local.js',
      ];
      const assets = readdirSync(input).filter(
        (name) => name.startsWith('index.') && !required.includes(name),
      );
      await deliver(input, output, [...required, ...assets]);
      break;
    }
    case 'Android':
      await deliver(input, output, [
        'WerewolfLiesByFirelight-debug.apk',
        ...optional(['WerewolfLiesByFirelight-debug.apk.idsig']),
      ]);
      break;
    default:
      throw Error('Unknown game export target: ' + target);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'win32') throw Error('The Games Test destination requires Windows.');
  if (!process.argv[2]) throw Error('Specify the game export targets to publish.');
  for (const target of process.argv.slice(2)) await publish(target);
}
