import { containsPoint, villages } from './landscapes.mjs';
import { Village, catalog, names } from './room.mjs';
import { createQueues, pools, phaseDuration } from './matchmaking.mjs';
import { relayVoice, resetVoice, voiceChannel, voiceRoster } from './voice.mjs';

export function attachAuthority(
  server,
  sockets,
  group,
  randomHex,
  { matchmaking = false, duration = phaseDuration, roomLimit = 100 } = {},
) {
  const options = group.ranked
    ? [...pools, { deck: 'ranked', seats: 6, title: 'Ranked Classic' }]
    : pools;
  const rooms = new Map();
  const started = Date.now();
  let enabled = matchmaking;
  const send = (ws, obj) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(obj));
  };
  function newRoom(options) {
    if (rooms.size >= roomLimit) throw Error('The inn is full.');
    let code;
    do {
      code = randomHex(4).toUpperCase();
    } while (rooms.has(code));
    const game = new Village(code, options);
    return {
      game,
      created: Date.now(),
      members: new Map(),
      forfeits: new Set(),
      clients: new Map(),
      tickets: new Map(),
      destinations: new Map(),
    };
  }
  function attach(ws, room, seat, ticket = randomHex(24)) {
    resetVoice(ws);
    ws.room = room;
    ws.seat = seat;
    if (!seat.startsWith('screen-')) {
      const person = room.game.people.find((p) => p.id === seat);
      if (room.tickets.has(ticket)) {
        ws.identity = room.members.get(seat).id;
      } else
        room.members.set(seat, {
          id: ws.identity,
          name: room.ranked ? ws.alias : person.name,
          tag: randomHex(10),
        });
    }
    room.tickets.set(ticket, seat);
    if (!seat.startsWith('screen-')) room.emptySince = null;
    room.clients.set(seat, ws);
    send(ws, { ticket, code: room.game.code });
  }
  const queues = createQueues(
    send,
    (pool, clients) => {
      const ranked = pool.deck === 'ranked';
      const room = newRoom({
        deck: ranked ? 'classic' : pool.deck,
        seats: pool.seats,
        village: Math.floor(Math.random() * villages.length),
      });
      room.ranked = ranked;
      room.matched = true;
      room.game.duration = duration;
      const cloaks = Array.from({ length: 12 }, (_, index) => index);
      const seats = clients.map((client, i) => {
        const index = Math.max(0, cloaks.indexOf(client.skin));
        const [skin = i % 12] = cloaks.splice(index, 1);
        return room.game.join(names[i], skin, false, client.look, client.outfit, client.accessory);
      });
      for (const p of room.game.people) p.ready = true;
      room.game.start();
      rooms.set(room.game.code, room);
      clients.forEach((client, i) => attach(client, room, seats[i]));
      broadcast(room);
    },
    options,
    group.compatible,
  );
  function broadcast(room) {
    for (const [seat, client] of room.clients) {
      const state = seat.startsWith('screen-') ? room.game.display() : room.game.snapshot(seat);
      if (room.ranked && state.phase === 'GAME_OVER') group.settle(room, state.winnerIds);
      group.decorate(client, state);
      client.channel = voiceChannel(state, room.ranked);
      if ((!room.ranked || state.nightTeam) && !state.solo && !state.display)
        state.voiceAvailable = true;
      if (client.channel) state.voiceChannel = client.channel;
      if (room.rev !== state.rev || room.match !== state.match) {
        room.rev = state.rev;
        room.match = state.match;
        room.destinations.clear();
      }
      const body = JSON.stringify(state);
      if (client.previous === body) continue;
      // Restore movement only on entry. Regular snapshots must never rewind
      // a walk already in progress or trigger UI refreshes on every stride.
      if (!client.previous) state.destinations = Object.fromEntries(room.destinations);
      if (room.matched) state.matched = true;
      if (room.matched || room.game.expires)
        state.remainingMs = Math.max(0, room.game.expires - Date.now());
      client.previous = body;
      send(client, { state });
    }
    voiceRoster(room, send);
  }
  function leave(ws) {
    queues.cancel(ws);
    const { room, seat } = ws;
    if (!room || room.clients.get(seat) !== ws) return;
    room.clients.delete(seat);
    const participant = room.game.people.find((p) => p.id === seat);
    if (participant) participant.online = false;
    ws.room = null;
    ws.previous = null;
    if (room.game.engine) room.game.maybeAdvance();
    else room.game.maybeStart();
    if (!room.game.people.some((p) => !p.bot && p.online)) room.emptySince = Date.now();
    if (room.tickets.size === 0) rooms.delete(room.game.code);
    broadcast(room);
  }
  sockets.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    group.setup(ws);
    send(ws, {
      catalog,
      pools: enabled ? options : [],
      poolCounts: enabled ? occupancy() : {},
      challenge: ws.challenge,
    });
    ws.on('error', () => ws.close());
    ws.on('close', () => leave(ws));
    let count = 0,
      audioCount = 0,
      last = Date.now();
    ws.on('message', (raw) => {
      try {
        if (Date.now() - last > 1000) {
          last = Date.now();
          count = 0;
          audioCount = 0;
        }
        const m = JSON.parse(raw);
        if (ws.room?.game.tick()) broadcast(ws.room);
        if (m?.type === 'voice') {
          if (++audioCount <= 25) relayVoice(ws, m, send);
          else if (audioCount > 60) ws.close();
          return;
        }
        if (++count > 40) return ws.close();
        if (m?.type === 'listen') return relayVoice(ws, m, send);
        if (m.type === 'leaders' && group.ranked && !ws.room) return send(ws, group.leaders(ws, m));
        if (m.type === 'report' || m.type === 'block') {
          const message = group.govern(ws, m);
          send(ws, { notice: message });
          if (m.type === 'block') broadcast(ws.room);
          return;
        }
        if (m.type === 'leave') {
          const old = ws.room;
          if (old && !ws.seat.startsWith('screen-')) {
            if (old.game.solo) {
              for (const other of old.clients.values()) {
                other.room = null;
                other.previous = null;
                send(other, { left: true });
              }
              rooms.delete(old.game.code);
              return;
            }
            // Keep ids stable for active clients. Reclaim lobby seats as the next guest joins.
            const p = old.game.people.find((p) => p.id === ws.seat);
            old.destinations.delete(ws.seat);
            if (old.ranked) old.forfeits.add(ws.seat);
            p.departed = true;
            if (!old.game.engine) old.game.vacate(p);
          }
          if (old) for (const [key, id] of old.tickets) if (id === ws.seat) old.tickets.delete(key);
          leave(ws);
          send(ws, { left: true });
          return;
        }
        if (ws.pool) throw Error('Cancel the search before choosing another game.');
        if (!ws.room) {
          group.identify(ws, m);
          if (m.type === 'queue') {
            if (
              m.deck === 'ranked' &&
              ([...sockets.clients].some((c) => c !== ws && c.pool && c.identity === ws.identity) ||
                [...rooms.values()].some(
                  (r) =>
                    r.ranked &&
                    !r.result &&
                    [...r.members.values()].some((p) => p.id === ws.identity),
                ))
            )
              throw Error('Already in a ranked match or queue.');
            if (!enabled) throw Error('This host has matchmaking turned off.');
            return queues.enqueue(ws, m);
          }
          if (m.type === 'create') {
            // Later solo stages run on-device after account verification.
            if (m.solo === true && m.chapter >= catalog.guestStages)
              throw Error('Sign in to play this stage.');
            const room = newRoom(m);
            const seat = room.game.join(m.name, m.skin, false, m.look, m.outfit, m.accessory);
            rooms.set(room.game.code, room);
            attach(ws, room, seat);
          } else {
            const room = rooms.get(m.code);
            if (!room || (room.matched && m.type !== 'resume')) throw Error('Village not found.');
            if (m.type === 'resume') {
              ws.seat = room.tickets.get(m.ticket);
              if (!ws.seat || room.clients.has(ws.seat)) throw Error('Seat unavailable.');
              const player = room.game.people.find((p) => p.id === ws.seat);
              if (
                player &&
                room.members.get(ws.seat)?.id !== ws.identity &&
                !room.ranked &&
                m.guest
              )
                throw Error('Seat unavailable.');
              if (player) {
                player.online = true;
                if (room.game.engine) room.game.maybeAdvance();
                else room.game.maybeStart();
              }
            } else if (m.type === 'watch') {
              if (room.game.solo || room.clients.size >= 16) throw Error('Display unavailable.');
              ws.seat = 'screen-' + randomHex(6);
            } else if (m.type === 'join')
              ws.seat = room.game.join(m.name, m.skin, false, m.look, m.outfit, m.accessory);
            else throw Error('Join a village first.');
            attach(ws, room, ws.seat, m.type === 'resume' ? m.ticket : undefined);
          }
        } else if (ws.seat.startsWith('screen-')) throw Error('This is a read-only display.');
        else if (m.type === 'walk') {
          const game = ws.room.game;
          if (
            !game.paused &&
            !game.solo &&
            m.match === game.match &&
            m.rev === ws.room.rev &&
            (!game.engine || ['DAY_DISCUSSION', 'GAME_OVER'].includes(game.view(ws.seat).phase))
          ) {
            if (containsPoint(game.village, m.x, m.z)) {
              ws.room.destinations.set(ws.seat, { x: m.x, z: m.z });
              for (const [id, client] of ws.room.clients)
                if (id !== ws.seat) send(client, { walk: ws.seat, x: m.x, z: m.z });
            }
          }
          return;
        } else {
          if (
            ws.room.matched &&
            (!['next', 'act', 'say', 'pause', 'resume_turn'].includes(m.type) ||
              (m.type === 'say' && m.kind === 'chat' && ws.channel !== 'Pack'))
          )
            throw Error('Use council moves in a matched game. The server runs the clock.');
          ws.room.game.handle(ws.seat, m);
          if (m.type === 'release') {
            ws.room.members.delete(m.seat);
            ws.room.destinations.delete(m.seat);
            for (const [key, id] of ws.room.tickets) if (id === m.seat) ws.room.tickets.delete(key);
          }
        }
        broadcast(ws.room);
      } catch (e) {
        send(ws, { error: String(e.message).slice(0, 160) });
      }
    });
  });
  function closeRoom(room) {
    for (const ws of room.clients.values()) {
      ws.room = null;
      ws.previous = null;
      resetVoice(ws);
      send(ws, { left: true });
      send(ws, { notice: 'The operator closed this room.' });
    }
    rooms.delete(room.game.code);
  }
  server.management = {
    snapshot: () => ({
      started,
      connected: sockets.clients.size,
      enabled,
      matchmaking,
      pools: queues.counts(),
      ...group.summary(),
      rooms: [...rooms.values()].map((r) => ({
        code: r.game.code,
        created: r.created,
        deck: r.game.deck,
        mode: r.ranked ? 'Ranked' : r.matched ? 'Casual' : r.game.solo ? 'Solo' : 'Party',
        phase: r.game.paused ? 'PAUSED' : r.game.engine ? r.game.view('p0').phase : 'LOBBY',
        seats: r.game.capacity,
        players: r.game.people
          .filter((p) => !p.departed)
          .map((p) => ({ name: p.name, online: p.online, bot: p.bot })),
        displays: [...r.clients.keys()].filter((id) => id.startsWith('screen-')).length,
      })),
    }),
    action(m) {
      if (m.action === 'queues' && matchmaking && typeof m.enabled === 'boolean') {
        enabled = m.enabled;
        if (!enabled) queues.clear('The operator paused matchmaking.');
        for (const ws of sockets.clients) send(ws, { pools: enabled ? options : [] });
        group.write(enabled ? 'Matchmaking resumed' : 'Matchmaking paused');
      } else if (m.action === 'close') {
        const r = rooms.get(m.code);
        if (!r || r.created !== m.created) throw Error('Room unavailable.');
        closeRoom(r);
        group.write('Closed room · ' + m.code);
      } else {
        const suspended = group.review(m);
        if (suspended) {
          for (const room of rooms.values()) {
            for (const [seat, u] of room.members) {
              if (u.id !== suspended) continue;
              if (room.game.solo) {
                closeRoom(room);
                break;
              }
              room.forfeits.add(seat);
              for (const [ticket, id] of room.tickets) if (id === seat) room.tickets.delete(ticket);
            }
          }
          for (const ws of sockets.clients)
            if (ws.identity === suspended) {
              leave(ws);
              send(ws, { left: true });
              send(ws, { notice: 'Suspended on this village host.' });
            }
        }
      }
    },
  };
  function occupancy() {
    return Object.fromEntries(queues.counts().map(({ deck, count }) => [deck, count]));
  }
  let previousCounts = '{}';
  const clock = setInterval(() => {
    const now = Date.now();
    const poolCounts = enabled ? occupancy() : {};
    const key = JSON.stringify(poolCounts);
    if (key !== previousCounts) {
      previousCounts = key;
      for (const ws of sockets.clients) if (!ws.room) send(ws, { poolCounts });
    }
    for (const room of rooms.values()) {
      if (room.clients.size && room.game.tick(now)) broadcast(room);
    }
  }, 250);
  if (clock) clock.unref?.();
  const timer = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else if (ws.readyState === 1) {
        ws.alive = false;
        ws.ping();
      }
    }
    for (const [key, r] of rooms)
      if (r.emptySince && Date.now() - r.emptySince > 300000) {
        for (const client of r.clients.values()) {
          client.room = null;
          client.previous = null;
          send(client, { left: true });
        }
        rooms.delete(key);
      }
  }, 30000);
  timer.unref?.();
  server.on('close', () => {
    if (clock) clearInterval(clock);
    clearInterval(timer);
    sockets.close();
  });
  return server;
}
