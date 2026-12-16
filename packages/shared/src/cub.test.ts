import { describe, expect, it } from 'vitest';

import { getDeckRoleCounts, DeckPresetSchema } from './decks';
import { Role } from './enums';
import {
  SESSION_ROLES,
  sessionCommandSchema,
  WitchDecisionSchema,
  isWolfNature,
  isPackRole,
} from './session';

const envelope = { commandId: 'cub', matchId: 'match', phaseRevision: 3 };
describe('Wolf Cub contracts', () => {
  it('recognizes exactly the admitted wolf variants', () => {
    for (const role of Object.values(Role)) {
      expect(isWolfNature(role)).toBe(
        [
          Role.WEREWOLF,
          Role.WOLF_CUB,
          Role.BEAUTY_WEREWOLF,
          Role.ALPHA_WEREWOLF,
          Role.WHITE_WEREWOLF,
        ].includes(role),
      );
      expect(isPackRole(role)).toBe(
        [
          Role.WEREWOLF,
          Role.WOLF_CUB,
          Role.BEAUTY_WEREWOLF,
          Role.ALPHA_WEREWOLF,
          Role.WHITE_WEREWOLF,
        ].includes(role),
      );
    }
    expect(isWolfNature(null)).toBe(false);
  });
  it.each([6, 7, 8, 9, 10, 11, 12])('keeps approved counts at %i seats', (seats) => {
    expect(DeckPresetSchema.safeParse('wolf-cub').success).toBe(true);
    const counts = getDeckRoleCounts('wolf-cub', seats);
    expect(counts.reduce((sum, entry) => sum + entry.count, 0)).toBe(seats);
    expect(counts.find((entry) => entry.role === Role.WOLF_CUB)?.count).toBe(1);
    expect(counts.find((entry) => entry.role === Role.WEREWOLF)?.count ?? 0).toBe(
      Math.floor(seats / 4) - 1,
    );
    expect(SESSION_ROLES).toContain(Role.WOLF_CUB);
  });
  it.each(
    [
      [null, null],
      ['p1', null],
      [null, 'p2'],
      ['p1', 'p2'],
    ].map((ids) => [ids]),
  )('accepts ordered slots %j', (targetIds) => {
    expect(
      sessionCommandSchema.safeParse({ ...envelope, type: 'pack-attack', targetIds }).success,
    ).toBe(true);
  });
  it.each([['p1'], ['p1', 'p1'], ['p1', 'p2', 'p3'], [], [1, null]].map((ids) => [ids]))(
    'rejects malformed slots %j',
    (targetIds) => {
      expect(
        sessionCommandSchema.safeParse({ ...envelope, type: 'pack-attack', targetIds }).success,
      ).toBe(false);
    },
  );
  it('accepts explicit heal while retaining targetless healing', () => {
    for (const decision of [{ potion: 'heal' }, { potion: 'heal', targetId: 'p1' }]) {
      expect(WitchDecisionSchema.safeParse(decision).success).toBe(true);
      expect(
        sessionCommandSchema.safeParse({ ...envelope, type: 'witch-action', ...decision }).success,
      ).toBe(true);
    }
    expect(WitchDecisionSchema.safeParse({ potion: 'heal', targetId: null }).success).toBe(false);
  });
});
