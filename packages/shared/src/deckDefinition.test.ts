import { describe, expect, it } from 'vitest';

import { normalizeDeckDefinition, validateDeckDefinition } from './deckDefinition';
import { Role } from './enums';
import { CreateGameSchema } from './schemas';
const legal = {
  version: 1,
  source: 'custom',
  name: '  My party  ',
  seats: 6,
  roles: [
    { role: Role.VILLAGER, count: 3 },
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.HUNTER, count: 0 },
  ],
};
describe('fixed custom composition', () => {
  it('keeps creation normalization idempotent across controller and service boundaries', () => {
    const normalized = CreateGameSchema.parse({
      practice: true,
      deckSelection: { kind: 'custom', definition: legal },
    });
    expect(CreateGameSchema.parse(normalized)).toEqual(normalized);
  });
  it('admits explicit custom selections, preserves legacy requests and rejects conflicts', () => {
    expect(CreateGameSchema.parse({ deckPreset: 'witch' }).deckPreset).toBe('witch');
    expect(
      CreateGameSchema.parse({ deckSelection: { kind: 'custom', definition: legal } }).maxPlayers,
    ).toBe(6);
    expect(
      CreateGameSchema.safeParse({
        deckPreset: 'classic',
        deckSelection: { kind: 'custom', definition: legal },
      }).success,
    ).toBe(false);
    expect(
      CreateGameSchema.safeParse({
        deckSelection: { kind: 'custom', definition: legal },
        maxPlayers: 8,
      }).success,
    ).toBe(false);
    expect(CreateGameSchema.safeParse({ roles: legal.roles }).success).toBe(false);
  });
  it('normalizes trim and zeros without mutating input', () => {
    const original = structuredClone(legal);
    const normalized = normalizeDeckDefinition(legal);
    expect(normalized.name).toBe('My party');
    expect(normalized.roles).toHaveLength(4);
    expect(legal).toEqual(original);
  });
  it.each([
    { ...legal, name: ' ' },
    { ...legal, seats: 6.5 },
    {
      ...legal,
      roles: [
        { role: Role.WEREWOLF, count: 3 },
        { role: Role.VILLAGER, count: 3 },
      ],
    },
    {
      ...legal,
      roles: [
        { role: Role.WEREWOLF, count: 0 },
        { role: Role.VILLAGER, count: 6 },
      ],
    },
    {
      ...legal,
      roles: [
        { role: Role.WEREWOLF, count: 1 },
        { role: Role.SEER, count: 2 },
        { role: Role.VILLAGER, count: 3 },
      ],
    },
    { ...legal, roles: [...legal.roles, { role: Role.HUNTER, count: 0 }] },
    { ...legal, roles: [{ role: 'UNKNOWN', count: 6 }] },
    {
      ...legal,
      roles: [
        { role: Role.WEREWOLF, count: -1 },
        { role: Role.VILLAGER, count: 7 },
      ],
    },
    {
      ...legal,
      roles: [
        { role: Role.WEREWOLF, count: 1.5 },
        { role: Role.VILLAGER, count: 4.5 },
      ],
    },
    { ...legal, playerIds: ['secret'] },
  ])('rejects illegal composition %#', (input) =>
    expect(() => normalizeDeckDefinition(input)).toThrow(),
  );
  it('reports warnings without rejecting a legal demanding mixture', () => {
    const result = validateDeckDefinition({
      ...legal,
      roles: [
        { role: Role.WEREWOLF, count: 1 },
        { role: Role.SEER, count: 1 },
        { role: Role.FORTUNE_TELLER, count: 1 },
        { role: Role.DOCTOR, count: 1 },
        { role: Role.GUARD, count: 1 },
        { role: Role.WITCH, count: 1 },
      ],
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(3);
  });
});
