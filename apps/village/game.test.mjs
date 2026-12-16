import { villages } from './landscapes.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Village, catalog } from './room.mjs';
import { earnedSeal } from './campaign.mjs';
import { suspect } from './council.mjs';
import { createVillageServer } from './transport.mjs';
import { once } from 'node:events';
function create(options, seed = 88) {
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const g = new Village('TESTROOM', { solo: true, ...options }, rng);
  g.join('You');
  g.handle('p0', { type: 'start', match: 1 });
  return g;
}
test('village selection stays public and independent of clue rules across rematches', () => {
  for (const village of [-1, villages.length, 0.5, '2', true]) {
    assert.throws(() => create({ village }), /Invalid village/);
  }
  assert.equal(create({}).snapshot('p0').village, 0);
  for (let village = 0; village < villages.length; village++) {
    const g = create({ village, seats: 6, deck: 'classic' });
    assert.equal(g.snapshot('p0').village, village);
    assert.equal(g.display().village, village);
    assert.equal(g.snapshot('p0').explore, false);
    play(g);
    assert.equal(g.snapshot('p0').village, village);
  }
});
test('the world chart connects every village on two-way routes', () => {
  assert.equal(new Set(villages.map((v) => v.atlas.join())).size, villages.length);
  const seen = new Set([0]);
  for (const id of seen) {
    const {
      links,
      atlas: [x, y],
    } = villages[id];
    assert.ok(x > 0 && x < 1200 && y > 0 && y < 800);
    assert.ok(!links.includes(id) && links.length >= 2);
    assert.equal(new Set(links).size, links.length);
    for (const other of links) {
      assert.ok(villages[other].links.includes(id));
      seen.add(other);
    }
  }
  assert.equal(seen.size, villages.length);
});
function play(g) {
  for (let i = 0; i < 125; i++) {
    const v = g.snapshot('p0');
    const send = (m) => g.handle('p0', { ...m, rev: v.rev, match: v.match });
    if (v.result) {
      assert.ok(v.players.every((p) => p.role));
      assert.equal(v.winnerIds.includes('p0'), v.won);
      assert.deepEqual(g.display().winnerIds, v.winnerIds);
      send({ type: 'rematch' });
      assert.equal(g.snapshot('p0').phase, 'LOBBY');
      return;
    }
    assert.equal(v.recap.length, 0);
    assert.ok(!('winnerIds' in v));
    if (v.phase === 'DAY_DISCUSSION' && v.players[0].alive) {
      const target = v.players.find((p) => p.bot && p.alive);
      if (target) send({ type: 'say', kind: 'ask', target: target.id });
      if (v.canSearch) send({ type: 'search', place: 0 });
    }
    const a = v.actions[0];
    if (a && a.ids.length >= a.count) {
      const targets = a.ids
        .filter((x) => x !== 'p0')
        .concat(a.ids.filter((x) => x === 'p0'))
        .slice(0, a.count);
      send({ type: 'act', action: a.label, targets });
      const updated = g.snapshot('p0');
      if (updated.rev !== v.rev || updated.actions.some((x) => x.label !== a.label)) continue;
    }
    send({ type: 'next' });
  }
  assert.fail('Match failed to terminate');
}
test('night actions wait for explicit finishes and pack chat stays private for one turn', () => {
  for (const turnSeconds of [0, 14, 301, 30.1, '30', false])
    assert.throws(() => new Village('BAD', { turnSeconds }), /turn length/);
  const g = new Village('PRIVATE', {
    deck: 'custom',
    turnSeconds: 45,
    roles: ['WEREWOLF', 'WEREWOLF', 'SEER', 'DOCTOR', 'VILLAGER', 'VILLAGER'],
  });
  const ids = Array.from({ length: 6 }, (_, i) => g.join('Seat' + i));
  ids.forEach((id) => g.handle(id, { type: 'ready', match: 1 }));
  const [wolf, partner] = ids.filter((id) => g.snapshot(id).nightTeam);
  const villager = ids.find((id) => !g.snapshot(id).pack);
  const scope = { match: 1, rev: g.snapshot(wolf).rev };
  const chat = { ...scope, type: 'say', kind: 'chat', text: 'Meet at the oak' };
  g.handle(wolf, chat);
  assert.equal(g.snapshot(partner).lines.at(-1).text, chat.text);
  assert.equal(g.snapshot(villager).lines.length, 0);
  assert.equal(g.display().lines.length, 0);
  assert.throws(() => g.handle(villager, chat));
  g.handle(wolf, { ...scope, type: 'act', action: 'Hunt', targets: [villager] });
  assert.equal(g.snapshot(wolf).acted, true);
  assert.equal(g.snapshot(wolf).done, false);
  for (const id of ids.filter((x) => x !== wolf)) g.handle(id, { ...scope, type: 'next' });
  assert.equal(g.snapshot(partner).finished, 5);
  assert.equal(g.snapshot(wolf).phase, 'NIGHT');
  g.handle(wolf, { ...scope, type: 'next' });
  assert.equal(g.snapshot(wolf).phase, 'DAY_DISCUSSION');
  assert.ok(g.snapshot(partner).lines.every((line) => line.kind !== 'whisper'));
  assert.throws(() => g.handle(wolf, chat));
});

