import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createVillageServer } from './transport.mjs';
import { relayVoice, resetVoice, voiceChannel } from './voice.mjs';

const audio = Buffer.alloc(1600, 0x26).toString('base64');
const base = { code: 'PARTY', match: 1, rev: 4 };

test('the authority separates living council and spirits and closes voice for silent phases', () => {
  const seat = {
    me: 'p0',
    players: [{ id: 'p0', alive: true, online: true }],
    phase: 'DAY_DISCUSSION',
  };
  assert.equal(voiceChannel(seat), 'Council');
  seat.players[0].alive = false;
  assert.equal(voiceChannel(seat), 'Spirits');
  for (const phase of ['NIGHT', 'DAY_VOTING', 'HUNTER_SHOT', 'WITCH_ACTION', 'CUPID_LINK'])
    assert.equal(voiceChannel({ ...seat, phase }), '');
  for (const phase of ['LOBBY', 'DAY_DISCUSSION', 'GAME_OVER']) {
    assert.equal(voiceChannel({ ...seat, phase }, true), '');
    for (const key of ['paused', 'solo', 'display'])
      assert.equal(voiceChannel({ ...seat, phase, [key]: true }), '');
  }
  assert.equal(voiceChannel({ ...seat, phase: 'GAME_OVER' }), 'Party');
});

test('voice respects opt-in, identity, mute, blocks, ranked play, scope and slow listeners', () => {
  const room = { game: { code: base.code }, match: 1, rev: 4, clients: new Map() };
  function member(seat, channel) {
    const ws = { room, seat, bufferedAmount: 0, messages: [] };
    resetVoice(ws);
    ws.channel = channel;
    room.clients.set(seat, ws);
    return ws;
  }
  const send = (ws, m) => ws.messages.push(m);
  const a = member('p0', 'Council'),
    b = member('p1', 'Council'),
    c = member('p2', 'Spirits'),
    d = member('p3', 'Spirits'),
    spectator = member('screen-test', '');
  const listen = (ws, muted = []) =>
    relayVoice(ws, { ...base, type: 'listen', enabled: true, muted }, send);
  const talk = (ws, extra = {}) =>
    relayVoice(ws, { ...base, type: 'voice', audio, voice: 'p2', ...extra }, send);
  const frames = (ws) => ws.messages.filter((m) => m.voice);
  listen(a);
  talk(a);
  assert.equal(b.messages.length, 0);
  for (const p of [b, c, d, spectator]) listen(p);
  assert.deepEqual(c.messages.at(-1).voicePeers, ['p2', 'p3']);
  assert.deepEqual(a.messages.at(-1).voicePeers, ['p0', 'p1']);
  for (const extra of [
    { audio: 'missing' },
    { audio: '='.repeat(2136) },
    { rev: 3 },
    { match: 2 },
    { code: 'OTHER' },
  ])
    talk(a, extra);
  assert.equal(frames(b).length, 0);
  talk(a);
  assert.deepEqual(frames(b), [{ ...base, audio, voice: 'p0' }]);
  talk(c);
  assert.equal(frames(d).length, 1);
  assert.equal(frames(a).length, 0);
  assert.equal(frames(c).length, 0);
  assert.equal(spectator.messages.length, 0);
  listen(b, ['p0']);
  talk(a);
  listen(b);
  b.bufferedAmount = 99999;
  talk(a);
  b.bufferedAmount = 0;
  relayVoice(a, { ...base, type: 'listen', enabled: false, rev: 3 }, send);
  talk(a);
  assert.equal(frames(b).length, 1);
  assert.deepEqual(b.messages.at(-1).voicePeers, ['p1']);
  listen(a);
  talk(a);
  assert.equal(frames(b).length, 2);
  b.blocked = new Set(['p0']);
  talk(a);
  b.blocked.clear();
  room.ranked = true;
  talk(a);
  assert.equal(frames(b).length, 2);
  resetVoice(a);
  assert.equal(a.listening, false);
});

