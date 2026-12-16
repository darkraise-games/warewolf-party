import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createVillageServer } from './transport.mjs';

async function openTable(t, options = {}) {
  const server = createVillageServer(null, { matchmaking: true, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const sockets = [];
  t.after(() => {
    for (const client of sockets) client.close();
    server.close();
  });
  return async () => {
    const client = new WebSocket('ws://127.0.0.1:' + server.address().port);
    sockets.push(client);
    const inbox = [];
    let pending;
    client.onmessage = ({ data }) => {
      inbox.push(JSON.parse(data));
      pending?.();
    };
    const read = async (key) => {
      const deadline = Date.now() + 4500;
      while (true) {
        const i = inbox.findIndex((m) => Object.hasOwn(m, key));
        if (i >= 0) return inbox.splice(i, 1)[0][key];
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Missing ' + key)), deadline - Date.now());
          pending = () => {
            clearTimeout(timer);
            pending = null;
            resolve();
          };
        });
      }
    };
    const send = (msg) => client.send(JSON.stringify(msg));
    const pools = await read('pools');
    return {
      send,
      read,
      pools,
      close: () => client.close(),
      enqueue: (deck = 'quick') =>
        send({ type: 'queue', name: 'Private Name', skin: 4, outfit: 2, accessory: 1, deck }),
    };
  };
}

test('private room runs its own clock without matchmaking or a controlling seat', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const connect = await openTable(t, { matchmaking: false });
  const a = await connect(),
    b = await connect();
  a.send({ type: 'create', deck: 'quick', seats: 3, turnSeconds: 15 });
  const { code } = await a.read('state');
  b.send({ type: 'join', code });
  await a.read('state');
  await b.read('state');
  a.send({ type: 'ready', match: 1 });
  await a.read('state');
  await b.read('state');
  b.send({ type: 'ready', match: 1 });
  const night = await b.read('state');
  assert.equal(night.remainingMs, 15000);
  assert.equal(night.phase, 'NIGHT');
  now += 15000;
  const day = await b.read('state');
  assert.equal(day.phase, 'DAY_DISCUSSION');
  const scope = { match: 1, rev: day.rev };
  now += 4000;
  b.send({ ...scope, type: 'pause' });
  const paused = await b.read('state');
  assert.equal(paused.pausedBy, 'p1');
  assert.equal(paused.remainingMs, 30000);
  a.send({ ...scope, type: 'resume_turn' });
  assert.ok(await a.read('error'));
  b.send({ ...scope, type: 'next' });
  assert.match(await b.read('error'), /paused/);
  now += 30000;
  const resumed = await b.read('state');
  assert.equal(resumed.remainingMs, 11000);
  assert.equal(resumed.canPause, false);
  b.send({ ...scope, type: 'pause' });
  assert.match(await b.read('error'), /once/);
  a.send({ ...scope, type: 'pause' });
  assert.equal((await b.read('state')).pausedBy, 'p0');
  a.send({ ...scope, type: 'resume_turn' });
  assert.equal((await b.read('state')).remainingMs, 11000);
  a.send({ ...scope, type: 'leave' });
  assert.equal((await b.read('state')).players[0].online, false);
  b.send({ ...scope, type: 'next' });
  const vote = await b.read('state');
  assert.equal(vote.phase, 'DAY_VOTING');
  assert.equal(vote.canPause, false);
  now += 15000;
  const result = await b.read('state');
  assert.equal(result.phase, 'GAME_OVER');
  b.send({ type: 'rematch', match: 1, rev: result.rev });
  assert.equal((await b.read('state')).turnSeconds, 15);
  b.send({ type: 'ready', match: 2 });
  assert.equal((await b.read('state')).phase, 'NIGHT');
});

test('matchmaking is opt-in and the private host still serves parties', async (t) => {
  const connect = await openTable(t, { matchmaking: false });
  const c = await connect();
  assert.deepEqual(c.pools, []);
  c.enqueue();
  assert.match(await c.read('error'), /turned off/);
  c.send({ type: 'create', name: 'Host' });
  assert.equal((await c.read('state')).phase, 'LOBBY');
});