test('Quick Hunt ignores track search settings like native play', () => {
  for (const seats of [3, 4, 5]) {
    const g = create({ deck: 'quick', seats, explore: true });
    const v = g.snapshot('p0');
    g.handle('p0', { type: 'next', match: v.match, rev: v.rev });
    const day = g.snapshot('p0');
    assert.equal(day.phase, 'DAY_DISCUSSION');
    assert.equal(day.explore, false);
    assert.equal(day.canSearch, false);
    assert.throws(() =>
      g.handle('p0', { type: 'search', match: day.match, rev: day.rev, place: 0 }),
    );
  }
});

test('Quick Hunt shows the ballot elimination on every seat and the shared display', () => {
  for (const tie of [false, true]) {
    const g = new Village('BALLOT', { deck: 'quick', seats: 3 });
    const ids = ['Aster', 'Birch', 'Cedar'].map((name) => g.join(name));
    const send = (id, type, extra = {}) => {
      const { match, rev } = g.snapshot(id);
      g.handle(id, { type, match, rev, ...extra });
    };
    for (const id of ids.slice(1)) send(id, 'ready');
    send(ids[0], 'start');
    for (const id of ids) send(id, 'next');
    for (const id of ids) send(id, 'next');
    const targets = tie ? [1, 2, 0] : [1, 0, 0];
    for (const [i, id] of ids.entries())
      send(id, 'act', { action: 'Vote', targets: [ids[targets[i]]] });
    for (const id of ids) send(id, 'next');
    for (const v of [...ids.map((id) => g.snapshot(id)), g.display()]) {
      assert.equal(v.phase, 'GAME_OVER');
      assert.deepEqual(
        v.players.filter((p) => !p.alive).map((p) => p.id),
        tie ? [] : [ids[0]],
      );
    }
  }
});

