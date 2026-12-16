import './prepare.mjs';
import { publish } from './publish.mjs';
import {
  mkdirSync,
  existsSync,
  copyFileSync,
  writeFileSync,
  readdirSync,
  readFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const godot =
  process.env.GODOT_BIN ||
  (process.platform === 'win32' &&
  existsSync('../../.superpowers/godot451/Godot_v4.5.1-stable_win64_console.exe')
    ? resolve('../../.superpowers/godot451/Godot_v4.5.1-stable_win64_console.exe')
    : 'godot');
const project = resolve('../godot');
function run(...args) {
  const cmd = spawnSync(godot, ['--path', project, '--headless', ...args], {
    stdio: 'inherit',
    timeout: 240000,
  });
  if (cmd.error) throw cmd.error;
  if (cmd.status !== 0) throw Error('Godot export failed');
}
const targets = process.argv.slice(2);
if (targets.includes('Android')) {
  const plugin = spawnSync(
    process.platform === 'win32' ? 'python' : 'python3',
    ['bluetooth/template.py'],
    { stdio: 'inherit' },
  );
  if (plugin.error) throw plugin.error;
  if (plugin.status !== 0) throw Error('Bluetooth plugin build failed');
}
if (targets.includes('iOS')) {
  if (process.platform !== 'darwin')
    throw Error('Use macOS with Xcode and Godot iOS templates to export the iOS project.');
  if (
    !/application\/app_store_team_id="[A-Z0-9]{10}"/.test(
      readFileSync(project + '/export_presets.cfg', 'utf8'),
    )
  )
    throw Error('Set the Apple team ID in the Godot iOS preset first.');
  mkdirSync(project + '/exports/ios', { recursive: true });
}
run('--import');
for (const target of targets.length ? targets : ['Windows', 'Web']) {
  if (target === 'Windows' && process.platform !== 'win32')
    throw Error('Build the Windows host on Windows to bundle the native Node executable.');
  run(target === 'Android' ? '--export-debug' : '--export-release', target);
  if (target === 'Web') {
    const dir = project + '/exports/web/';
    writeFileSync(
      dir + 'index.webmanifest',
      JSON.stringify({
        name: 'Werewolf: Lies by Firelight',
        short_name: 'Lies by Firelight',
        start_url: './index.html',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#181829',
        theme_color: '#181829',
        icons: [{ src: 'index.apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
      }),
    );
    const files = readdirSync(dir).filter(
      (f) => (f.startsWith('index.') || f === 'local.js') && f !== 'index.worker.js',
    );
    const hash = createHash('sha256');
    for (const f of files) hash.update(readFileSync(dir + f));
    writeFileSync(
      dir + 'index.worker.js',
      readFileSync('offline.js', 'utf8')
        .replace('ASSET_VERSION', hash.digest('hex').slice(0, 16))
        .replace('ASSET_LIST', JSON.stringify(files)),
    );
  }
  if (target === 'Windows') {
    const dir = project + '/exports/windows/';
    for (const notice of readdirSync('notices')) copyFileSync('notices/' + notice, dir + notice);
    copyFileSync(process.execPath, dir + 'node.exe');
    copyFileSync('dist/host.cjs', dir + 'host.cjs');
    copyFileSync('host-party.cmd', dir + 'Host Party.cmd');
    copyFileSync('local-server.cmd', dir + 'Local Server.cmd');
    writeFileSync(
      dir + 'Play.txt',
      'Open Werewolf - Lies by Firelight.exe to play offline or join a server. The optional server launchers use node.exe and host.cjs. See Guide.md for setup and party voice.\r\n',
    );
  }
  if (process.platform === 'win32') await publish(target);
}
