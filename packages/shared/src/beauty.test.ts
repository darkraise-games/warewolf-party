import { describe, expect, it } from 'vitest';

import { getDeckRoleCounts, DeckPresetSchema } from './decks';
import { Role } from './enums';
import { isPackRole, isWolfNature, sessionCommandSchema, SESSION_ROLES } from './session';

describe('Beauty Werewolf contracts', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('replaces exactly one wolf at %i seats', (seats) => {
    expect(DeckPresetSchema.safeParse('beauty-werewolf').success).toBe(true);
    const counts = getDeckRoleCounts('beauty-werewolf', seats);
    expect(
      counts
        .filter((c) => [Role.WEREWOLF, Role.BEAUTY_WEREWOLF].includes(c.role))
        .reduce((n, c) => n + c.count, 0),
    ).toBe(Math.floor(seats / 4));
    expect(counts.find((c) => c.role === Role.BEAUTY_WEREWOLF)?.count).toBe(1);
    expect(counts.reduce((n, c) => n + c.count, 0)).toBe(seats);
  });
  it('admits wolf nature and independent strict charm/skip commands', () => {
    expect(SESSION_ROLES).toContain(Role.BEAUTY_WEREWOLF);
    expect(isPackRole(Role.BEAUTY_WEREWOLF)).toBe(true);
    expect(isWolfNature(Role.BEAUTY_WEREWOLF)).toBe(true);
    const cmd = {
      commandId: 'charm',
      matchId: 'room',
      phaseRevision: 1,
      type: 'beauty-charm',
      targetId: 'p1',
    };
    expect(sessionCommandSchema.safeParse(cmd).success).toBe(true);
    expect(sessionCommandSchema.safeParse({ ...cmd, targetId: null }).success).toBe(true);
    for (const bad of [
      { ...cmd, targetId: '' },
      { ...cmd, targetId: undefined },
      { ...cmd, targetIds: ['p1'] },
      { ...cmd, extra: true },
    ])
      expect(sessionCommandSchema.safeParse(bad).success).toBe(false);
  });
});
