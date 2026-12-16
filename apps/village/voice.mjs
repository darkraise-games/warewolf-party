// A packet is exactly 50 ms of mono, little-endian 16-bit PCM at 16 kHz.
// The host forwards live audio only. No voice data goes into Village.history.
const frame = /^[A-Za-z0-9+/]{2133}[AQgw]==$/;

export function voiceChannel(state, ranked = state.ranked) {
  if (state.solo || state.display || state.paused) return '';
  if (state.phase === 'NIGHT' && state.nightTeam) {
    const self = state.players.find((p) => p.id === state.me);
    return self?.alive && self.online && !self.bot ? 'Pack' : '';
  }
  if (ranked) return '';
  if (state.phase === 'LOBBY' || state.phase === 'GAME_OVER') return 'Party';
  if (state.phase !== 'DAY_DISCUSSION') return '';
  const self = state.players.find((p) => p.id === state.me);
  if (!self || self.bot || !self.online) return '';
  return self.alive ? 'Council' : 'Spirits';
}

export function resetVoice(ws) {
  ws.listening = false;
  ws.channel = '';
  ws.muted = new Set();
  ws.roster = '';
}

export function voiceRoster(room, send) {
  const groups = new Map();
  for (const [id, ws] of room.clients) {
    if (!ws.listening || !ws.channel) continue;
    if (!groups.has(ws.channel)) groups.set(ws.channel, []);
    groups.get(ws.channel).push(id);
  }
  for (const ws of room.clients.values()) {
    if (!ws.listening) continue;
    const audience = groups.get(ws.channel) ?? [];
    const key = [room.match, room.rev, ws.channel, ...audience].join('/');
    if (ws.roster === key) continue;
    ws.roster = key;
    send(ws, { voicePeers: audience, match: room.match, rev: room.rev, code: room.game.code });
  }
}

export function relayVoice(ws, msg, send) {
  const room = ws.room;
  if (
    !room ||
    (room.ranked && ws.channel !== 'Pack' && !(msg.type === 'listen' && msg.enabled === false)) ||
    room.game.solo ||
    ws.seat.startsWith('screen-') ||
    msg.code !== room.game.code ||
    room.clients.get(ws.seat) !== ws
  )
    return;
  // Leaving voice always takes effect, even if a phase just changed.
  if (msg.type === 'listen' && msg.enabled === false) {
    ws.listening = false;
    ws.roster = '';
    voiceRoster(room, send);
    return;
  }
  if (msg.match !== room.match || msg.rev !== room.rev || !ws.channel) return;
  if (msg.type === 'listen') {
    if (msg.enabled !== true) return;
    ws.listening = true;
    ws.roster = '';
    ws.muted = new Set(Array.isArray(msg.muted) ? msg.muted.slice(0, 16) : []);
    voiceRoster(room, send);
    return;
  }
  if (!ws.listening || typeof msg.audio !== 'string' || !frame.test(msg.audio)) return;
  const packet = {
    voice: ws.seat,
    audio: msg.audio,
    code: room.game.code,
    match: room.match,
    rev: room.rev,
  };
  for (const [id, peer] of room.clients) {
    if (
      peer !== ws &&
      peer.listening &&
      peer.channel === ws.channel &&
      !peer.muted.has(ws.seat) &&
      !peer.blocked?.has(ws.seat) &&
      peer.bufferedAmount < 16384 &&
      !id.startsWith('screen-')
    )
      send(peer, packet);
  }
}