for (const [deck, seats] of [
  ['twilight', 8],
  ['crossroads', 16],
])
  test('online full table ' + deck, async (t) => {
    const connect = await openTable(t);
    const players = await Promise.all(Array.from({ length: seats }, connect));
    for (const player of players) player.enqueue(deck);
    const states = await Promise.all(players.map((c) => c.read('state')));
    assert.equal(new Set(states.map((s) => s.me)).size, seats);
    assert.equal(new Set(states.map((s) => s.code)).size, 1);
    assert.equal(new Set(states[0].players.map((p) => p.name)).size, seats);
    assert.ok(
      states.every(
        (s) =>
          s.deck === deck &&
          s.phase === 'NIGHT' &&
          s.matched &&
          s.players.every(
            (p) => !p.bot && p.skin < 12 && (!p.role || (p.id === s.me && p.role === s.role)),
          ),
      ),
    );
    assert.ok(states.some((s) => s.role === (seats === 8 ? 'MEDIUM' : 'CARTOGRAPHER')));
    // Drive a deterministic game with all seats connected. The harness knows
    // each seat's private assignment and coordinates a majority at every trial.
    const wolves = states.filter((s) => s.role === 'WEREWOLF').map((s) => s.me);
    let views = states;
    for (let round = 0; round < 30 && views[0].phase !== 'GAME_OVER'; round++) {
      const first = views[0];
      const target = wolves.find((id) => first.players.some((p) => p.id === id && p.alive));
      players.forEach((player, i) => {
        const current = views[i];
        const version = { match: current.match, rev: current.rev };
        if (
          current.phase === 'DAY_VOTING' &&
          current.actions.some((a) => a.label === 'Vote' && a.ids.includes(target))
        )
          player.send({ ...version, type: 'act', action: 'Vote', targets: [target] });
        player.send({ ...version, type: 'next' });
      });
      views = await Promise.all(
        players.map(async (player) => {
          let state;
          do {
            state = await player.read('state');
          } while (state.rev === first.rev);
          return state;
        }),
      );
    }
    assert.ok(views.every((s) => s.phase === 'GAME_OVER' && s.players.every((p) => p.role)));
    assert.deepEqual(
      views[0].winnerIds.sort(),
      states
        .filter((s) => s.role !== 'WEREWOLF')
        .map((s) => s.me)
        .sort(),
    );
  });
test('waiting counts update for a player browsing queues', async (t) => {
  const connect = await openTable(t);
  const browser = await connect(),
    player = await connect();
  assert.equal((await browser.read('poolCounts')).twilight, 0);
  player.enqueue('twilight');
  let counts = await browser.read('poolCounts');
  if (!counts.twilight) counts = await browser.read('poolCounts');
  assert.equal(counts.twilight, 1);
  player.send({ type: 'leave' });
  assert.equal((await browser.read('poolCounts')).twilight, 0);
});
test('pool counts, cancellation, disconnect and separate queues', async (t) => {
  const connect = await openTable(t);
  const a = await connect(),
    b = await connect(),
    c = await connect();
  assert.equal(a.pools.length, 4);
  a.enqueue();
  assert.equal((await a.read('queue')).count, 1);
  b.enqueue('classic');
  assert.equal((await b.read('queue')).seats, 6);
  a.enqueue('classic');
  assert.match(await a.read('error'), /Cancel/);
  c.enqueue();
  assert.equal((await a.read('queue')).count, 2);
  c.close();
  assert.equal((await a.read('queue')).count, 1);
  a.send({ type: 'leave' });
  assert.equal(await a.read('left'), true);
  a.enqueue('classic');
  assert.equal((await b.read('queue')).count, 2);
});

