import {
  getDeckRoleCounts,
  isPackRole,
  roleLabel,
  normalizeDeckDefinition,
  MAX_DECK_SEATS,
} from '@warewolf-party/shared';

export const roles = [
  {
    id: 'BELLKEEPER',
    name: 'Bellkeeper',
    info: 'At dawn, learn how many of your two nearest living neighbors are wolves.',
  },
  {
    id: 'MEDIUM',
    name: 'Medium',
    info: 'Each night, choose a spirit to learn their exact role at dawn.',
  },
  {
    id: 'CARTOGRAPHER',
    name: 'Cartographer',
    info: 'Pick two living seats. At dawn, learn the wolf count strictly between their seat numbers.',
  },
  {
    id: 'ARCHIVIST',
    name: 'Archivist',
    info: 'After each ballot, learn how many wolves voted for the leading candidate. Ties give no clue.',
  },
];
export const extraDecks = [
  {
    id: 'twilight',
    name: 'Twilight',
    min: 8,
    description: 'Bellkeeper, Medium and Doctor read the village.',
  },
  {
    id: 'crossroads',
    name: 'Crossroads',
    min: 8,
    description: 'Map wolf territory and study the ballot with the Cartographer and Archivist.',
  },
];
export const title = (id) => roles.find((r) => r.id === id)?.name ?? roleLabel(id);
export const isSpecial = (id) => roles.some((r) => r.id === id);
export const baseRole = (id) => (isSpecial(id) ? 'VILLAGER' : id);
export function counts(cards) {
  return [...new Set(cards)].map((role) => ({
    role,
    count: cards.filter((r) => r === role).length,
  }));
}
export function layout(deck, seats) {
  if (!Number.isInteger(seats) || seats < 6 || seats > MAX_DECK_SEATS)
    throw Error('Invalid deck size.');
  if (extraDecks.some((d) => d.id === deck)) {
    const specials =
      deck === 'twilight'
        ? ['BELLKEEPER', 'MEDIUM', 'DOCTOR']
        : ['CARTOGRAPHER', 'ARCHIVIST', 'WITCH', 'HUNTER'];
    const wolves = Math.floor(seats / 4);
    return counts([
      ...Array(wolves).fill('WEREWOLF'),
      ...specials,
      ...Array(seats - wolves - specials.length).fill('VILLAGER'),
    ]);
  }
  const entries = getDeckRoleCounts(deck, Math.min(12, seats)).filter((r) => r.count > 0);
  if (seats <= 12) return entries;
  const cards = entries.flatMap((r) => Array(r.count).fill(r.role));
  while (cards.length < seats) cards.push(cards.length === 15 ? 'WEREWOLF' : 'VILLAGER');
  return counts(cards);
}

// These four village roles add information only. The engine still handles deaths,
// conversion, suppression, team wins and votes for their underlying village seats.
export function engineDeck(composition, seats) {
  for (const { role, count } of composition)
    if (isSpecial(role) && count !== 1) throw Error('Use each special role once.');
  return normalizeDeckDefinition({
    version: 1,
    name: 'Campfire',
    source: 'custom',
    seats,
    roles: counts(composition.flatMap(({ role, count }) => Array(count).fill(baseRole(role)))),
  });
}
export class VillageClues {
  constructor(game) {
    this.game = game;
    this.assignments = new Map();
    this.notes = new Map();
    this.choices = new Map();
    const extras = game.composition.filter((e) => isSpecial(e.role)).map((e) => e.role);
    if (!extras.length) return;
    const seats = game.people.filter((p) => game.raw(p.id).myRole === 'VILLAGER').map((p) => p.id);
    if (isSpecial(game.practice)) {
      this.assignments.set('p0', game.practice);
      extras.splice(extras.indexOf(game.practice), 1);
    }
    if (game.practice && seats.includes('p0')) seats.splice(seats.indexOf('p0'), 1);
    for (const role of extras) {
      const [id] = seats.splice(Math.floor(game.rng() * seats.length), 1);
      this.assignments.set(id, role);
    }
  }
  role(id, base) {
    return base === 'VILLAGER' ? (this.assignments.get(id) ?? base) : base;
  }
  action(v) {
    if (
      v.phase !== 'NIGHT' ||
      v.villageAbilitiesSuppressed ||
      !v.alive.includes(v.id) ||
      this.choices.has(v.id)
    )
      return;
    if (v.role === 'MEDIUM') {
      const ids = this.game.people.map((p) => p.id).filter((id) => !v.alive.includes(id));
      if (ids.length) return { label: 'Commune', ids, count: 1 };
    }
    if (v.role === 'CARTOGRAPHER') {
      const ids = v.alive.filter((id) => id !== v.id);
      if (ids.length >= 2) return { label: 'Survey', ids, count: 2 };
    }
  }
  add(id, round, note) {
    if (!this.notes.has(id)) this.notes.set(id, []);
    this.notes.get(id).push('R' + round + ' · ' + note);
  }
  resolve(before, after) {
    if (!this.assignments.size || before.villageAbilitiesSuppressed) return;
    const g = this.game;
    const wolf = (id) => isPackRole(g.raw(id).myRole);
    const ids = g.people.map((p) => p.id);
    const living = ids.filter((id) => after.alive.includes(id));
    const dawn = ['NIGHT', 'WITCH_ACTION'].includes(before.phase) && after.phase !== 'WITCH_ACTION';
    for (const [id, special] of this.assignments) {
      if (!before.alive.includes(id) || g.raw(id).myRole !== 'VILLAGER') continue;
      const note = (text) => this.add(id, before.round, text);
      if (before.phase === 'DAY_VOTING' && special === 'ARCHIVIST') {
        const tally = [...(after.votes.tally ?? [])].sort(
          (a, b) => b.voters.length - a.voters.length,
        );
        if (tally.length && tally[0].voters.length > (tally[1]?.voters.length ?? 0))
          note(
            'Wolf votes for ' +
              g.name(tally[0].playerId) +
              ' · ' +
              tally[0].voters.filter(wolf).length,
          );
      }
      if (!dawn || !living.includes(id)) continue;
      if (special === 'BELLKEEPER') {
        const i = living.indexOf(id);
        const near = [...new Set([living.at(i - 1), living[(i + 1) % living.length]])].filter(
          (x) => x !== id,
        );
        note(near.map(g.name).join(' / ') + ' · Wolves ' + near.filter(wolf).length);
      }
      const targets = this.choices.get(id);
      if (!targets) continue;
      if (special === 'MEDIUM') {
        const target = targets[0];
        note(g.name(target) + ' · ' + title(this.role(target, g.raw(target).myRole)));
      }
      if (special === 'CARTOGRAPHER') {
        const [lo, hi] = targets.map((x) => ids.indexOf(x)).sort((a, b) => a - b);
        const n = ids.slice(lo + 1, hi).filter((x) => living.includes(x) && wolf(x)).length;
        note('Between #' + (lo + 1) + ' and #' + (hi + 1) + ' · Wolves ' + n);
      }
    }
    if (dawn) this.choices.clear();
  }
}
