import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';

export class Client {
  times = [];
  constructor(url) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.error) this.error = m.error;
      if (m.state) this.state = m.state;
      if (m.pools) this.pools = m.pools;
      if (m.challenge) this.challenge = m.challenge;
      if (m.leaders) this.standings = m;
    });
    this.ws.on('error', (err) => (this.error = err.message));
    this.ws.on('close', () => (this.error ??= 'Connection closed'));
  }
  async until(test) {
    const deadline = Date.now() + 6000;
    while (!test(this.state)) {
      if (this.error) throw Error(this.error);
      if (Date.now() > deadline) throw Error('Timeout waiting for ' + test);
      await delay(2);
    }
  }
  async send(msg) {
    // Pace fast-forwarded clients within the normal per-player command limit.
    if (this.times.length === 35) {
      const ms = this.times.shift() + 1050 - Date.now();
      if (ms > 0) await delay(ms);
    }
    this.times.push(Date.now());
    if (this.error) throw Error(this.error);
    // A successful command can leave the sender's snapshot unchanged.
    const ack = once(this.ws, 'pong', { signal: AbortSignal.timeout(6000) });
    this.ws.send(JSON.stringify(msg));
    this.ws.ping();
    await ack;
    if (this.error) throw Error([this.state?.me, msg.type, msg.action, this.error].join(' '));
  }
  close() {
    this.ws.close();
  }
}

function check(r, clients, online) {
  const ref = clients[0].state;
  const roster = (s) => s.players.map((p) => [p.id, p.alive, p.bot]);
  assert.equal(new Set(ref.players.map((p) => p.id)).size, r.seats);
  assert.equal(ref.players.filter((p) => !p.bot).length, r.clients);
  for (const { state: s } of clients) {
    assert.equal(s.code, ref.code);
    assert.equal(s.seats, r.seats);
    assert.equal(s.deck, r.deck);
    if (s.deck === 'quick') assert(!s.explore && !s.canSearch, 'Unexpected Quick Hunt tracks');
    assert.equal(s.phase, ref.phase);
    assert.equal(s.rev, ref.rev);
    assert.equal(!!s.matched, online);
    assert(s.players.some((p) => p.id === s.me && !p.bot && p.online));
    assert.deepEqual(roster(s), roster(ref));
    if (s.phase === 'GAME_OVER') {
      assert(s.winner && s.result && s.players.every((p) => p.role), 'Incomplete result');
      assert.equal(s.winner, ref.winner);
      assert.equal(s.result, ref.result);
      assert.deepEqual(s.winnerIds, ref.winnerIds);
      assert.deepEqual(
        s.players.map((p) => p.role),
        ref.players.map((p) => p.role),
      );
      assert(s.winnerIds.every((id) => s.players.some((p) => p.id === id)));
      assert.equal(s.won, s.winnerIds.includes(s.me));
    } else {
      if (online) assert(s.remainingMs > 0);
      if (!r.steps)
        assert(
          s.players.every((p) => !p.role || p.id === s.me),
          'Early role reveal',
        );
    }
  }
}
export async function playToEnd(r, clients, online) {
  let seed = r.seed;
  const index = (n) =>
    (((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * n) | 0;
  const pick = (xs) => xs[index(xs.length)];
  for (let step = 0; step < 220; step++) {
    const v = clients[0].state;
    const { phase, rev, match, round } = v;
    Object.assign(r, { phase, round, steps: step });
    check(r, clients, online);
    if (phase === 'GAME_OVER') {
      if (v.deck === 'quick') {
        // These test clients all vote and have unique names. Check the published ballot.
        const votes = v.recap.map((line) => line.split(' voted for ')[1]);
        const counts = v.players.map((p) => votes.filter((name) => name === p.name).length);
        const leaders = v.players.filter((p, i) => counts[i] === Math.max(...counts));
        const out = leaders.length === 1 ? leaders[0] : null;
        assert.deepEqual(
          v.players.filter((p) => !p.alive),
          out ? [out] : [],
        );
        assert.equal(v.winner, out?.role === 'WEREWOLF' ? 'VILLAGE' : 'WEREWOLF');
      }
      r.winner = v.winner;
      r.reason = v.result;
      r.survivors = v.players.filter((p) => p.alive).length;
      return;
    }

    if (phase === 'DAY_DISCUSSION') {
      const living = clients.filter((c) =>
        c.state.players.some((p) => p.id === c.state.me && p.alive),
      );
      for (const c of living.slice(0, 2)) {
        const s = c.state;
        const others = s.players.filter((p) => p.alive && p.id !== s.me);
        if (s.canSearch) {
          await c.send({ type: 'search', place: index(3), match, rev });
          assert(!c.state.canSearch);
          r.searches++;
        }
        if (others.length) {
          await c.send({
            type: 'say',
            kind: pick(['ask', 'accuse', 'why', 'defend', 'promise']),
            target: pick(others).id,
            match,
            rev,
          });
          r.statements++;
        }
      }
    }
    let advanced = false;
    for (const c of clients) {
      const actions = c.state.actions;
      if (!actions.length) continue;
      const { label, ids, count } = pick(actions);
      const available = [...new Set(ids)];
      assert(available.length >= count, 'Insufficient targets for ' + label);
      const targets = Array.from(
        { length: count },
        () => available.splice(index(available.length), 1)[0],
      );
      await c.send({ type: 'act', action: label, targets, match, rev });
      r.actions[label] = (r.actions[label] ?? 0) + 1;
      if (c.state.rev !== rev) {
        advanced = true;
        break;
      }
    }
    if (!advanced)
      await Promise.all(
        clients.filter((c) => !c.state.done).map((c) => c.send({ type: 'next', match, rev })),
      );
    await Promise.all(clients.map((c) => c.until((s) => s.rev > rev)));
  }
  throw Error('Phase limit exceeded');
}