for (const d of catalog.decks) {
  test('complete ' + d.id, () => {
    if (d.id === 'quick') {
      for (const seats of [3, 4, 5]) play(create({ seats, deck: d.id }));
      return;
    }
    for (const role of d.roles[d.min])
      play(create({ deck: d.id, seats: d.min, role, explore: true }));
    play(create({ deck: d.id, seats: 12 }, 123));
    play(create({ deck: d.id, seats: 16 }, 135));
  });
}
test('campaign seats, optional objectives and rematches use the story setup', () => {
  assert.equal(catalog.chapters.length, villages.length);
  assert.equal(new Set(catalog.chapters.map((c) => c.village)).size, villages.length);
  assert.equal(catalog.guestStages, 10);
  const setups = new Set();
  for (const [i, c] of catalog.chapters.entries()) {
    if (i) assert.ok(villages[catalog.chapters[i - 1].village].links.includes(c.village));
    setups.add(JSON.stringify([c.deck, c.seats, c.role, c.roles]));
    if (['two', 'three', 'inn', 'chapel', 'mill'].includes(c.goal)) assert.ok(c.explore);
  }
  assert.equal(setups.size, villages.length);
  for (const [chapter, story] of catalog.chapters.entries()) {
    const g = create({ chapter, role: 'VILLAGER', seats: 12 });
    const seat = g.snapshot('p0');
    assert.equal(seat.role, story.role);
    assert.equal(seat.village, story.village);
    assert.equal(seat.deck, story.deck);
    assert.equal(seat.players.length, story.seats);
    assert.equal(seat.explore, !!story.explore);
    assert.ok(!('seal' in seat));
    play(g);
    g.handle('p0', { type: 'start', match: 2 });
    assert.equal(g.snapshot('p0').role, story.role);
    assert.deepEqual(g.snapshot('p0').trails, []);
  }
  assert.throws(() => create({ chapter: catalog.chapters.length }), /Unknown chapter/);
});

test('story death choices use the real match and require an eliminated traveler', () => {
  const send = (g, type) => {
    const { match, rev } = g.snapshot('p0');
    g.handle('p0', { type, match, rev });
  };
  function fallen(options, seed) {
    const g = create(options, seed);
    for (let i = 0; i < 125; i++) {
      const v = g.snapshot('p0');
      if (!v.players[0].alive && !v.result) return g;
      if (v.result) break;
      send(g, 'next');
    }
    assert.fail('Expected a mid-match death');
  }
  for (const g of [create({ chapter: 0 }), fallen({}, 2)]) {
    for (const type of ['story_skip', 'story_restart']) assert.throws(() => send(g, type));
  }
  for (const [chapter, seed] of [
    [0, 1],
    [2, 3],
    [29, 5],
  ]) {
    const g = fallen({ chapter }, seed);
    const before = g.snapshot('p0');
    if (chapter === 2) assert.equal(before.phase, 'HUNTER_SHOT');
    const manual = fallen({ chapter }, seed);
    for (let i = 0; i < 125 && !manual.snapshot('p0').result; i++) send(manual, 'next');
    send(g, 'story_skip');
    const result = g.snapshot('p0');
    assert.equal(result.phase, 'GAME_OVER');
    assert.deepEqual(result, manual.snapshot('p0'));
    assert.throws(() => send(g, 'story_skip'));

    const retry = fallen({ chapter }, seed);
    send(retry, 'story_restart');
    const fresh = retry.snapshot('p0');
    assert.equal(fresh.match, before.match + 1);
    assert.equal(fresh.role, before.role);
    assert.equal(fresh.village, before.village);
    assert.equal(fresh.players.length, before.players.length);
    assert.ok(fresh.players.every((p) => p.alive));
    assert.equal(fresh.round, 1);
    assert.deepEqual(fresh.trails, []);
    assert.throws(() =>
      retry.handle('p0', { type: 'story_skip', match: before.match, rev: before.rev }),
    );
  }
});

test('seals require both the chapter objective and a win', () => {
  const view = {
    name: (id) => id,
    publicRoles: { p1: 'WEREWOLF' },
    alive: ['p1', 'p2'],
    winResult: { winnerIds: ['p0'] },
  };
  const decision = (type, ...targetIds) => ({
    kind: 'decision',
    actorId: 'p0',
    outcome: { type, targetIds },
  });
  const line = (kind, target = 'p1', round = 1) => ({ kind, target, speaker: 'p0', round });
  const timeline = [
    decision('cupid-link', 'p1', 'p2'),
    decision('fortune-check', 'p1', 'p2'),
    decision('fortune-check', 'p2', 'p3'),
  ];
  const history = [line('expose'), line('promise'), line('vote')];
  const trails = [{ place: 0 }, { place: 1 }, { place: 2 }];
  for (const { goal: role } of catalog.chapters) {
    assert.equal(earnedSeal(role, view, timeline, history, trails), true, role);
    assert.equal(earnedSeal(role, { ...view, winResult: null }, timeline, history, trails), false);
    assert.equal(earnedSeal(role, { ...view, alive: [] }, [], [], []), false);
  }
  assert.equal(
    earnedSeal(
      'pledge',
      view,
      [],
      [...history, line('promise', 'p1', 2), line('vote', 'p2', 2)],
      [],
    ),
    false,
  );
});

