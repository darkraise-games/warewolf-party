// Run only against a disposable Compose project extracted from the beta ZIP.
// This creates six accounts, plays a ranked match and restarts the test services.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';

const project = process.env.COMPOSE_PROJECT_NAME;
assert.match(project || '', /^wolfbetacheck[a-z0-9]+$/);
const proxy = process.env.BETA_TEST_PROXY_PORT;
const root = 'http://127.0.0.1:' + Number(proxy || process.env.BETA_PORT || 17971);
const api = proxy ? root : 'http://127.0.0.1:' + Number(process.env.BETA_API_PORT || 3000);
const admin = 'http://127.0.0.1:17972';
const compose = (...args) =>
  execFileSync('docker', ['compose', '-p', project, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
const password = compose('exec', '-T', '-u', 'root', 'village', 'cat', '/operator/password').trim();
const headers = {
  authorization: 'Basic ' + Buffer.from('operator:' + password).toString('base64'),
};
const dashboard = async () => {
  const r = await fetch(admin + '/state', { headers });
  assert.equal(r.status, 200, 'dashboard');
  return r.json();
};
async function request(path, body, token, method = 'POST') {
  const response = await fetch(api + '/api/v1/' + path, {
    method,
    headers: {
      origin: root,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
  assert.ok(response.ok, path + ' returned ' + response.status);
  return response.json();
}
const clients = [];
async function connect() {
  const socket = new WebSocket(root.replace('http:', 'ws:'));
  clients.push(socket);
  const inbox = [];
  socket.onmessage = (event) => inbox.push(JSON.parse(event.data));
  async function read(key, test = () => true) {
    for (let n = 0; n < 250; n++) {
      const i = inbox.findIndex((event) => Object.hasOwn(event, key) && test(event[key]));
      if (i >= 0) return inbox.splice(i, 1)[0][key];
      await pause(20);
    }
    throw Error('Missing ' + key + ' ' + inbox.find((m) => m.error)?.error);
  }
  const challenge = await read('challenge');
  return { challenge, read, send: (msg) => socket.send(JSON.stringify(msg)) };
}
const game = await fetch(root);
assert.ok(game.ok && (await game.text()).includes('index.js'));
assert.equal((await fetch(admin + '/state')).status, 401);
await dashboard();
console.log('Web client and operator dashboard ready');
const suffix = randomBytes(4).toString('hex');
const login = {
  email: 'beta' + suffix + '0@example.invalid',
  password: 'Beta1' + randomBytes(16).toString('hex'),
};
const gameSet = {
  name: 'Evening party',
  roles: ['WEREWOLF', 'SEER', 'BELLKEEPER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  turnSeconds: 45,
  difficulty: 1,
  explore: true,
};
const profile = {
  name: 'Beta',
  skin: 0,
  chapter: 1,
  played: 1,
  won: 1,
  stars: [2],
  seals: [],
  awards: [],
  mastery: {},
};
try {
  const seats = [];
  for (let i = 0; i < 6; i++) {
    const user = 'beta' + suffix + i;
    const { accessToken } = await request('auth/register', {
      ...login,
      username: user,
      email: user + '@example.invalid',
    });
    if (!i) {
      const save = await request('traveler', { profile, revision: 0 }, accessToken, 'PUT');
      assert.equal(save.revision, 1);
      await request('traveler/sets', { revision: 0, sets: [gameSet] }, accessToken, 'PUT');
    } else if (i === 1) {
      const other = await request('traveler/sets', undefined, accessToken, 'GET');
      assert.deepEqual(other.sets, []);
    }
    const p = await connect();
    const { pass } = await request('traveler/ranked', { challenge: p.challenge }, accessToken);
    seats.push(p);
    p.send({ type: 'queue', deck: 'ranked', pass });
  }
  const initial = await Promise.all(seats.map((p) => p.read('state')));
  const wolf = initial.find((p) => p.role === 'WEREWOLF').me;
  let phase = initial[0];
  assert.ok(phase.ranked);
  for (let round = 0; round < 60 && phase.phase !== 'GAME_OVER'; round++) {
    for (const [i, p] of seats.entries()) {
      const base = { match: phase.match, rev: phase.rev };
      if (phase.phase === 'DAY_VOTING' && initial[i].me !== wolf)
        p.send({ ...base, type: 'act', action: phase.actions[0].label, targets: [wolf] });
      p.send({ ...base, type: 'next' });
    }
    phase = await seats[0].read('state', (s) => s.rev > phase.rev);
  }
  assert.equal(phase.phase, 'GAME_OVER');
  assert.ok(phase.rating);
  console.log('Registered six players, saved progress and completed ranked match');
  for (const client of clients) client.close();
  compose('restart', 'accounts', 'village');
  compose('up', '-d', '--wait', '--wait-timeout', '90');
  const signedIn = await request('auth/login', login);
  const saved = await request('traveler', undefined, signedIn.accessToken, 'GET');
  assert.deepEqual(saved.profile, profile);
  const library = await request('traveler/sets', undefined, signedIn.accessToken, 'GET');
  assert.deepEqual(library.sets, [gameSet]);
  const p = await connect();
  p.send({ type: 'leaders' });
  const board = await p.read('leaders');
  assert.equal(board.filter((row) => row.name.startsWith('beta' + suffix)).length, 6);
  await dashboard();
  console.log('Login, saved profile, standings and dashboard survived restart');
} finally {
  for (const socket of clients) socket.close();
}
