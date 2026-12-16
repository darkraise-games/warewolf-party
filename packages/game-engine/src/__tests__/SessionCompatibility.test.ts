import { requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';
import { normalizeSavedSession } from '../SessionCompatibility';
it('writes v2 and normalizes historical saves purely while rejecting future or corrupt identity', () => {
  const session = new GameSession({
    id: 'compat',
    code: 'ABCDEF',
    host: { id: 'host', username: 'Host' },
    now: 10,
  });
  const current = session.exportState();
  expect(current.version).toBe(2);
  const legacy = structuredClone(current);
  legacy.version = 1;
  delete legacy.initialAssignments;
  delete legacy.deckDefinition;
  const before = structuredClone(legacy);
  const normalized = normalizeSavedSession(legacy);
  expect(normalized.version).toBe(2);
  expect(legacy).toEqual(before);
  expect(normalized.game).toEqual(legacy.game);
  expect(() => GameSession.restore({ ...current, version: 99 } as never)).toThrow('version');
  expect(() =>
    GameSession.restore({
      ...current,
      deckDefinition: { ...requireValue(current.deckDefinition), seats: 20 },
    }),
  ).toThrow();
});
