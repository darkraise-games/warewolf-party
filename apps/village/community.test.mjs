import { once } from 'node:events';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillageServer } from './transport.mjs';
import { createManagement } from './management.mjs';
import { community } from './community.mjs';
import { communityCore } from './community-core.mjs';
const rankKey = randomBytes(32).toString('hex');

async function host(t) {
  const folder = mkdtempSync(join(tmpdir(), 'village-test-'));
  const file = join(folder, 'state.json');
  const game = createVillageServer(null, { matchmaking: true, rankKey, file });
  const admin = createManagement(game.management);
  const clients = [];
  t.after(() => {
    for (const ws of clients) ws.close();
    admin.close();
    game.close();
    rmSync(folder, { recursive: true, force: true });
  });
  for (const server of [game, admin]) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  const root = 'http://127.0.0.1:' + admin.address().port;
  const action = (data) =>
    fetch(root + '/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: root },
      body: JSON.stringify(data),
    }).then((r) => r.json());
  async function client() {
    const ws = new WebSocket('ws://127.0.0.1:' + game.address().port);
    clients.push(ws);
    const inbox = [];
    const guest = randomBytes(32).toString('hex');
    ws.onmessage = (e) => inbox.push(JSON.parse(e.data));
    const send = (m) => ws.send(JSON.stringify({ guest, ...m }));
    async function read(key, ok = () => true) {
      const until = Date.now() + 4000;
      while (Date.now() < until) {
        const i = inbox.findIndex((m) => Object.hasOwn(m, key) && ok(m[key]));
        if (i >= 0) return inbox.splice(i, 1)[0][key];
        await new Promise((resolve) => setTimeout(resolve, 6));
      }
      throw Error('Missing ' + key + ' ' + inbox.filter((m) => m.error).map((m) => m.error));
    }
    const challenge = await read('challenge');
    return { send, read, challenge, guest };
  }
  return { client, game, action, root, file };
}

test('management isolates private state, resolves reports and can pause queues and close a room', async (t) => {
  const { client, game, action, root, file } = await host(t);
  assert.equal((await fetch(root)).status, 200);
  assert.equal((await fetch(root + '/state', { method: 'POST' })).status, 403);
  const a = await client(),
    b = await client(),
    c = await client();
  a.send({ type: 'create', name: 'Aster', look: 73, outfit: 5, accessory: 3 });
  const { code } = await a.read('state');
  b.send({ type: 'join', code, name: 'Pine', look: 200, outfit: -1, accessory: 99 });
  const state = await a.read('state', (s) => s.players.length === 2);
  assert.equal(state.players[0].look, 73);
  assert.equal(state.players[0].outfit, 5);
  assert.equal(state.players[0].accessory, 3);
  assert.equal(state.players[1].outfit, 0);
  assert.equal(state.players[1].accessory, 0);
  assert.ok(!('look' in state.players[1]));
  const target = { code, seat: 'p1', match: 1, member: state.players[1].member };
  a.send({ ...target, type: 'block', enabled: true });
  assert.ok((await a.read('state')).players[1].blocked);
  a.send({ ...target, type: 'report', reason: 'Disruption' });
  await a.read('notice', (x) => x.includes('Report'));
  const snap = game.management.snapshot();
  assert.equal(snap.reports[0].reason, 'Disruption');
  assert.doesNotMatch(JSON.stringify(snap), /ticket|whisper|role|member|guest|challenge|audio/i);
  const result = await action({ action: 'suspend', id: snap.reports[0].id });
  assert.equal(result.bans[0].name, 'Pine');
  assert.equal(community({ file }).summary().bans.length, 1);
  await b.read('left');
  b.send({ type: 'queue', deck: 'quick' });
  assert.match(await b.read('error'), /Suspended/);
  await action({ action: 'restore', id: result.bans[0].id });
  c.send({ type: 'queue', deck: 'quick' });
  await c.read('queue');
  await action({ action: 'queues', enabled: false });
  assert.match(await c.read('error'), /paused/);
  const closed = await action({ action: 'close', code, created: snap.rooms[0].created });
  assert.equal(closed.rooms.length, 0);
  assert.equal(await a.read('left'), true);
});

test('blocked people can each find a different table', async (t) => {
  const { client } = await host(t);
  const a = await client(),
    b = await client(),
    c = await client(),
    d = await client();
  a.send({ type: 'create', name: 'Aster' });
  const { code } = await a.read('state');
  b.send({ type: 'join', code, name: 'Pine' });
  await b.read('state');
  const v = await a.read('state');
  a.send({ type: 'block', seat: 'p1', member: v.players[1].member, match: 1, code, enabled: true });
  await a.read('state');
  a.send({ type: 'leave' });
  assert.deepEqual(
    (await b.read('state')).players.map((p) => p.id),
    ['p1'],
  );
  b.send({ type: 'leave' });
  await Promise.all([a.read('left'), b.read('left')]);
  for (const x of [a, b, c, d]) {
    x.send({ type: 'queue', deck: 'quick' });
    if (x !== d) await x.read('queue');
  }
  const tables = await Promise.all([a, c, d].map((x) => x.read('state')));
  assert.ok(tables.every((s) => s.code === tables[0].code));
  assert.equal((await b.read('queue', (q) => q.count === 1)).seats, 3);
});

