import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, publicRecord } from './evidence.mjs';
import { suspect, reply, refineCommand } from './council.mjs';
import { Village } from './room.mjs';

const name = (id) => ({ p0: 'Ada', p1: 'Bo', p2: 'Cora', p3: 'Dale' })[id];
const view = {
  id: 'p0',
  role: 'VILLAGER',
  alive: ['p0', 'p1', 'p2', 'p3'],
  round: 1,
  pack: [],
  findings: [],
  name,
};
const zero = () => 0;
const line = (kind, target = 'p1', speaker = 'p3', round = 1, ballot = 1) => ({
  kind,
  target,
  speaker,
  round,
  ballot,
});

test('an accusation needs another witness to gain weight', () => {
  const score = (history) => assess(view, history, ['p1'], 'Detective', zero).score;
  const one = line('accuse');
  assert.equal(score([one, one, one]), score([one]));
  assert.ok(score([one, line('accuse', 'p1', 'p2')]) > score([one]));
  assert.equal(score([one, line('defend')]), score([line('defend')]));
});
test('reports can change across nights, incompatible claims are attributed', () => {
  const log = [line('clear'), line('expose', 'p1', 'p3', 2)];
  assert.deepEqual(publicRecord(log, name).notes, []);
  log.push(line('clear', 'p1', 'p3', 2), line('doctor', null, 'p3', 2));
  const notes = publicRecord(log, name).notes;
  assert.deepEqual(
    notes.map((n) => n.kind),
    ['conflict', 'switch'],
  );
  assert.ok(notes.every((n) => n.speaker === 'p3' && n.round === 2));
});
test('only the final pledge applies to the first ballot of that day', () => {
  const log = [
    line('promise'),
    line('promise', 'p2'),
    line('vote', 'p2'),
    line('vote', 'p1', 'p3', 1, 2),
    line('vote', 'p1', 'p3', 2),
  ];
  assert.deepEqual(
    publicRecord(log, name).notes.map((n) => n.kind),
    ['kept'],
  );
  assert.equal(publicRecord([line('promise'), line('vote', 'p2')], name).notes[0].kind, 'broken');
  assert.equal(publicRecord([line('promise'), line('vote', 'p2', 'p3', 2)], name).notes.length, 0);
});
test('a bot can abstain when every eligible player is cleared or allied', () => {
  const actor = {
    ...view,
    pack: ['p3'],
    lover: 'p2',
    findings: [{ type: 'investigation', targetId: 'p1', team: 'VILLAGE' }],
  };
  assert.equal(suspect(actor, [line('expose')], actor.alive, zero), null);
});
test('questions explain the previous target with attributed public evidence', () => {
  const actor = {
    ...view,
    role: 'SEER',
    findings: [{ type: 'investigation', targetId: 'p1', team: 'WEREWOLF' }],
  };
  const h = [line('promise', 'p2'), line('vote', 'p1'), line('accuse', 'p3', 'p0')];
  const answer = reply(actor, h, zero, 1, 'why');
  assert.equal(answer.target, 'p3');
  assert.match(answer.text, /Dale pledged to vote for Cora but voted for Bo/);
  assert.doesNotMatch(answer.text, /Seer|wolf/i);
  assert.equal(reply(actor, [], zero, 1, 'why').target, null);
  const later = [line('accuse', 'p1', 'p0'), line('expose', 'p1', 'p3')];
  assert.doesNotMatch(reply(view, later, zero, 1, 'why').text, /Dale/);
  assert.match(
    reply(view, [line('vote', 'p2', 'p0', 1, 2)], zero, 1, 'challenge').text,
    /Cora.*runoff/,
  );
});
test('the White Werewolf and last pair may vote against the pack but spare their partner', () => {
  const actor = { ...view, role: 'WEREWOLF', pack: ['p0', 'p1', 'p2'], lover: 'p2' };
  const pick = (extra) => suspect({ ...actor, ...extra }, [], ['p0', 'p1', 'p2'], zero);
  assert.equal(pick({}), null);
  assert.equal(pick({ role: 'WHITE_WEREWOLF' }), 'p1');
  assert.equal(pick({ objective: 'last-pair' }), 'p1');
});
test('Knight and Hunter use the council record when choosing a legal target', () => {
  for (const type of ['hunter-shot', 'knight-challenge']) {
    const actor = { ...view, legalTargetIds: ['p1', 'p2'] };
    const command = { type, targetId: 'p1' };
    assert.equal(refineCommand(command, actor, [line('expose', 'p2')], zero, 2).targetId, 'p2');
    assert.equal(refineCommand(command, actor, [line('expose', 'p2')], zero, 0).targetId, 'p1');
  }
});
test('a three-seat Quick Hunt cannot claim a nonexistent Scout or Doctor', () => {
  const g = new Village('QUICK1', { deck: 'quick', seats: 3 }, () => 0.3);
  g.join('Ada');
  g.handle('p0', { match: 1, type: 'start' });
  const send = (m) => g.handle('p0', { match: 1, rev: g.snapshot('p0').rev, ...m });
  send({ type: 'next' });
  for (const kind of ['claim', 'doctor', 'clear', 'expose'])
    assert.throws(() => send({ type: 'say', kind, target: 'p1' }), /absent/);
  send({ type: 'say', kind: 'accuse', target: 'p1' });
  assert.ok(g.history.every((l) => !['claim', 'doctor', 'clear', 'expose'].includes(l.kind)));
});
test('night choices respect investigations, public claims and legal targets', () => {
  const actor = {
    ...view,
    legalTargetIds: ['p1', 'p2'],
    findings: [{ type: 'investigation', targetId: 'p1', team: 'VILLAGE' }],
  };
  const choose = (role, actionType, h, extra = {}) =>
    refineCommand(
      { type: 'night-action', actionType, targetId: 'p1' },
      { ...actor, role, ...extra },
      h,
      zero,
      2,
    ).targetId;
  assert.equal(choose('SEER', 'SEER_INVESTIGATE', []), 'p2');
  const claims = [line('claim', null, 'p2')];
  assert.equal(choose('DOCTOR', 'DOCTOR_PROTECT', claims), 'p2');
  assert.equal(choose('WEREWOLF', 'WEREWOLF_KILL', claims), 'p2');
  assert.equal(choose('WEREWOLF', 'WEREWOLF_KILL', claims, { legalTargetIds: ['p1'] }), 'p1');
});
test('two identical ballots are recorded independently and the runoff creates no extra pledge verdict', () => {
  const g = new Village('BALLOT');
  const seats = Array.from({ length: 6 }, (_, i) => g.join('Player ' + i));
  const send = (id, m) => g.handle(id, { match: 1, rev: g.snapshot(id).rev, ...m });
  const next = () => seats.forEach((id) => send(id, { type: 'next' }));
  for (const id of seats.slice(1)) send(id, { type: 'ready' });
  send('p0', { type: 'start' });
  next();
  send('p0', { type: 'say', kind: 'promise', target: 'p1' });
  next();
  for (const ballot of [1, 2]) {
    assert.equal(g.view('p0').voteRound, ballot);
    seats.forEach((id, i) =>
      send(id, { type: 'act', action: 'Vote', targets: [i % 2 ? 'p0' : 'p1'] }),
    );
    next();
    assert.equal(
      g.history.filter((l) => l.kind === 'vote' && l.ballot === ballot && l.round === 1).length,
      6,
    );
  }
  assert.deepEqual(
    g.snapshot('p2').record.map((n) => n.kind),
    ['kept'],
  );
  assert.ok(!('record' in g.display()));
});
test('any player can free an offline seat only in the lobby', () => {
  const g = new Village('INN');
  for (const n of ['Ada', 'Bo', 'Cora']) g.join(n);
  const release = { type: 'release', match: 1, seat: 'p1' };
  assert.throws(() => g.handle('p0', release));
  g.people[1].online = false;
  g.handle('p2', release);
  assert.equal(g.join('Dale'), 'p1');
  assert.equal(g.name('p2'), 'Cora');
  for (const id of ['p1', 'p2']) g.handle(id, { type: 'ready', match: 1 });
  g.handle('p0', { type: 'start', match: 1 });
  g.people[1].online = false;
  assert.throws(() => g.handle('p0', { ...release, rev: g.snapshot('p0').rev }));
});
test('the Scout shares a village check before the only Quick Hunt ballot', () => {
  const scout = {
    ...view,
    quick: true,
    hasInvestigator: true,
    role: 'SCOUT',
    findings: [{ type: 'investigation', targetId: 'p1', team: 'VILLAGE', round: 1 }],
  };
  const report = reply(scout, [], () => 0.99, 1);
  assert.equal(report.kind, 'clear');
  assert.equal(report.target, 'p1');
  const listener = { ...view, quick: true, id: 'p2' };
  const score = (lines) => assess(listener, lines, ['p0'], 'Detective', zero).score;
  assert.ok(score([report]) < score([report, line('claim', null, 'p3')]));
});
