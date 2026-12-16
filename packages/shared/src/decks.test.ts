import { describe, expect, it } from 'vitest';

import { DeckPresetSchema, getDeckRoleCounts, deckHasRole, deckMinimumSeats } from './decks';
import { Role } from './enums';
import { CreateGameSchema } from './schemas';
import { SESSION_ROLES, sessionCommandSchema } from './session';

describe('complete curated catalog', () => {
  it('covers all twenty-four live roles through exactly twenty-four distinct presets', () => {
    expect(DeckPresetSchema.options).toHaveLength(24);
    const roles = DeckPresetSchema.options.flatMap((preset) =>
      getDeckRoleCounts(preset, 12)
        .filter((entry) => entry.count > 0)
        .map((entry) => entry.role),
    );
    expect(new Set(roles)).toEqual(new Set(SESSION_ROLES));
    expect(new Set(SESSION_ROLES)).toEqual(new Set(Object.values(Role)));
  });
  it.each(DeckPresetSchema.options)(
    'keeps %s compositions complete at every supported size',
    (preset) => {
      for (const seats of [6, 7, 8, 9, 10, 11, 12].filter(
        (count) => count >= deckMinimumSeats(preset),
      )) {
        const roles = getDeckRoleCounts(preset, seats);
        expect(roles.reduce((sum, entry) => sum + entry.count, 0)).toBe(seats);
        expect(new Set(roles.map((entry) => entry.role)).size).toBe(roles.length);
        expect(
          roles.every(
            (entry) =>
              Number.isInteger(entry.count) && entry.count >= 0 && deckHasRole(preset, entry.role),
          ),
        ).toBe(true);
        expect(
          roles
            .filter((entry) =>
              [
                Role.WEREWOLF,
                Role.WOLF_CUB,
                Role.BEAUTY_WEREWOLF,
                Role.ALPHA_WEREWOLF,
                Role.WHITE_WEREWOLF,
              ].includes(entry.role),
            )
            .reduce((sum, entry) => sum + entry.count, 0),
        ).toBe(seats <= 7 ? 1 : seats <= 11 ? 2 : 3);
      }
    },
  );
  it('rejects custom role mixtures at the public room boundary', () => {
    expect(
      CreateGameSchema.safeParse({
        deckPreset: 'witch',
        roles: [
          { role: Role.ALPHA_WEREWOLF, count: 1 },
          { role: Role.DEFENDER, count: 1 },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('Guard preset and protection command', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('extends Witch with one Guard at %i seats', (seats) => {
    expect(CreateGameSchema.parse({ deckPreset: 'guard' }).deckPreset).toBe('guard');
    const roles = getDeckRoleCounts('guard', seats);
    expect(roles).toEqual([
      { role: Role.WEREWOLF, count: Math.floor(seats / 4) },
      { role: Role.SEER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.HUNTER, count: 1 },
      { role: Role.GUARD, count: 1 },
      { role: Role.VILLAGER, count: seats - Math.floor(seats / 4) - 4 },
    ]);
    expect(deckHasRole('guard', Role.GUARD)).toBe(true);
    expect(deckHasRole('guard', Role.DOCTOR)).toBe(false);
  });
  it('admits nullable identity-free Guard protection and rejects extra actor data', () => {
    const body = {
      type: 'night-action',
      actionType: 'GUARD_PROTECT',
      commandId: 'protect',
      matchId: 'match',
      phaseRevision: 1,
      targetId: null,
    };
    expect(sessionCommandSchema.parse(body)).toEqual(body);
    expect(sessionCommandSchema.parse({ ...body, targetId: 'target' })).toMatchObject({
      targetId: 'target',
    });
    expect(sessionCommandSchema.safeParse({ ...body, playerId: 'guard' }).success).toBe(false);
  });
});

describe('supported decks', () => {
  it.each([
    [6, 1],
    [7, 1],
    [8, 2],
    [9, 2],
    [10, 2],
    [11, 2],
    [12, 3],
  ])('builds both decks for %i seats with %i wolves', (seats, wolves) => {
    for (const preset of ['classic', 'hunter'] as const) {
      const counts = getDeckRoleCounts(preset, seats);
      expect(counts).toEqual([
        { role: Role.WEREWOLF, count: wolves },
        { role: Role.SEER, count: 1 },
        { role: Role.DOCTOR, count: 1 },
        ...(preset === 'hunter' ? [{ role: Role.HUNTER, count: 1 }] : []),
        { role: Role.VILLAGER, count: seats - wolves - 2 - (preset === 'hunter' ? 1 : 0) },
      ]);
      expect(counts.reduce((sum, item) => sum + item.count, 0)).toBe(seats);
    }
  });

  it.each([5, 13, 6.5, NaN])('rejects unsupported roster size %s', (seats) => {
    expect(() => getDeckRoleCounts('hunter', seats)).toThrow();
  });

  it('defaults old room options to Classic and validates explicit choices', () => {
    expect(CreateGameSchema.parse({}).deckPreset).toBe('classic');
    expect(CreateGameSchema.parse({ practice: true, deckPreset: 'hunter' })).toMatchObject({
      deckPreset: 'hunter',
      maxPlayers: 6,
    });
    expect(CreateGameSchema.safeParse({ deckPreset: 'unknown' }).success).toBe(false);
    expect(DeckPresetSchema.safeParse('unknown').success).toBe(false);
  });

  it('accepts a strict Hunter decision with the same identity-free envelope', () => {
    const shot = {
      type: 'hunter-shot',
      commandId: 'shot-1',
      matchId: 'match',
      phaseRevision: 3,
      targetId: null,
    };
    expect(sessionCommandSchema.parse(shot)).toEqual(shot);
    expect(sessionCommandSchema.parse({ ...shot, targetId: 'player-2' })).toMatchObject({
      targetId: 'player-2',
    });
    expect(sessionCommandSchema.safeParse({ ...shot, playerId: 'hunter' }).success).toBe(false);
    const missing: Partial<typeof shot> = { ...shot };
    delete missing.targetId;
    expect(sessionCommandSchema.safeParse(missing).success).toBe(false);
  });
});

describe('Witch deck and potion commands', () => {
  it.each([
    [6, 1, 2],
    [7, 1, 3],
    [8, 2, 3],
    [9, 2, 4],
    [10, 2, 5],
    [11, 2, 6],
    [12, 3, 6],
  ])('replaces Doctor in the Hunter composition at %i seats', (seats, wolves, villagers) => {
    expect(CreateGameSchema.parse({ deckPreset: 'witch' }).deckPreset).toBe('witch');
    expect(getDeckRoleCounts('witch', seats)).toEqual([
      { role: Role.WEREWOLF, count: wolves },
      { role: Role.SEER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.HUNTER, count: 1 },
      { role: Role.VILLAGER, count: villagers },
    ]);
  });

  it('admits exactly one identity-free potion choice', () => {
    const envelope = {
      type: 'witch-action',
      commandId: 'potion',
      matchId: 'match',
      phaseRevision: 2,
    };
    for (const choice of [
      { potion: 'heal' },
      { potion: 'heal', targetId: 'p2' },
      { potion: 'skip' },
      { potion: 'poison', targetId: 'p2' },
    ]) {
      expect(sessionCommandSchema.parse({ ...envelope, ...choice })).toEqual({
        ...envelope,
        ...choice,
      });
    }
    for (const choice of [
      { potion: 'heal', targetId: null },
      { potion: 'skip', targetId: null },
      { potion: 'poison', targetId: null },
      { potion: 'poison' },
      { potion: 'heal', poisonTargetId: 'p2' },
      { potion: 'heal', playerId: 'p1' },
    ])
      expect(sessionCommandSchema.safeParse({ ...envelope, ...choice }).success).toBe(false);
  });
});

describe('Cupid/Tanner presets and commands', () => {
  it.each([
    [6, 1, 1],
    [7, 1, 2],
    [8, 2, 2],
    [9, 2, 3],
    [10, 2, 4],
    [11, 2, 5],
    [12, 3, 5],
  ])('keeps one added role and Witch/Hunter at %i seats', (seats, wolves, villagers) => {
    for (const preset of ['cupid', 'tanner'] as const) {
      expect(CreateGameSchema.parse({ deckPreset: preset }).deckPreset).toBe(preset);
      expect(getDeckRoleCounts(preset, seats)).toEqual([
        { role: Role.WEREWOLF, count: wolves },
        { role: Role.SEER, count: 1 },
        { role: Role.WITCH, count: 1 },
        { role: Role.HUNTER, count: 1 },
        { role: preset === 'cupid' ? Role.CUPID : Role.TANNER, count: 1 },
        { role: Role.VILLAGER, count: villagers },
      ]);
      expect(deckHasRole(preset, Role.WITCH)).toBe(true);
      expect(deckHasRole(preset, Role.HUNTER)).toBe(true);
      expect(deckHasRole(preset, Role.DOCTOR)).toBe(false);
    }
  });
  it('admits only two distinct IDs or an explicit Cupid skip', () => {
    const command = {
      type: 'cupid-link',
      commandId: 'link',
      matchId: 'match',
      phaseRevision: 1,
      targetIds: ['p0', 'p1'],
    };
    expect(sessionCommandSchema.parse(command)).toEqual(command);
    expect(sessionCommandSchema.parse({ ...command, targetIds: null })).toMatchObject({
      targetIds: null,
    });
    for (const targetIds of [['p0', 'p0'], ['p0'], ['p0', 'p1', 'p2'], ['', 'p1']])
      expect(sessionCommandSchema.safeParse({ ...command, targetIds }).success).toBe(false);
    expect(sessionCommandSchema.safeParse({ ...command, playerId: 'cupid' }).success).toBe(false);
  });
});
