// Local integration test. Only fresh, disposable containers and synthetic accounts.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, playToEnd } from './bot_player.mjs';
import { createVillageServer } from './transport.mjs';

const require = createRequire(new URL('../api/package.json', import.meta.url));
const { Test } = require('@nestjs/testing');
const { ConfigModule } = require('@nestjs/config');
const { AuthModule } = require('./dist/auth/auth.module');
const { AuthController } = require('./dist/auth/auth.controller');
const { UsersModule } = require('./dist/users/users.module');
const { PrismaModule } = require('./dist/prisma/prisma.module');
const { PrismaService } = require('./dist/prisma/prisma.service');
const { RedisModule } = require('./dist/redis/redis.module');
const { RedisService } = require('./dist/redis/redis.service');

const size = process.argv.includes('--smoke') ? 20 : 2000;
const httpCount = 12;
const token = () => randomBytes(32).toString('hex');
const rankKey = token();
const containers = [];
const dir = '.superpowers/matches';
mkdirSync(dir, { recursive: true });
const folder = mkdtempSync(dir + '/accounts-');
console.log(folder);
const file = folder + '/community.json';
const stats = {
  players: size,
  httpPlayers: httpCount,
  registered: 0,
  loggedIn: 0,
  profiles: 0,
  passes: 0,
  games: 0,
  awards: 0,
  boards: 0,
  personal: 0,
  pages: 0,
};
const timings = {};
let api, base, host, url;
const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();

function container(image, port, extra = []) {
  const id = docker(
    'run',
    '--rm',
    '--pull=never',
    '-d',
    '-p',
    '127.0.0.1::' + port,
    ...extra,
    image,
  );
  assert.match(id, /^[0-9a-f]{64}$/);
  containers.push(id);
  const addr = docker('port', id, String(port) + '/tcp');
  assert.match(addr, /^127\.0\.0\.1:\d+$/);
  return addr.split(':')[1];
}

async function prepare() {
  process.env.POSTGRES_PASSWORD = token();
  const pg = container('postgres:16-alpine', 5432, [
    '-e',
    'POSTGRES_PASSWORD',
    '-e',
    'POSTGRES_DB=bot_test',
  ]);
  const redis = container('redis:7-alpine', 6379);
  Object.assign(process.env, {
    NODE_ENV: 'test',
    JWT_SECRET: token(),
    JWT_REFRESH_SECRET: token(),
    VILLAGE_RANK_KEY: rankKey,
    REDIS_HOST: '127.0.0.1',
    REDIS_PORT: redis,
    DATABASE_URL:
      'postgresql://postgres:' + process.env.POSTGRES_PASSWORD + '@127.0.0.1:' + pg + '/bot_test',
  });
  delete process.env.REDIS_PASSWORD;
  delete process.env.POSTGRES_PASSWORD;
  for (let i = 0; ; i++) {
    try {
      docker(
        'exec',
        containers[0],
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'postgres',
        '-d',
        'bot_test',
      );
      break;
    } catch {
      if (i === 35) throw Error('Test database did not start');
      await delay(500);
    }
  }
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('../api/', import.meta.url)),
    windowsHide: true,
    timeout: 60000,
    stdio: 'pipe',
  });
}

