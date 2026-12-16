import { expect, it } from 'vitest';

import { getDeckRoleCounts } from './decks';
import { Role } from './enums';
import { ROLE_CATALOG } from './roleCatalog';
import { ROLE_LESSONS } from './roleGuide';
import { CreateGameSchema } from './schemas';
it('offers a clearly authored compatible eight-seat practice lesson for every admitted role', () => {
  expect(new Set(ROLE_LESSONS.map((lesson) => lesson.role))).toEqual(new Set(Object.values(Role)));
  for (const lesson of ROLE_LESSONS) {
    expect(
      getDeckRoleCounts(lesson.preset, lesson.seats).some(
        (config) => config.role === lesson.role && config.count > 0,
      ),
    ).toBe(true);
    expect(lesson.example.label).toBe('Authored practice example');
    expect(lesson.example.choice.length).toBeGreaterThan(0);
    expect(lesson.example.consequence.length).toBeGreaterThan(0);
  }
});
it('describes the Vigilante as an active one-charge role and rejects ordinary role reservations', () => {
  expect(ROLE_CATALOG.find((role) => role.role === Role.VIGILANTE)?.abilities).toMatchObject([
    { isPassive: false, usesPerGame: 1 },
  ]);
  expect(
    CreateGameSchema.safeParse({ practiceRole: Role.VIGILANTE, deckPreset: 'vigilante' }).success,
  ).toBe(false);
});
