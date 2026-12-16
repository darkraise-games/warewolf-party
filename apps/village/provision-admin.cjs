// Provision an administrator key in a new local file outside the web directory.
const { randomBytes, createHash } = require('node:crypto');
const { writeFileSync, existsSync, mkdirSync } = require('node:fs');
const { resolve, join } = require('node:path');
if (!process.argv[2]) throw Error('Supply a new private directory for the operator key files.');
const dir = resolve(process.argv[2]);
if (existsSync(dir)) throw Error('Choose a new directory to avoid replacing an existing key.');
mkdirSync(dir, { mode: 0o700 });
const key = randomBytes(32).toString('base64url');
writeFileSync(join(dir, 'operator.key'), key + '\n', { mode: 0o600, flag: 'wx' });
writeFileSync(join(dir, 'operator.sha256'), createHash('sha256').update(key).digest('hex') + '\n', {
  mode: 0o600,
  flag: 'wx',
});
console.log('Keep operator.key private. Install only operator.sha256 on your server.');