async function boot(port = 0) {
  const mod = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      PrismaModule,
      RedisModule,
      AuthModule,
      UsersModule,
    ],
  }).compile();
  api = mod.createNestApplication();
  api.setGlobalPrefix('api/v1');
  await api.listen(port, '127.0.0.1');
  base = (await api.getUrl()) + '/api/v1/';
  const redis = api.get(RedisService).getClient();
  if (redis.status !== 'ready') await once(redis, 'ready', { signal: AbortSignal.timeout(5000) });
}
async function request(path, body, access, expected = body ? 201 : 200) {
  const r = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      ...(access ? { authorization: 'Bearer ' + access } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(r.status, expected, path + ' HTTP ' + r.status);
  return r.json();
}
const people = Array.from({ length: size }, (_, i) => {
  const name = 'Bot' + String(i + 1).padStart(4, '0');
  return {
    name,
    email: name.toLowerCase() + '@example.invalid',
    password: 'Ab7' + token(),
    row: { name, rating: 1000, wins: 0, played: 0 },
  };
});
async function enroll(which) {
  const auth = api.get(AuthController);
  const register = which === 'register';
  const t = performance.now();
  for (let offset = 0; offset < size; offset += 16) {
    await Promise.all(
      people.slice(offset, offset + 16).map(async (p, i) => {
        const input = {
          email: p.email,
          password: p.password,
          ...(register ? { username: p.name } : {}),
        };
        // Exercise the complete guarded HTTP routes on a sample. The larger batch
        // is a controller integration test with real validation, bcrypt and Prisma.
        const session =
          offset + i < httpCount ? await request('auth/' + which, input) : await auth[which](input);
        assert(session.accessToken && session.refreshToken);
        const me = await request('auth/me', undefined, session.accessToken);
        assert.equal(me.username, p.name);
        assert.equal(me.email, p.email);
        assert(me.id);
        assert(!Object.hasOwn(me, 'passwordHash'));
        stats.profiles++;
        if (register) {
          p.id = me.id;
          stats.registered++;
        } else {
          assert.equal(me.id, p.id);
          p.access = session.accessToken;
          stats.loggedIn++;
        }
      }),
    );
    if ((offset + 16) % 400 === 0) console.log(which, offset + 16);
  }
  assert.equal(await api.get(PrismaService).user.count(), size);
  assert.equal(new Set(people.map((p) => p.id)).size, size);
  timings[which] = Math.round(performance.now() - t);
  console.log(which, 'complete', timings[which], 'ms');
}
async function accounts() {
  await boot();
  assert.equal(await api.get(PrismaService).user.count(), 0);
  await enroll('register');
  const p = people[0];
  await request(
    'auth/register',
    { email: p.email, username: 'AnotherPlayer', password: 'Ab7' + token() },
    undefined,
    409,
  );
  await request(
    'auth/register',
    { email: 'other@example.invalid', username: p.name, password: 'Ab7' + token() },
    undefined,
    409,
  );
  await api.close();
  await boot();
  await enroll('login');
}

async function startHost(port = 0) {
  host = createVillageServer(null, { matchmaking: true, rankKey, file });
  host.listen(port, '127.0.0.1');
  await once(host, 'listening');
  url = 'ws://127.0.0.1:' + host.address().port;
}

async function closeHost() {
  if (host?.listening) await new Promise((resolve) => host.close(resolve));
}

async function checkLadder() {
  const rows = people.map((p) => p.row).filter((r) => r.played);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(Object.values(saved.ladder).sort(byName), rows.sort(byName));
  const scores = rows.map((r) => r.rating);
  assert.equal(
    scores.reduce((a, b) => a + b, 0),
    rows.length * 1000,
  );
  const ranks = new Map(
    [...new Set(scores)].map((s) => [s, 1 + scores.filter((v) => v > s).length]),
  );
  const expected = rows
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || byName(a, b))
    .map((row) => ({ ...row, rank: ranks.get(row.rating) }));
  const pages = Math.ceil(expected.length / 50);
  const c = new Client(url);
  try {
    await c.until(() => c.pools);
    for (let page = 1; page <= pages; page++) {
      await c.send({ type: 'leaders', page });
      assert.deepEqual(c.standings, {
        leaders: expected.slice((page - 1) * 50, page * 50),
        page,
        pages,
        total: rows.length,
      });
      stats.pages++;
    }
    stats.boards++;
  } finally {
    c.close();
  }
  return new Map(expected.map((r) => [r.name, r]));
}

async function checkPersonal(expected) {
  for (let i = 0; i < size; i += 12) {
    await Promise.all(
      people.slice(i, i + 12).map(async (p) => {
        const c = new Client(url);
        try {
          await c.until(() => c.challenge);
          const { pass } = await request('traveler/ranked', { challenge: c.challenge }, p.access);
          await c.send({ type: 'leaders', pass });
          assert.deepEqual(c.standings.personal, expected.get(p.name));
          stats.personal++;
        } finally {
          c.close();
        }
      }),
    );
  }
  assert.equal(stats.personal, size);
}

