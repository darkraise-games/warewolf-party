import { describe, expect, it } from 'vitest';

import { deckHasRole, getDeckRoleCounts } from './decks';
import { NightActionType, Role } from './enums';
import { CreateGameSchema } from './schemas';
import { SESSION_ROLES, sessionCommandSchema } from './session';

describe('Defender curated deck and command', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'has one Defender with approved wolf bands at %i seats',
    (seats) => {
      expect(CreateGameSchema.parse({ deckPreset: 'defender' }).deckPreset).toBe('defender');
      const counts = getDeckRoleCounts('defender', seats);
      expect(counts).toEqual([
        { role: Role.WEREWOLF, count: Math.floor(seats / 4) },
        { role: Role.SEER, count: 1 },
        { role: Role.WITCH, count: 1 },
        { role: Role.HUNTER, count: 1 },
        { role: Role.DEFENDER, count: 1 },
        { role: Role.VILLAGER, count: seats - Math.floor(seats / 4) - 4 },
      ]);
      expect(deckHasRole('defender', Role.DOCTOR)).toBe(false);
      expect(deckHasRole('defender', Role.GUARD)).toBe(false);
      expect(SESSION_ROLES).toContain(Role.DEFENDER);
    },
  );
  it('admits strict shield target or skip without actor spoofing', () => {
    const command = {
      type: 'night-action',
      actionType: NightActionType.DEFENDER_PROTECT,
      commandId: 'shield',
      matchId: 'match',
      phaseRevision: 1,
      targetId: 'target',
    };
    expect(sessionCommandSchema.parse(command)).toEqual(command);
    expect(sessionCommandSchema.parse({ ...command, targetId: null })).toMatchObject({
      targetId: null,
    });
    for (const invalid of [
      { ...command, targetId: '' },
      { ...command, playerId: 'spoof' },
      { ...command, shieldAll: true },
    ])
      expect(sessionCommandSchema.safeParse(invalid).success).toBe(false);
  });
});
