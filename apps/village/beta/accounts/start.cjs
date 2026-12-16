const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');

const read = (path) => readFileSync('/keys/' + path, 'utf8').trim();
const origin = new URL(process.env.BETA_ORIGIN);
const local = origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname);
if ((!local && origin.protocol !== 'https:') || origin.origin !== process.env.BETA_ORIGIN) {
  throw Error('Set BETA_ORIGIN to an exact HTTPS origin, or use HTTP on loopback.');
}
Object.assign(process.env, {
  NODE_ENV: local ? 'development' : 'production',
  CORS_ORIGINS: origin.origin,
  DATABASE_URL: 'postgresql://village:' + read('db/password') + '@postgres:5432/village',
  JWT_SECRET: read('api/access'),
  JWT_REFRESH_SECRET: read('api/refresh'),
  VILLAGE_RANK_KEY: read('game/rank'),
});
execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], { stdio: 'inherit' });
require('./dist/main.js');