async function match(id) {
  const players = Array.from({ length: 6 }, (_, i) => people[((id - 1) * 6 + i) % size]);
  const clients = players.map(() => new Client(url));
  try {
    await Promise.all(
      clients.map(async (c, i) => {
        await c.until(() => c.challenge);
        assert(c.pools.some((p) => p.deck === 'ranked' && p.seats === 6));
        const { pass } = await request(
          'traveler/ranked',
          { challenge: c.challenge },
          players[i].access,
        );
        assert(pass);
        stats.passes++;
        await c.send({ type: 'queue', deck: 'ranked', pass, skin: i });
        await c.until((s) => s?.ranked);
      }),
    );
    assert.equal(new Set(clients.map((c) => c.state.me)).size, 6);
    const r = {
      deck: 'classic',
      seats: 6,
      clients: 6,
      seed: 950000 + id,
      actions: {},
      statements: 0,
      searches: 0,
    };
    await playToEnd(r, clients, true);
    const wolfWin = r.winner === 'WEREWOLF';
    assert(wolfWin || r.winner === 'VILLAGE');
    assert.equal(clients.filter((c) => c.state.won).length, wolfWin ? 1 : 5);
    assert.equal(
      clients.reduce((sum, c) => sum + c.state.rating.delta, 0),
      0,
    );
    for (const [i, c] of clients.entries()) {
      const { rating, won, ranked } = c.state;
      assert(ranked);
      const row = players[i].row;
      row.wins += Number(won);
      row.played++;
      const delta = wolfWin ? (won ? 30 : -6) : won ? 6 : -30;
      row.rating += delta;
      assert.deepEqual(rating, { delta, value: row.rating });
      stats.awards++;
      appendFileSync(
        folder + '/results.csv',
        [id, row.name, r.winner, Number(won), rating.delta, rating.value].join(',') + '\n',
      );
    }
    await Promise.all(clients.map((c) => c.send({ type: 'leave' })));
    stats.games++;
  } finally {
    for (const c of clients) c.close();
  }
}

async function ranked() {
  const t = performance.now();
  await startHost();
  writeFileSync(folder + '/results.csv', 'game,player,winning_team,won,change,rating\n');
  for (let id = 1; id <= size / 2; id++) {
    await match(id);
    if (id % 100 === 0 || id === size / 2) {
      await checkLadder();
      console.log(id, 'games', stats.awards, 'ratings verified');
    }
    if (id === size / 4 || id === size / 2) {
      await closeHost();
      await startHost();
      const expected = await checkLadder();
      if (id === size / 2) await checkPersonal(expected);
    }
  }
  assert(people.every((p) => p.row.played === 3));
  assert.equal(stats.passes, size * 3);
  assert.equal(stats.awards, size * 3);
  timings.ranked = Math.round(performance.now() - t);
}

try {
  await prepare();
  if (process.argv[2] === '--godot') {
    // The existing headless client test connects to these two local ports.
    await boot(19782);
    await startHost(19786);
    const { stdout } = await promisify(execFile)(
      process.argv[3] ?? 'godot',
      [
        '--headless',
        '--path',
        'apps/godot',
        '--script',
        '../village/check_cloud.gd',
        '--',
        '--with-ranked',
      ],
      { windowsHide: true, timeout: 60000 },
    );
    assert(stdout.includes('Verified ranked admission') && stdout.includes('restore and sign-out'));
    console.log(stdout);
    const story = await promisify(execFile)(
      process.argv[3] ?? 'godot',
      [
        '--headless',
        '--path',
        'apps/godot',
        '--script',
        '../village/check_story.gd',
        '--',
        '--with-account',
      ],
      { windowsHide: true, timeout: 60000 },
    );
    assert(
      story.stdout.includes('Verified authenticated stage 11') && !story.stderr.includes('ERROR:'),
    );
    console.log(story.stdout);
  } else {
    await accounts();
    await ranked();
    writeFileSync(folder + '/summary.json', JSON.stringify({ stats, timings }, null, 2));
    console.log(stats, timings);
  }
} finally {
  try {
    await closeHost();
    await api?.close();
  } finally {
    for (const id of containers.reverse()) docker('stop', '-t', '3', id);
  }
}
