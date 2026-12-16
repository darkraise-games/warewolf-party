import { describe, expect, it } from 'vitest';

import { DeckPresetSchema, getDeckRoleCounts } from './decks';
import { Role } from './enums';
import { SESSION_ROLES, sessionCommandSchema } from './session';

describe('Lookout contracts', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('admits Lookout at %i seats', (seats) => {
    expect(DeckPresetSchema.safeParse('little-girl').success).toBe(true);
    expect(SESSION_ROLES).toContain(Role.LITTLE_GIRL);
    const counts = getDeckRoleCounts('little-girl', seats);
    expect(counts.find((entry) => entry.role === Role.LITTLE_GIRL)?.count).toBe(1);
    expect(counts.find((entry) => entry.role === Role.WEREWOLF)?.count).toBe(Math.floor(seats / 4));
    expect(counts.reduce((sum, entry) => sum + entry.count, 0)).toBe(seats);
    expect(counts.some((entry) => entry.role === Role.DOCTOR)).toBe(false);
  });
  it('admits only targetless Peek or Skip without client-supplied risk', () => {
    const command = {
      type: 'lookout-peek',
      commandId: 'peek',
      matchId: 'match',
      phaseRevision: 1,
      peek: true,
    };
    expect(sessionCommandSchema.safeParse(command).success).toBe(true);
    expect(sessionCommandSchema.safeParse({ ...command, peek: false }).success).toBe(true);
    for (const body of [{ targetId: null }, { exposed: false }, { roll: 0.9 }, { peek: 'yes' }])
      expect(sessionCommandSchema.safeParse({ ...command, ...body }).success).toBe(false);
  });
});