test('custom deck and private results', () => {
  const g = create({
    deck: 'custom',
    roles: ['VILLAGER', 'VILLAGER', 'VILLAGER', 'WEREWOLF', 'SEER', 'DOCTOR'],
  });
  const v = g.snapshot('p0');
  assert.ok(v.players.slice(1).every((p) => !p.role));
  assert.throws(() => g.handle('p0', { match: 1, rev: 0, type: 'next' }));
  assert.throws(() => g.handle('p1', { match: 1, rev: v.rev, type: 'next' }));
  play(g);
});
test('persuasion changes a ballot without overriding a private check', () => {
  const v = { id: 'p0', pack: [], round: 1, findings: [] };
  const pick = (h) => suspect(v, h, ['p1', 'p2'], () => 0.4, 1);
  const h = [{ speaker: 'p3', kind: 'expose', round: 1, target: 'p2' }];
  assert.equal(pick([]), 'p1');
  assert.equal(pick(h), 'p2');
  v.findings = [{ type: 'investigation', targetId: 'p1', team: 'WEREWOLF' }];
  assert.equal(pick(h), 'p1');
});
test('WebSocket seats, invalid actions, private views, reconnect and group play', async (t) => {
  const server = createVillageServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const sockets = [];
  t.after(() => {
    for (const s of sockets) s.close();
    server.close();
  });
  async function connect() {
    const ws = new WebSocket('ws://127.0.0.1:' + server.address().port);
    sockets.push(ws);
    const queue = [],
      wait = [];
    ws.onmessage = (e) => {
      const item = JSON.parse(e.data);
      if (wait.length) wait.shift()(item);
      else queue.push(item);
    };
    const read = () => (queue.length ? queue.shift() : new Promise((r) => wait.push(r)));
    await read();
    return { send: (m) => ws.send(JSON.stringify(m)), read, ws };
  }
  const a = await connect(),
    b = await connect();
  a.send({ type: 'create', name: 'Host', village: 23 });
  const { code } = await a.read();
  assert.equal((await a.read()).state.village, 23);
  const walk = { type: 'walk', match: 1, rev: 0, x: -4, z: 2 };
  a.send(walk);
  const lobbyScreen = await connect();
  lobbyScreen.send({ type: 'watch', code });
  await lobbyScreen.read();
  const screenState = (await lobbyScreen.read()).state;
  assert.equal(screenState.village, 23);
  assert.deepEqual(screenState.destinations, { p0: { x: -4, z: 2 } });
  lobbyScreen.send({ type: 'leave' });
  await lobbyScreen.read();
  b.send({ type: 'join', name: 'Guest', code });
  const { ticket } = await b.read();
  assert.deepEqual((await b.read()).state.destinations.p0, { x: -4, z: 2 });
  await a.read();
  // Mistspire extends 60 west and 94 east of its camp.
  b.send({ ...walk, x: -61, z: -25 });
  b.send({ ...walk, x: 72, z: -34 });
  assert.deepEqual(await a.read(), { walk: 'p1', x: 72, z: -34 });
  b.send({ type: 'ready', match: 1 });
  await b.read();
  await a.read();
  a.send({ type: 'start', match: 1 });
  let v = (await a.read()).state;
  const other = (await b.read()).state;
  assert.equal(other.village, 23);
  assert.equal(other.players[0].role, '');
  assert.equal(v.players[1].role, '');
  const display = await connect();
  display.send({ type: 'watch', code });
  await display.read();
  const publicView = (await display.read()).state;
  assert.ok(publicView.display && !publicView.role);
  assert.deepEqual(publicView.destinations, {});
  display.send({ type: 'leave' });
  await display.read();
  a.send({ ...walk, rev: v.rev });
  a.send(walk);
  a.send({ type: 'pause', rev: v.rev, match: 1 });
  assert.match((await a.read()).error, /during the day/);
  display.send({ type: 'watch', code });
  await display.read();
  assert.deepEqual((await display.read()).state.destinations, {});
  display.send({ type: 'next', match: 1, rev: v.rev });
  assert.match((await display.read()).error, /read-only/);
  display.send({ type: 'leave' });
  await display.read();
  b.ws.close();
  await a.read();
  const c = await connect();
  c.send({ type: 'resume', code, ticket });
  await c.read();
  assert.equal((await c.read()).state.role, other.role);
  await a.read();
  for (let i = 0; i < 80 && !v.result; i++) {
    const m = { type: 'next', match: 1, rev: v.rev };
    a.send(m);
    await a.read();
    c.send(m);
    v = (await a.read()).state;
    await c.read();
  }
  assert.ok(v.result);
  a.send({ type: 'rematch', match: 1, rev: v.rev });
  assert.equal((await a.read()).state.match, 2);
  await c.read();
  c.ws.close();
  assert.equal((await a.read()).state.players[1].online, false);
  a.send({ type: 'release', match: 2, seat: 'p1' });
  assert.equal((await a.read()).state.players.length, 1);
  const replacement = await connect();
  replacement.send({ type: 'join', code, name: 'Cora' });
  await replacement.read();
  assert.equal((await replacement.read()).state.me, 'p1');
  assert.equal((await a.read()).state.players[1].name, 'Cora');
  replacement.ws.close();
  await a.read();
  const returning = await connect();
  returning.send({ type: 'resume', code, ticket });
  assert.match((await returning.read()).error, /unavailable/);
  a.send({ type: 'release', match: 2, seat: 'p1' });
  await a.read();
  a.send({ type: 'start', match: 2 });
  assert.equal((await a.read()).state.players[1].bot, true);
});
test('a bot answers an accusation. Yesterday’s votes keep their original round', () => {
  const g = create({ role: 'WEREWOLF' });
  const send = (m) => g.handle('p0', { ...m, match: 1, rev: g.snapshot('p0').rev });
  send({ type: 'next' });
  const before = g.snapshot('p0');
  assert.equal(before.phase, 'DAY_DISCUSSION');
  send({ type: 'say', kind: 'accuse', target: 'p1' });
  const after = g.snapshot('p0');
  assert.equal(after.lines.length, before.lines.length + 2);
  assert.equal(after.lines.at(-1).speaker, 'p1');
  send({ type: 'next' });
  send({ type: 'act', action: 'Vote', targets: ['p1'] });
  assert.ok(g.display().lines.every((line) => line.kind !== 'vote'));
  send({ type: 'next' });
  assert.ok(
    g.snapshot('p0').lines.some((l) => l.kind === 'vote' && l.speaker === 'p0' && l.round === 1),
  );
});

