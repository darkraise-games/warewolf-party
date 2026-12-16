const categories = ['Harassment', 'Cheating', 'Disruption', 'Inappropriate name'];
export function communityCore({ load, save, nonce, hash, ranked = false, admit }) {
  const data = load?.() ?? { reports: [], blocks: {}, bans: {}, ladder: {}, events: [] };
  function write(event) {
    if (event) data.events = [{ time: Date.now(), event }, ...data.events].slice(0, 100);
    if (!save) return;
    try {
      save(data);
      healthy = true;
    } catch {
      console.error('Cannot save the village community file.');
      healthy = false;
    }
  }
  let healthy = true;
  function setup(ws) {
    ws.challenge = nonce();
    ws.guest = nonce();
  }
  function identify(ws, m) {
    if (typeof m.guest === 'string' && /^[a-f0-9]{64}$/.test(m.guest)) ws.guest = hash(m.guest);
    ws.identity = ws.guest;
    if (m.type === 'queue' && m.deck === 'ranked') {
      if (!ranked) throw Error('This host has ranked play turned off.');
      const account = admit(ws.challenge, m.pass);
      ws.identity = account.id;
      ws.alias = account.name;
    }
    if (data.bans[ws.identity] || data.bans[ws.guest])
      throw Error('Suspended on this village host.');
  }
  function blocked(a, b) {
    return !!data.blocks[a]?.includes(b);
  }
  function compatible(a, b) {
    return a !== b && !blocked(a, b) && !blocked(b, a);
  }
  function govern(ws, m) {
    const room = ws.room,
      from = room?.members.get(ws.seat),
      who = room?.members.get(m.seat);
    if (
      !room ||
      room.game.solo ||
      !who ||
      !from ||
      who.id === from.id ||
      m.code !== room.game.code ||
      m.match !== room.game.match ||
      m.member !== who.tag
    )
      throw Error('Player is no longer available.');
    if (m.type === 'block') {
      const list = new Set(data.blocks[from.id]);
      if (m.enabled === true) list.add(who.id);
      else list.delete(who.id);
      if (list.size > 100) throw Error('Block list full.');
      data.blocks[from.id] = [...list];
      write();
      return m.enabled ? 'Player blocked.' : 'Player unblocked.';
    }
    if (!categories.includes(m.reason)) throw Error('Select a report reason.');
    if (
      data.reports.some(
        (r) =>
          r.from === from.id && r.target === who.id && r.code === m.code && r.match === m.match,
      )
    )
      throw Error('Already reported in this match.');
    const report = {
      id: nonce(),
      code: m.code,
      match: m.match,
      from: from.id,
      target: who.id,
      name: who.name,
      reason: m.reason,
      time: Date.now(),
      status: 'open',
    };
    data.reports = [report, ...data.reports].slice(0, 500);
    write('Report filed · ' + m.code);
    return 'Report received by this host.';
  }
  function decorate(ws, state) {
    const room = ws.room;
    if (state.display || state.solo) return;
    const muted = new Set();
    for (const player of state.players) {
      const member = room.members.get(player.id);
      if (!member || player.id === ws.seat) continue;
      player.member = member.tag;
      player.blocked = blocked(ws.identity, member.id);
      if (player.blocked) muted.add(player.id);
    }
    ws.blocked = muted;
    if (state.lines)
      state.lines = state.lines.filter(
        (l) => !muted.has(l.speaker) || !['chat', 'whisper'].includes(l.kind),
      );
    if (room.ranked) {
      state.ranked = true;
      if (room.result) state.rating = room.result[ws.seat];
    }
  }
  const pageSize = 50;
  let standings;
  function settle(room, winners) {
    if (!room.ranked || room.result) return;
    room.result = {};
    standings = undefined;
    const seats = [...room.members.keys()];
    const won = new Set(seats.filter((s) => winners.includes(s) && !room.forfeits.has(s)));
    // Each losing seat transfers six points to each winning seat. If no winner
    // remains, only forfeits pay out, without awarding anyone a victory.
    const credited = won.size ? won : new Set(seats.filter((s) => !room.forfeits.has(s)));
    for (const [seat, u] of room.members) {
      const row = (data.ladder[u.id] ??= { name: u.name, rating: 1000, wins: 0, played: 0 });
      const delta = 6 * ((credited.has(seat) ? seats.length : 0) - credited.size);
      row.played++;
      if (won.has(seat)) row.wins++;
      row.rating += delta;
      room.result[seat] = { value: row.rating, delta };
    }
    write('Ranked result · ' + room.game.code);
  }

  function rankedRows() {
    if (standings) return standings;
    const sorted = Object.entries(data.ladder)
      .filter(([id]) => !data.bans[id])
      .sort(
        ([, a], [, b]) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name),
      );
    const rows = [],
      byId = new Map();
    for (const [id, row] of sorted) {
      const prev = rows.at(-1);
      const rank = prev?.rating === row.rating ? prev.rank : rows.length + 1;
      const entry = { ...row, rank };
      byId.set(id, entry);
      rows.push(entry);
    }
    standings = { rows, byId };
    return standings;
  }

  function board() {
    return rankedRows().rows.slice(0, pageSize);
  }

  function leaders(ws, message) {
    const account = message.pass === undefined ? null : admit(ws.challenge, message.pass);
    const { rows, byId } = rankedRows();
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    const page = Number.isSafeInteger(message.page)
      ? Math.max(1, Math.min(pages, message.page))
      : 1;
    return {
      leaders: rows.slice((page - 1) * pageSize, page * pageSize),
      page,
      pages,
      total: rows.length,
      ...(account ? { personal: byId.get(account.id) ?? null } : {}),
    };
  }
  function review(m) {
    standings = undefined;
    if (m.action === 'restore' && Object.hasOwn(data.bans, m.id)) {
      delete data.bans[m.id];
      write('Suspension lifted');
      return;
    }
    const r = data.reports.find((r) => r.id === m.id && r.status === 'open');
    if (!r || !['dismiss', 'suspend'].includes(m.action)) throw Error('Report unavailable.');
    r.status = m.action === 'dismiss' ? 'dismissed' : 'suspended';
    if (r.status === 'suspended') data.bans[r.target] = r.name;
    write('Report ' + r.status + ' · ' + r.code);
    return r.status === 'suspended' ? r.target : null;
  }
  function summary() {
    return {
      healthy,
      reports: data.reports.map(({ target, from, ...r }) => r),
      bans: Object.entries(data.bans).map(([id, name]) => ({ id, name })),
      events: data.events,
      ranked,
      board: board(),
    };
  }
  return {
    ranked,
    setup,
    identify,
    blocked,
    compatible,
    govern,
    decorate,
    settle,
    board,
    leaders,
    review,
    summary,
    write,
  };
}