test('three strangers play Quick Hunt through results without a host or free text', async (t) => {
  const connect = await openTable(t);
  const clients = await Promise.all([connect(), connect(), connect()]);
  for (const c of clients) c.enqueue();
  const states = await Promise.all(clients.map((c) => c.read('state')));
  const v = states[0];
  assert.equal(new Set(states.map((s) => s.me)).size, 3);
  assert.equal(new Set(states.map((s) => s.code)).size, 1);
  assert.ok(states.every((s) => s.matched && s.remainingMs > 0 && s.phase === 'NIGHT' && !s.solo));
  assert.ok(
    v.players.every((p) => !p.bot && p.name !== 'Private Name' && (!p.role || p.id === v.me)),
  );
  assert.equal(new Set(v.players.map((p) => p.skin)).size, 3);
  assert.ok(v.players.some((p) => p.skin === 4));
  assert.ok(v.players.every((p) => p.outfit === 2 && p.accessory === 1));
  const outside = await connect();
  outside.send({ type: 'watch', code: v.code });
  assert.match(await outside.read('error'), /not found/);
  const first = clients[states.findIndex((s) => s.me === 'p0')];
  first.send({ type: 'pause', rev: v.rev, match: 1 });
  assert.match(await first.read('error'), /clock/);
  async function finishPhase(rev) {
    for (const c of clients) c.send({ type: 'next', rev, match: 1 });
    return Promise.all(
      clients.map(async (c) => {
        let next;
        do {
          next = await c.read('state');
        } while (next.rev === rev);
        return next;
      }),
    );
  }
  const [day] = await finishPhase(v.rev);
  assert.equal(day.phase, 'DAY_DISCUSSION');
  assert.equal(day.voiceAvailable, true);
  assert.equal(day.voiceChannel, 'Council');
  const scope = { code: day.code, match: day.match, rev: day.rev };
  const listen = { ...scope, type: 'listen', enabled: true };
  clients[0].send(listen);
  assert.deepEqual(await clients[0].read('voicePeers'), [states[0].me]);
  clients[1].send(listen);
  for (const c of clients.slice(0, 2)) assert.equal((await c.read('voicePeers')).length, 2);
  const audio = Buffer.alloc(1600, 0x24).toString('base64');
  clients[0].send({ ...scope, type: 'voice', audio });
  assert.equal(await clients[1].read('audio'), audio);
  first.send({ type: 'say', kind: 'chat', text: 'Private name', match: 1, rev: day.rev });
  assert.match(await first.read('error'), /council/);
  first.send({ type: 'say', kind: 'accuse', target: 'p1', match: 1, rev: day.rev });
  for (const c of clients) assert.equal((await c.read('state')).lines.at(-1).kind, 'accuse');
  const [vote] = await finishPhase(day.rev);
  assert.equal(vote.phase, 'DAY_VOTING');
  assert.equal(vote.voiceChannel, undefined);
  assert.deepEqual(await clients[0].read('voicePeers'), []);
  const results = await finishPhase(vote.rev);
  assert.ok(results.every((s) => s.result && s.remainingMs === 0 && s.phase === 'GAME_OVER'));
  first.send({ type: 'leave' });
  await first.read('left');
  first.enqueue();
  assert.equal((await first.read('queue')).count, 1);
});

test('six humans receive private Classic roles, can resume and keep playing if seat one leaves', async (t) => {
  const connect = await openTable(t);
  const players = [];
  for (let i = 0; i < 6; i++) {
    const c = await connect();
    players.push(c);
    c.enqueue('classic');
    if (i < 5) await c.read('queue');
  }
  const views = await Promise.all(players.map((c) => c.read('state')));
  assert.equal(views[0].players.length, 6);
  assert.equal(views.filter((v) => v.role === 'WEREWOLF').length, 1);
  assert.ok(views.every((v) => v.players.every((p) => p.id === v.me || !p.role)));
  const ticket = await players[1].read('ticket');
  players[1].close();
  assert.equal((await players[0].read('state')).players[1].online, false);
  const resume = await connect();
  resume.send({ type: 'resume', ticket, code: views[1].code });
  const state = await resume.read('state');
  assert.equal(state.role, views[1].role);
  assert.ok(state.remainingMs <= views[1].remainingMs);
  players[0].send({ type: 'leave' });
  assert.equal((await resume.read('state')).players[0].online, false);
  for (const c of [resume, ...players.slice(2)]) c.send({ type: 'next', match: 1, rev: state.rev });
  let next;
  do {
    next = await resume.read('state');
  } while (next.rev === state.rev);
  assert.equal(next.phase, 'DAY_DISCUSSION');
});

test('server deadlines carry idle Quick Hunt players through the verdict', async (t) => {
  const connect = await openTable(t, { duration: (phase) => (phase === 'GAME_OVER' ? 0 : 90) });
  const a = await connect(),
    b = await connect(),
    c = await connect();
  for (const member of [a, b, c]) member.enqueue();
  for (const expected of ['NIGHT', 'DAY_DISCUSSION', 'DAY_VOTING', 'GAME_OVER']) {
    const state = await a.read('state');
    assert.equal(state.phase, expected);
  }
});
