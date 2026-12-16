// Exercise player-facing commands. Only the production authority controls NPCs and deals.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { Client, playToEnd } from './bot_player.mjs';
import { catalog } from './room.mjs';
import { createVillageServer } from './transport.mjs';
import { pools } from './matchmaking.mjs';

const mode = process.argv[2];
const ranges = { web: [281, 400], hosted: [401, 700], matched: [701, 1000] };
assert(Object.hasOwn(ranges, mode), 'Specify web, hosted or matched');
const [first, last] = ranges[mode];
const quickOnly = process.argv[3] === '--quick';
const start = quickOnly ? first : Number(process.argv[3] ?? first),
  end = Number(process.argv[4] ?? last);
assert(
  Number.isInteger(start) && Number.isInteger(end) && start >= first && start <= end && end <= last,
);
const online = mode === 'matched';
const folder = '.superpowers/matches';
mkdirSync(folder, { recursive: true });
const file =
  folder +
  '/' +
  mode +
  (quickOnly ? '-quick' : process.argv[3] ? '-' + start + '-' + end : '') +
  '.jsonl';
writeFileSync(file, '');

function plan(id) {
  const i = id - first,
    seats = 3 + (i % 14);
  const legal = catalog.decks.filter((d) => d.id !== 'quick' && d.min <= seats);
  const deck = seats < 6 ? 'quick' : legal[(Math.floor(i / 14) + seats * 5) % legal.length].id;
  const pool = pools[i % pools.length];
  return {
    id,
    mode,
    seats: online ? pool.seats : seats,
    deck: online ? pool.deck : deck,
    clients: online ? pool.seats : mode === 'web' ? 1 : [seats, 2, Math.ceil(seats / 2)][i % 3],
    difficulty: online ? 1 : (i + Math.floor(i / 14)) % 3,
    explore: !online && i % 4 < 2,
    seed: 730000 + id - 1,
    actions: {},
    searches: 0,
    statements: 0,
  };
}

class Local {
  async send(msg) {
    const reply = JSON.parse(window.hollowLocal.request(JSON.stringify(msg)));
    if (reply.error) throw Error(msg.type + ' ' + reply.error);
    this.state = reply.state;
  }
  async until(test) {
    assert(test(this.state), 'Local phase stalled');
  }
  close() {}
}

async function begin(r, clients) {
  const [host, ...others] = clients;
  const { seats, deck, difficulty, explore } = r;
  if (mode !== 'web') await Promise.all(clients.map((c) => c.until(() => c.pools)));
  if (online) {
    assert(clients.every((c) => c.pools.some((p) => p.deck === deck && p.seats === seats)));
    await Promise.all(
      clients.map((c, i) => c.send({ type: 'queue', deck, name: 'Guest' + i, skin: i % 12 })),
    );
  } else {
    await host.send({
      type: 'create',
      solo: mode === 'web',
      name: 'Host',
      deck,
      seats,
      difficulty,
      explore,
    });
    const code = host.state.code;
    await Promise.all(
      others.map((c, i) => c.send({ type: 'join', name: 'Guest' + i, skin: (i + 1) % 12, code })),
    );
    await Promise.all(
      others.map((c) => c.send({ type: 'ready', match: c.state.match, rev: c.state.rev })),
    );
    await host.send({
      type: mode === 'web' ? 'start' : 'ready',
      match: host.state.match,
      rev: host.state.rev,
    });
  }
  await Promise.all(clients.map((c) => c.until((s) => s && s.phase !== 'LOBBY')));
  assert.equal(new Set(clients.map((c) => c.state.me)).size, clients.length);
}

let server, url;
if (mode === 'web') {
  // Only the DOM hooks for microphone events are stubbed. Use the real Web bridge.
  globalThis.window = { addEventListener() {} };
  globalThis.document = { addEventListener() {} };
  globalThis.navigator ??= {};
  await import('./local.mjs');
} else {
  server = createVillageServer(null, { matchmaking: online });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'ws://127.0.0.1:' + server.address().port;
}

let failed = 0,
  attempted = 0;
try {
  for (let id = start; id <= end; id++) {
    const r = plan(id);
    if (quickOnly && r.deck !== 'quick') continue;
    attempted++;
    const t = performance.now();
    const clients = Array.from({ length: r.clients }, () =>
      server ? new Client(url) : new Local(),
    );
    try {
      await begin(r, clients);
      await playToEnd(r, clients, online);
      await Promise.all(clients.map((c) => c.send({ type: 'leave' })));
    } catch (e) {
      r.error = e.message;
      if (++failed <= 4) console.error(r.id, r.deck, r.seats, r.phase, e.stack);
    } finally {
      for (const c of clients) c.close();
    }
    r.ms = Math.round(performance.now() - t);
    appendFileSync(file, JSON.stringify(r) + '\n');
    if (attempted % 25 === 0) console.log(mode, attempted, 'attempted,', failed, 'errors');
  }
} finally {
  server?.close();
}
console.log(mode, attempted, 'total,', failed, 'errors');
if (failed || !attempted) process.exitCode = 1;