test('public exchange IDs survive repeated statements, chat filtering and log truncation', () => {
  const g = create({ role: 'WEREWOLF' });
  const send = (m) => g.handle('p0', { ...m, match: 1, rev: g.snapshot('p0').rev });
  send({ type: 'say', kind: 'chat', text: 'private pack message' });
  assert.equal(g.snapshot('p0').lines.at(-1).seq, undefined);
  assert.deepEqual(g.display().lines, []);
  send({ type: 'next' });
  send({ type: 'say', kind: 'chat', text: 'public message' });
  for (let i = 0; i < 11; i++) send({ type: 'say', kind: 'ask', target: 'p1' });
  const lines = g.snapshot('p0').lines;
  assert.equal(new Set(lines.map((x) => x.seq)).size, lines.length);
  assert.deepEqual(g.display().lines, lines.filter((x) => x.kind !== 'chat').slice(-20));
  assert.deepEqual(g.snapshot('p0').lines, lines);
});

test('private clues stay private, and search results can only be collected once', () => {
  const g = create({ role: 'WEREWOLF', explore: true });
  const send = (m) => g.handle('p0', { ...m, match: 1, rev: g.snapshot('p0').rev });
  send({ type: 'say', kind: 'chat', text: 'pack secret' });
  assert.equal(g.snapshot('p1').lines.length, 0);
  send({ type: 'act', action: 'Hunt', targets: ['p1'] });
  send({ type: 'next' });
  send({ type: 'search', place: 0 });
  assert.equal(g.snapshot('p0').canSearch, false);
  assert.throws(() => send({ type: 'search', place: 2 }));
  assert.ok(g.snapshot('p0').facts.some((s) => s.startsWith('Tracks')));
  assert.ok(!g.snapshot('p1').facts.some((s) => s.startsWith('Tracks')));
  const trails = structuredClone(g.snapshot('p0').trails);
  assert.equal(trails[0].place, 0);
  assert.equal(trails[0].round, 1);
  assert.deepEqual(g.snapshot('p1').trails, []);
  assert.ok(!('trails' in g.display()));
  assert.throws(() => send({ type: 'say', kind: 'accuse', target: 'p0' }));
  for (let i = 0; i < 6 && !g.snapshot('p0').canSearch; i++) send({ type: 'next' });
  assert.deepEqual(g.snapshot('p0').trails, trails);
  send({ type: 'search', place: 2 });
  assert.equal(g.snapshot('p0').trails.length, 2);
  assert.equal(g.snapshot('p0').trails.at(-1).round, 2);
  g.reset();
  assert.equal(g.trails.size, 0);
});