test('six verified seats receive one persistent result from the server and no private stats enter ranked play', async (t) => {
  const { client, game, file } = await host(t);
  const people = await Promise.all(Array.from({ length: 6 }, () => client()));
  function joinRanked(p, i) {
    const body = Buffer.from(
      JSON.stringify({
        id: 'id' + i,
        name: 'User' + i,
        until: Date.now() + 60000,
        challenge: p.challenge,
      }),
    ).toString('base64url');
    const pass = body + '.' + createHmac('sha256', rankKey).update(body).digest('base64url');
    p.send({ type: 'queue', deck: 'ranked', pass, rating: 50000 });
  }
  people[0].send({ type: 'queue', deck: 'ranked' });
  assert.match(await people[0].read('error'), /Sign in/);
  joinRanked(people[0], 0);
  await people[0].read('queue');
  joinRanked(people[1], 0);
  assert.match(await people[1].read('error'), /Already/);
  people.slice(1).forEach((p, i) => joinRanked(p, i + 1));
  const initial = await Promise.all(people.map((p) => p.read('state')));
  const wolf = initial.find((v) => v.role === 'WEREWOLF').me;
  let s = initial[0];
  assert.ok(s.ranked);
  for (let i = 0; i < 80 && s.phase !== 'GAME_OVER'; i++) {
    for (const [i, p] of people.entries()) {
      if (s.phase === 'DAY_VOTING' && initial[i].me !== wolf)
        p.send({ type: 'act', action: s.actions[0].label, targets: [wolf], rev: s.rev, match: 1 });
      p.send({ type: 'next', rev: s.rev, match: 1 });
    }
    s = await people[0].read('state', (v) => v.rev > s.rev);
  }
  assert.equal(s.phase, 'GAME_OVER');
  assert.equal(s.rating.value, s.won ? 1006 : 970);
  people[0].send({ type: 'leave' });
  await people[0].read('left');
  people[0].send({ type: 'leaders' });
  const board = await people[0].read('leaders');
  assert.equal(board.length, 6);
  assert.ok(board.every((row) => row.played === 1));
  assert.deepEqual(board, game.management.snapshot().board);
  assert.deepEqual(board, community({ file, rankKey }).board());
});

test('each team outcome balances, including forfeited wins and draws', () => {
  for (const [winners, forfeits, expected] of [
    [[0], [], [30, -6, -6, -6, -6, -6]],
    [[1, 2, 3, 4, 5], [], [-30, 6, 6, 6, 6, 6]],
    [[1, 2, 3, 4, 5], [5], [-24, 12, 12, 12, 12, -24]],
    [[0], [0], [-30, 6, 6, 6, 6, 6]],
    [[], [], [0, 0, 0, 0, 0, 0]],
  ]) {
    const g = community({ rankKey });
    const members = new Map(expected.map((_, i) => [i, { id: 'u' + i, name: 'User' + i }]));
    const room = { game: { code: 'TEST' }, ranked: true, members, forfeits: new Set(forfeits) };
    assert.deepEqual(g.board(), []);
    g.settle(room, winners);
    g.settle(room, winners);
    assert.deepEqual(
      Object.values(room.result).map((r) => r.delta),
      expected,
    );
    const board = g.board();
    assert.equal(
      board.reduce((total, p) => total + p.rating, 0),
      6000,
    );
    assert.equal(
      board.reduce((total, p) => total + p.wins, 0),
      winners.filter((i) => !forfeits.includes(i)).length,
    );
    assert(board.every((p) => p.played === 1));
  }
});

test('legacy scores share ranks across pages and hidden players do not count', () => {
  const ladder = Object.fromEntries(
    Array.from({ length: 53 }, (_, i) => [
      'u' + i,
      {
        name: 'Player' + i,
        rating: i === 52 ? 984 : 1016,
        wins: i % 2,
        played: 3,
      },
    ]),
  );
  const g = communityCore({
    ranked: true,
    load: () => ({ ladder, bans: { u0: 'Player0' }, events: [] }),
    admit: () => ({ id: 'u52' }),
  });
  const first = g.leaders({}, {});
  assert.equal(first.total, 52);
  assert(!Object.hasOwn(first, 'personal'));
  assert(first.leaders.every((p) => p.rank === 1));
  const last = g.leaders({}, { page: 2, pass: 'fixture' });
  assert.deepEqual(
    last.leaders.map((p) => p.rank),
    [1, 52],
  );
  assert.deepEqual(last.personal, { ...ladder.u52, rank: 52 });
  g.review({ action: 'restore', id: 'u0' });
  assert.equal(g.leaders({}, { page: 2 }).leaders.at(-1).rank, 53);
  assert(!Object.hasOwn(ladder.u52, 'rank'));
});
