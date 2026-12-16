import { expect, it } from 'vitest';

import { DeckTemplateRepository } from './deckTemplates';
import { Role } from './enums';
const definition = {
  version: 1 as const,
  source: 'custom' as const,
  name: 'Party',
  seats: 6,
  roles: [
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ],
};
it('saves, renames and removes templates without losing unrelated corrupt entries or prior state on failure', async () => {
  let stored: string | null = JSON.stringify({
    version: 1,
    templates: [{ id: 'bad', definition: { broken: true }, updatedAt: '2026-10-10T00:00:00.000Z' }],
  });
  let fail = false;
  const repository = new DeckTemplateRepository({
    get: async () => stored,
    set: async (value) => {
      if (fail) throw new Error('Full');
      stored = value;
    },
  });
  await repository.save('good', definition, '2026-10-10T00:00:00.000Z');
  expect((await repository.list()).templates.map((entry) => entry.id)).toEqual(['good']);
  expect((await repository.list()).invalid.map((entry) => entry.id)).toEqual(['bad']);
  const before = stored;
  fail = true;
  await expect(repository.rename('good', 'Renamed', '2026-10-10T00:00:01.000Z')).rejects.toThrow(
    'Full',
  );
  expect(stored).toBe(before);
  fail = false;
  await repository.rename('good', 'Renamed', '2026-10-10T00:00:01.000Z');
  expect((await repository.select('good')).name).toBe('Renamed');
  await repository.remove('bad');
  expect((await repository.list()).invalid).toEqual([]);
  expect((await repository.list()).templates).toHaveLength(1);
});
it('enforces capacity and never stores player or private action fields', async () => {
  let stored: string | null = null;
  const repository = new DeckTemplateRepository({
    get: async () => stored,
    set: async (value) => {
      stored = value;
    },
  });
  for (let index = 0; index < 30; index++)
    await repository.save(String(index), definition, '2026-10-10T00:00:00.000Z');
  await expect(repository.save('31', definition, '2026-10-10T00:00:00.000Z')).rejects.toThrow('30');
  await expect(
    repository.save(
      '1',
      { ...definition, playerIds: ['secret'] } as never,
      '2026-10-10T00:00:00.000Z',
    ),
  ).rejects.toThrow();
  expect((await repository.list()).templates).toHaveLength(30);
});
it('removes a duplicate corrupt entry individually without deleting the valid template sharing its id', async () => {
  let stored = JSON.stringify({
    version: 1,
    templates: [
      { id: 'duplicate', definition, updatedAt: '2026-10-10T00:00:00.000Z' },
      { id: 'duplicate', definition: { invalid: true }, updatedAt: '2026-10-10T00:00:00.000Z' },
    ],
  });
  const repository = new DeckTemplateRepository({
    get: async () => stored,
    set: async (value) => {
      stored = value;
    },
  });
  await repository.removeInvalid(1, 'duplicate');
  expect((await repository.list()).templates.map((template) => template.id)).toEqual(['duplicate']);
  expect((await repository.list()).invalid).toEqual([]);
});