test('only living pack members can exchange audio in the night phase', () => {
  const room = { game: { code: base.code }, match: 1, rev: 4, clients: new Map() };
  const seats = ['p0', 'p1', 'p2', 'p3', 'screen-test'];
  const players = seats.map((id) => ({ id, online: true, alive: id !== 'p3' }));
  const send = (ws, m) => ws.messages.push(m);
  for (const me of seats) {
    const ws = { room, seat: me, messages: [], bufferedAmount: 0 };
    resetVoice(ws);
    ws.channel = voiceChannel({
      phase: 'NIGHT',
      me,
      players,
      nightTeam: me !== 'p2',
      display: me.startsWith('screen'),
    });
    room.clients.set(me, ws);
    relayVoice(ws, { ...base, type: 'listen', enabled: true }, send);
  }
  const [a, b, c, d, display] = room.clients.values();
  assert.deepEqual(b.messages.at(-1).voicePeers, ['p0', 'p1']);
  for (const ws of [a, c, d, display]) relayVoice(ws, { ...base, type: 'voice', audio }, send);
  assert.equal(b.messages.filter((m) => m.voice).length, 1);
  assert.equal(b.messages.at(-1).voice, 'p0');
  for (const ws of [c, d, display]) assert.deepEqual(ws.messages, []);
  room.rev++;
  relayVoice(a, { ...base, type: 'voice', audio }, send);
  assert.equal(b.messages.filter((m) => m.voice).length, 1);
});

test(
  'live socket audio respects pack membership and never reaches a display',
  { timeout: 6000 },
  async (t) => {
    const server = createVillageServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const clients = [];
    t.after(() => {
      for (const ws of clients) ws.close();
      server.close();
    });
    async function connect() {
      const ws = new WebSocket('ws://127.0.0.1:' + server.address().port);
      clients.push(ws);
      const inbox = [];
      let wake;
      ws.onmessage = ({ data }) => {
        inbox.push(JSON.parse(data));
        wake?.();
      };
      const read = async () => {
        if (!inbox.length)
          await new Promise((resolve) => {
            wake = resolve;
          });
        return inbox.shift();
      };
      await read();
      return { read, send: (m) => ws.send(JSON.stringify(m)) };
    }
    const host = await connect(),
      guest = await connect(),
      screen = await connect();
    host.send({ type: 'create', name: 'Rowan' });
    const { code } = await host.read();
    const lobby = (await host.read()).state;
    assert.equal(lobby.voiceChannel, 'Party');
    guest.send({ type: 'join', code, name: 'Mira' });
    await guest.read();
    await guest.read();
    await host.read();
    screen.send({ type: 'watch', code });
    await screen.read();
    assert.ok(!('voiceChannel' in (await screen.read()).state));
    const scope = { code, match: 1, rev: 0 };
    const join = { type: 'listen', enabled: true, ...scope };
    host.send(join);
    assert.deepEqual((await host.read()).voicePeers, ['p0']);
    guest.send(join);
    assert.deepEqual((await guest.read()).voicePeers, ['p0', 'p1']);
    await host.read();
    for (let i = 0; i < 30; i++) host.send({ ...scope, type: 'voice', audio });
    for (let i = 0; i < 25; i++)
      assert.deepEqual(await guest.read(), { ...scope, voice: 'p0', audio });
    guest.send({ type: 'ready', match: 1 });
    for (const client of [host, guest, screen])
      assert.equal((await client.read()).state.phase, 'LOBBY');
    host.send({ type: 'start', match: 1 });
    const night = (await host.read()).state;
    assert.equal(night.phase, 'NIGHT');
    assert.equal(night.voiceChannel, night.nightTeam ? 'Pack' : undefined);
    await host.read();
    const other = (await guest.read()).state;
    assert.equal(other.phase, 'NIGHT');
    const peers = (await guest.read()).voicePeers;
    assert.deepEqual(
      peers,
      [night, other].filter((s) => other.nightTeam && s.nightTeam).map((s) => s.me),
    );
    guest.send({ ...scope, type: 'voice', rev: night.rev, audio });
    guest.send({ type: 'leave' });
    if (night.nightTeam && other.nightTeam) assert.equal((await host.read()).voice, 'p1');
    assert.equal((await host.read()).state.players[1].online, false);
  },
);
