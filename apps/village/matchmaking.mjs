// Shared hosts opt in to anonymous, human-only tables. Private parties
// never enter these pools and choose their own turn length.
export const pools = [
  { deck: 'classic', seats: 6, title: 'Classic' },
  { deck: 'quick', seats: 3, title: 'Quick Hunt' },
  { deck: 'twilight', seats: 8, title: 'Twilight' },
  { deck: 'crossroads', seats: 16, title: 'Crossroads' },
];

export function phaseDuration(phase) {
  if (phase === 'GAME_OVER') return 0;
  if (phase === 'DAY_DISCUSSION') return 90000;
  if (phase === 'DAY_VOTING') return 35000;
  return 45000;
}

export function createQueues(send, assign, options = pools, compatible = () => true) {
  const waiting = new Map(options.map((pool) => [pool.deck, new Set()]));

  function notify(pool) {
    const group = waiting.get(pool.deck);
    for (const client of group)
      send(client, {
        queue: {
          ...pool,
          count: Math.min(
            pool.seats - 1,
            [...group].filter(
              (other) => client === other || compatible(client.identity, other.identity),
            ).length,
          ),
        },
      });
  }

  function cancel(client) {
    if (!client.pool) return;
    const pool = client.pool;
    client.pool = null;
    waiting.get(pool.deck).delete(client);
    notify(pool);
  }

  function enqueue(client, message) {
    const pool = options.find((p) => p.deck === message.deck);
    if (!pool) throw Error('Choose an available queue.');
    const group = waiting.get(pool.deck);
    for (const candidate of group) if (candidate.readyState !== 1) cancel(candidate);
    if (group.size >= 120) throw Error('This queue is full.');
    client.pool = pool;
    client.skin = message.skin;
    client.look = message.look;
    client.outfit = message.outfit;
    client.accessory = message.accessory;
    group.add(client);
    if (group.size < pool.seats) return notify(pool);
    // A blocked pair can stay queued while compatible players start a match.
    let table = [];
    for (const first of group) {
      table = [first];
      for (const member of group) {
        if (table.every((p) => member !== p && compatible(p.identity, member.identity)))
          table.push(member);
        if (table.length === pool.seats) break;
      }
      if (table.length === pool.seats) break;
    }
    if (table.length !== pool.seats) return notify(pool);
    for (const member of table) group.delete(member);
    notify(pool);
    for (const member of table) member.pool = null;
    try {
      assign(pool, table);
    } catch (error) {
      for (const member of table) send(member, { queue: null, error: error.message });
    }
  }

  function clear(message) {
    for (const group of waiting.values()) {
      for (const ws of group) {
        ws.pool = null;
        send(ws, { error: message, queue: null });
      }
      group.clear();
    }
  }
  return {
    enqueue,
    cancel,
    clear,
    counts: () => options.map((p) => ({ ...p, count: waiting.get(p.deck).size })),
  };
}
