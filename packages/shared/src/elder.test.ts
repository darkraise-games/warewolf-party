import { describe, expect, it } from 'vitest';

import { DeckPresetSchema, deckHasRole, getDeckRoleCounts } from './decks';
import { Role } from './enums';
import { SESSION_ROLES } from './session';

describe('Elder curated contract', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('retains the approved %i-seat village composition', (seats) => {
    expect(DeckPresetSchema.parse('elder')).toBe('elder');
    expect(SESSION_ROLES).toContain(Role.ELDER);
    expect(deckHasRole('elder', Role.DOCTOR)).toBe(false);
    expect(deckHasRole('elder', Role.DEFENDER)).toBe(false);
    expect(getDeckRoleCounts('elder', seats)).toEqual([
      { role: Role.WEREWOLF, count: Math.floor(seats / 4) },
      { role: Role.SEER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.HUNTER, count: 1 },
      { role: Role.ELDER, count: 1 },
      { role: Role.VILLAGER, count: seats - Math.floor(seats / 4) - 4 },
    ]);
  });
});
