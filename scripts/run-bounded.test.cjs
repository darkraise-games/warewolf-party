const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

function launch(platform, executable) {
  const child = new EventEmitter();
  child.pid = 1234;
  const calls = [],
    handlers = {};
  const process = {
    platform,
    argv: ['node', 'run-bounded.cjs', '5', executable, 'example'],
    execPath: platform === 'win32' ? 'C:\\runtime\\node.exe' : '/runtime/node',
    env: { PATH: 'example', ComSpec: 'cmd.exe' },
    on: (event, handler) => {
      handlers[event] = handler;
    },
    kill: (...args) => calls.push({ kind: 'kill', args }),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'run-bounded.cjs'), 'utf8'), {
    require: (name) =>
      name === 'node:child_process'
        ? {
            spawn: (...args) => {
              calls.push({ kind: 'spawn', args });
              return child;
            },
            spawnSync: (...args) => {
              calls.push({ kind: 'spawnSync', args });
              return { status: 0 };
            },
          }
        : require(name),
    process,
    console: { error() {} },
    setTimeout: () => 1,
    clearTimeout() {},
  });
  return { child, calls, handlers, process };
}

for (const executable of ['node', 'example.cmd']) {
  test(`Windows runs ${executable} without opening a console`, () => {
    const run = launch('win32', executable);
    const options = run.calls[0].args[2];
    assert.equal(options.windowsHide, true);
    assert.notEqual(options.detached, true);
    run.handlers.SIGTERM();
    const cleanup = run.calls.find((call) => call.kind === 'spawnSync');
    assert.equal(cleanup.args[0], 'taskkill');
    assert.equal(cleanup.args[2].windowsHide, true);
    assert.deepEqual(Array.from(cleanup.args[1]), ['/F', '/T', '/PID', '1234']);
    run.child.emit('exit', 0);
    assert.equal(run.process.exitCode, 0);
  });
}

test('Unix retains a separate process group for bounded cleanup', () => {
  const run = launch('linux', 'node');
  assert.equal(run.calls[0].args[2].detached, true);
  run.handlers.SIGTERM();
  assert.deepEqual(run.calls.find((call) => call.kind === 'kill').args, [-1234, 'SIGTERM']);
});
