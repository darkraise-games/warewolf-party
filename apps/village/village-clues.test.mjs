import test from 'node:test';
import assert from 'node:assert/strict';
import { Village } from './room.mjs';

const cards = [
  'WEREWOLF',
  'MEDIUM',
  'BELLKEEPER',
  'CARTOGRAPHER',
  'ARCHIVIST',
  'VILLAGER',
  'VILLAGER',
  'VILLAGER',
];
test('new village powers stay private across a hunt, ballot and séance', () => {
  let seed = 123;
  const g = new Village(
    'MOONFALL',
    { deck: 'custom', roles: cards, seats: 8 },
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  );
  const ids = cards.map((_, i) => g.join('Seat' + i));
  for (const p of g.people) p.ready = true;
  g.start();
  const find = (role) => ids.find((id) => g.snapshot(id).role === role);
  const wolf = find('WEREWOLF'),
    medium = find('MEDIUM'),
    bell = find('BELLKEEPER'),
    map = find('CARTOGRAPHER'),
    clerk = find('ARCHIVIST');
  const villagers = ids.filter((id) => g.snapshot(id).role === 'VILLAGER');
  assert.equal(new Set([wolf, medium, bell, map, clerk]).size, 5);
  const submit = (id, type, extra = {}) =>
    g.handle(id, { type, match: g.match, rev: g.snapshot(id).rev, ...extra });
  const act = (id, action, ...targets) => submit(id, 'act', { action, targets });
  const advance = () => ids.forEach((id) => submit(id, 'next'));
  assert.equal(g.snapshot(medium).actions.length, 0);
  const ends = ids.filter((id) => id !== map);
  const from = ends[0],
    to = ends.at(-1);
  assert.throws(() => act(map, 'Survey', from, from));
  act(map, 'Survey', from, to);
  assert.throws(() => act(map, 'Survey', from, to));
  act(wolf, 'Hunt', villagers[0]);
  advance();
  assert.equal(g.snapshot(map).phase, 'DAY_DISCUSSION');
  const range = ids.slice(ids.indexOf(from) + 1, ids.indexOf(to));
  assert.ok(
    g
      .snapshot(map)
      .facts.some((f) => f.includes('Between') && f.endsWith(String(Number(range.includes(wolf))))),
  );
  const living = ids.filter((id) => id !== villagers[0]);
  const i = living.indexOf(bell);
  const neighbors = [living.at(i - 1), living[(i + 1) % living.length]];
  assert.ok(
    g.snapshot(bell).facts.some((f) => f.includes('Wolves ' + Number(neighbors.includes(wolf)))),
  );
  advance();
  for (const id of living) if (id !== villagers[1]) act(id, 'Vote', villagers[1]);
  advance();
  assert.ok(
    g
      .snapshot(clerk)
      .facts.some((f) => f.endsWith('Wolf votes for ' + g.name(villagers[1]) + ' · 1')),
  );
  assert.throws(() => act(medium, 'Commune', wolf));
  act(medium, 'Commune', villagers[0]);
  advance();
  assert.ok(g.snapshot(medium).facts.some((f) => f.endsWith(g.name(villagers[0]) + ' · Villager')));
  assert.deepEqual(g.snapshot(villagers[2]).facts, []);
  assert.equal(g.display().facts, undefined);
  assert.ok(g.snapshot(villagers[2]).players.every((p) => !p.role || p.id === villagers[2]));
});
test('capacity and custom role constraints stay enforced', () => {
  assert.throws(() => new Village('NO', { deck: 'classic', seats: 17 }), /deck size/);
  assert.throws(
    () => new Village('NO', { deck: 'custom', roles: [...cards, 'MEDIUM'], seats: 9 }),
    /special role/,
  );
});
