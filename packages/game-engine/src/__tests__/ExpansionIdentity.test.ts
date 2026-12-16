import { Role, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { command, startCustom } from './fixtures/sessionFixture';
it('rejects disagreement between the configured custom selection and saved deck identity', () => {
  const s = startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ]);
  const bad = s.exportState();
  if (bad.game.config.deckSelection?.kind === 'custom')
    bad.game.config.deckSelection.definition.name = 'Different identity';
  expect(() => GameSession.restore(bad)).toThrow();
  const source = s.exportState();
  requireValue(source.deckDefinition).source = 'preset';
  requireValue(source.deckDefinition).presetId = 'classic';
  expect(() => GameSession.restore(source)).toThrow();
});
it('rejects a changed reserved practice role that disagrees with the immutable host assignment', () => {
  const s = new GameSession(
    {
      id: 'lesson',
      code: 'ABCDEF',
      host: { id: 'host', username: 'Learner' },
      now: 0,
      config: {
        practice: true,
        practiceRole: Role.VIGILANTE,
        deckPreset: 'vigilante',
        maxPlayers: 6,
      },
    },
    () => 0.999,
  );
  for (let index = 1; index < 6; index++)
    s.addBot({ id: `bot-${index}`, username: `Bot ${index}` }, 0);
  command(s, 'host', { type: 'ready', ready: true });
  command(s, 'host', { type: 'start' });
  const bad = s.exportState();
  bad.game.config.practiceRole = Role.SEER;
  expect(() => GameSession.restore(bad)).toThrow();
});
