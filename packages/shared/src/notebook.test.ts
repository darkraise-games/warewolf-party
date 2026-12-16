import { expect, it } from 'vitest';

import { Role } from './enums';
import { NotebookRepository, NotebookRecordSchema } from './notebook';
import { requireValue } from './required';

it('isolates profiles, seats and rematches and discards only non-retained completed notes', async () => {
  const values = new Map<string, string>();
  const storage = { async get(key: string) { return values.get(key) ?? null; }, async set(key: string, value: string) { values.set(key, value); } };
  const repository = new NotebookRepository(storage, { profileId: 'profile', seatId: 'seat', matchId: 'match' });
  const record = await repository.read(); record.entries = [{ playerId: 'other', guess: Role.SEER, note: 'My guess, not a recorded fact' }];
  await repository.write(record);
  for (const scope of [{ profileId: 'different', seatId: 'seat', matchId: 'match' }, { profileId: 'profile', seatId: 'different', matchId: 'match' }, { profileId: 'profile', seatId: 'seat', matchId: 'next' }]) expect((await new NotebookRepository(storage, scope).read()).entries).toEqual([]);
  expect((await repository.finish()).entries).toEqual([]);
  record.retainOnCompletion = true; await repository.write(record); expect((await repository.finish()).entries).toHaveLength(1);
  await repository.clear(); expect((await repository.read()).entries).toEqual([]);
});
it('bounds notes and guesses and preserves prior records on a failed or corrupt write', async () => {
  let stored: string | null = null, fail = false;
  const repository = new NotebookRepository({ async get() { return stored; }, async set(_key, value) { if (fail) throw new Error('Storage failed'); stored = value; } }, { profileId: 'profile', seatId: 'seat', matchId: 'match' });
  const record = await repository.read(); record.entries = [{ playerId: 'other', guess: null, note: 'a'.repeat(500) }]; await repository.write(record);
  const before = stored; fail = true; requireValue(record.entries[0]).note = 'Draft remains local';
  await expect(repository.write(record)).rejects.toThrow('Storage failed'); expect(stored).toBe(before);
  fail = false; expect(NotebookRecordSchema.safeParse({ ...record, entries: [{ ...record.entries[0], note: 'a'.repeat(501) }] }).success).toBe(false);
  stored = '{"version":99}'; await expect(repository.read()).rejects.toThrow(); expect(stored).toBe('{"version":99}');
  expect(() => new NotebookRepository({ get: async () => null, set: async () => {} }, { profileId: '', seatId: 'seat', matchId: 'match' })).toThrow();
});
