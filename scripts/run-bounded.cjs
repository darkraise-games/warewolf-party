const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const [seconds, executable, ...args] = process.argv.slice(2);
if (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0 || !executable) process.exit(2);
const child =
  process.platform === 'win32' && /\.(cmd|bat)$/i.test(executable)
    ? spawn(
        process.env.ComSpec || 'cmd.exe',
        [
          '/d',
          '/s',
          '/c',
          '"' +
            [executable, ...args]
              .map((value) =>
                /^[\w@./:=+,-]+$/.test(value) ? value : '"' + value.replaceAll('"', '""') + '"',
              )
              .join(' ') +
            '"',
        ],
        {
          stdio: 'inherit',
          windowsHide: true,
          windowsVerbatimArguments: true,
          env: {
            ...process.env,
            PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH,
          },
        },
      )
    : spawn(executable, args, {
        stdio: 'inherit',
        windowsHide: true,
        detached: process.platform !== 'win32',
        env: {
          ...process.env,
          PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH,
        },
      });
let expired = false;
const stop = () => {
  if (!child.pid) return;
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 10000,
    });
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
};
console.error(`Tracked command PID: ${child.pid}`);
const timer = setTimeout(
  () => {
    expired = true;
    console.error(`Command exceeded ${seconds} seconds (PID ${child.pid}).`);
    stop();
  },
  Number(seconds) * 1000,
);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('error', (error) => {
  clearTimeout(timer);
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  clearTimeout(timer);
  process.exitCode = expired ? 124 : (code ?? 1);
});