test('pack special roles can spend their extra ability independently', () => {
  for (const [role, deck, action] of [
    ['ALPHA_WEREWOLF', 'alpha-werewolf', 'Convert'],
    ['BEAUTY_WEREWOLF', 'beauty-werewolf', 'Charm'],
  ]) {
    const g = create({ role, deck });
    const v = g.snapshot('p0');
    g.handle('p0', { type: 'act', action: 'Pass hunt', targets: [], match: 1, rev: v.rev });
    assert.equal(g.snapshot('p0').actions[0].label, action);
    assert.throws(() =>
      g.handle('p0', { type: 'act', action: 'Pass hunt', targets: [], match: 1, rev: v.rev }),
    );
  }
});

test('reconnecting guests retain their own role and cannot advance another seat', () => {
  const g = new Village('FRIENDS');
  g.join('Aster');
  g.join('Clover');
  g.handle('p1', { type: 'ready', match: 1 });
  g.handle('p0', { type: 'start', match: 1 });
  const v = g.snapshot('p1');
  g.handle('p0', { type: 'next', match: 1, rev: v.rev });
  assert.equal(g.snapshot('p1').rev, v.rev);
  g.people[1].online = false;
  g.maybeAdvance();
  assert.ok(g.snapshot('p0').rev > v.rev);
  assert.equal(g.snapshot('p1').role, v.role);
  assert.throws(() => g.handle('p1', { type: 'next', match: 1, rev: v.rev }));
});

test('display projection never inherits the facilitator role, findings, or private channels', () => {
  const g = new Village('WATCHERS');
  g.join('Aster');
  g.handle('p0', { type: 'start', match: 1 });
  const v = g.display();
  for (const key of ['role', 'roleName', 'pack', 'actions', 'won', 'facts', 'recap', 'prompt'])
    assert.ok(!(key in v));
  assert.ok(v.players.every((p) => !('role' in p)));
  assert.throws(() => g.handle('p0', { type: 'pause', match: 1, rev: v.rev }));
  g.handle('p0', { type: 'next', match: 1, rev: v.rev });
  const rev = g.display().rev;
  g.handle('p0', { type: 'pause', match: 1, rev });
  assert.equal(g.display().paused, true);
  assert.throws(() => g.handle('p0', { type: 'next', match: 1, rev }));
  g.handle('p0', { type: 'resume_turn', match: 1, rev });
  assert.equal(g.display().paused, false);
});
