import { describe, expect, it } from 'vitest';

import { getDeckRoleCounts, DeckPresetSchema } from './decks';
import { Role } from './enums';
import {
  isPackRole,
  isWolfNature,
  SESSION_ROLES,
  sessionCommandSchema,
  sessionDecisionSlot,
} from './session';

describe('White Werewolf contracts', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('preserves initial wolves at %i seats', (seats) => {
    expect(DeckPresetSchema.safeParse('white-werewolf').success).toBe(true);
    const counts = getDeckRoleCounts('white-werewolf', seats);
    expect(counts.find((c) => c.role === Role.WHITE_WEREWOLF)?.count).toBe(1);
    expect(
      counts
        .filter((c) => [Role.WEREWOLF, Role.WHITE_WEREWOLF].includes(c.role))
        .reduce((n, c) => n + c.count, 0),
    ).toBe(Math.floor(seats / 4));
    expect(counts.reduce((n, c) => n + c.count, 0)).toBe(seats);
  });
  it('admits wolf nature and an independent strict betrayal slot', () => {
    expect(SESSION_ROLES).toContain(Role.WHITE_WEREWOLF);
    expect(isPackRole(Role.WHITE_WEREWOLF)).toBe(true);
    expect(isWolfNature(Role.WHITE_WEREWOLF)).toBe(true);
    const command = {
      commandId: 'extra',
      matchId: 'room',
      phaseRevision: 2,
      type: 'white-kill',
      targetId: 'wolf',
    };
    expect(sessionCommandSchema.safeParse(command).success).toBe(true);
    expect(sessionDecisionSlot(sessionCommandSchema.parse(command))).toBe('betrayal');
    expect(sessionCommandSchema.safeParse({ ...command, targetId: null }).success).toBe(true);
    for (const changed of [
      { targetIds: ['wolf'] },
      { objective: 'last-survivor' },
      { targetId: '' },
      { targetId: undefined },
    ])
      expect(sessionCommandSchema.safeParse({ ...command, ...changed }).success).toBe(false);
  });
});
