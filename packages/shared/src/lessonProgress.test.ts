import { expect, it } from 'vitest';

import { LessonProgressRepository } from './lessonProgress';

it('isolates profiles, serializes completion, and preserves corrupt or unwritable records', async () => {
  const values = new Map<string, string>(); let fail = false;
  const storage = { async get(key: string) { return values.get(key) ?? null; }, async set(key: string, value: string) { if (fail) throw new Error('Storage failed'); values.set(key, value); } };
  const first = new LessonProgressRepository(storage, 'a'), second = new LessonProgressRepository(storage, 'b');
  await Promise.all([first.complete('discreet-reveal', 1), first.complete('seer-finding', 2)]);
  expect((await first.read()).completed).toEqual(['discreet-reveal', 'seer-finding']);
  expect((await second.read()).completed).toEqual([]);
  const before = [...values]; fail = true;
  await expect(first.complete('village-vote', 3)).rejects.toThrow('Storage failed'); expect([...values]).toEqual(before);
  fail = false; values.set(first.key, '{"version":99}');
  await expect(first.complete('village-vote', 3)).rejects.toThrow(); expect(values.get(first.key)).toBe('{"version":99}');
});
