import {
  DeckPresetSchema,
  Role,
  getDeckRoleCounts,
  type SessionCommand,
  SESSION_ROLES,
  requireValue,
} from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';
it.each(SESSION_ROLES)('reserves %s only in an explicit private practice room', (role) => {
  const deckPreset = requireValue(
    DeckPresetSchema.options.find((p) =>
      getDeckRoleCounts(p, 8).some((e) => e.role === role && e.count > 0),
    ),
  );
  let s = new GameSession(
    {
      id: 'lesson',
      code: 'ABCDEF',
      host: { id: 'host', username: 'Learner' },
      now: 0,
      config: { practice: true, practiceRole: role, deckPreset, maxPlayers: 8 },
    },
    () => 0.3,
  );
  const send = (body: object) =>
    s.dispatch(
      'host',
      {
        matchId: 'lesson',
        phaseRevision: s.exportState().phaseRevision,
        commandId: crypto.randomUUID(),
        ...body,
      } as SessionCommand,
      s.exportState().lastNow,
    );
  for (let index = 1; index < 8; index++)
    s.addBot({ id: `bot-${index}`, username: `Bot ${index}` }, 0);
  expect(send({ type: 'ready', ready: true }).ok).toBe(true);
  expect(send({ type: 'start' }).ok).toBe(true);
  expect(s.snapshotFor('host', 0).myRole).toBe(role);
  expect(s.snapshotFor('bot-1', 0).game.config.practiceRole).toBeUndefined();
  s = GameSession.restore(s.exportState());
  expect(s.snapshotFor('host', 0).myRole).toBe(role);
  expect(
    () =>
      new GameSession({
        id: 'party',
        code: 'ABCDEF',
        host: { id: 'host', username: 'Host' },
        now: 0,
        config: { deckPreset, practiceRole: role },
      }),
  ).toThrow(/practice/i);
});
it('rejects an absent reserved role', () =>
  expect(
    () =>
      new GameSession({
        id: 'bad',
        code: 'ABCDEF',
        host: { id: 'host', username: 'Host' },
        now: 0,
        config: { practice: true, practiceRole: Role.FOOL, deckPreset: 'classic' },
      }),
  ).toThrow());
