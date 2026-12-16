import { describe, expect, it } from 'vitest';

import { DeckPresetSchema, getDeckRoleCounts } from './decks';
import { Role } from './enums';
import {
  SESSION_ROLES,
  isPackRole,
  isWolfNature,
  sessionCommandSchema,
  sessionDecisionSlot,
} from './session';

describe('Alpha Werewolf contracts', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('replaces one initial wolf at %i seats', (seats) => {
    expect(DeckPresetSchema.safeParse('alpha-werewolf').success).toBe(true);
    const counts = getDeckRoleCounts('alpha-werewolf', seats);
    expect(counts.find((c) => c.role === Role.ALPHA_WEREWOLF)?.count).toBe(1);
    expect(
      counts
        .filter((c) => [Role.WEREWOLF, Role.ALPHA_WEREWOLF].includes(c.role))
        .reduce((n, c) => n + c.count, 0),
    ).toBe(Math.floor(seats / 4));
    expect(counts.reduce((n, c) => n + c.count, 0)).toBe(seats);
  });
  it('admits exactly the currently delivered wolf variants', () => {
    expect(SESSION_ROLES).toContain(Role.ALPHA_WEREWOLF);
    for (const r of Object.values(Role)) {
      expect(isPackRole(r)).toBe(
        [
          Role.WEREWOLF,
          Role.WOLF_CUB,
          Role.BEAUTY_WEREWOLF,
          Role.ALPHA_WEREWOLF,
          Role.WHITE_WEREWOLF,
        ].includes(r),
      );
      expect(isWolfNature(r)).toBe(isPackRole(r));
    }
  });
  it('strictly separates conversion from pack/charm payloads', () => {
    const cmd = {
      commandId: 'convert',
      matchId: 'room',
      phaseRevision: 1,
      type: 'alpha-convert',
      targetId: 'p1',
    };
    expect(sessionCommandSchema.safeParse(cmd).success).toBe(true);
    expect(sessionCommandSchema.safeParse({ ...cmd, targetId: null }).success).toBe(true);
    expect(sessionDecisionSlot(sessionCommandSchema.parse(cmd))).toBe('conversion');
    for (const bad of [
      { ...cmd, targetId: undefined },
      { ...cmd, targetId: '' },
      { ...cmd, targetIds: ['p1'] },
      { ...cmd, actorId: 'alpha' },
    ])
      expect(sessionCommandSchema.safeParse(bad).success).toBe(false);
  });
});
