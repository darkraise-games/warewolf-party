// Each consumer receives just the volumes it needs. Keep the same keys across updates.
const { existsSync, readFileSync, writeFileSync, renameSync } = require('node:fs');
const { createHash, randomBytes } = require('node:crypto');

function initialize(name, create, mode = 0o444) {
  const path = '/keys/' + name;
  if (!existsSync(path)) {
    writeFileSync(path + '.tmp', create() + '\n', { mode });
    renameSync(path + '.tmp', path);
  }
  const value = readFileSync(path, 'utf8').trim();
  if (value.length < 32) throw Error('Incomplete installation key at ' + path);
  return value;
}

const generate = () => randomBytes(32).toString('hex');
for (const name of ['db/password', 'api/access', 'api/refresh', 'game/rank']) {
  initialize(name, generate);
}
const password = initialize('operator/password', generate, 0o400);
// Preserve the existing operator password when upgrading a beta installation.
initialize('operator/password.sha256', () => createHash('sha256').update(password).digest('hex'));
console.log('Beta storage initialized.');
