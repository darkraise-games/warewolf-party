import { createCharacterLook, type SessionCommand } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

it('rejects preset changes once the match begins', () => {
  const session = new GameSession(
    {
      id: 'active-presets',
      code: 'ABCDEF',
      host: { id: 'host', username: 'Host' },
      now: 0,
      config: { practice: true },
    },
    () => 0.999,
  );
  for (let index = 0; index < 5; index++)
    session.addBot({ id: `bot:${index}`, username: `Bot ${index}` }, 0);
  const send = (command: object) =>
    session.dispatch(
      'host',
      {
        commandId: JSON.stringify(command),
        matchId: 'active-presets',
        phaseRevision: session.exportState().phaseRevision,
        ...command,
      } as SessionCommand,
      0,
    );
  expect(send({ type: 'ready', ready: true }).ok).toBe(true);
  expect(send({ type: 'start' }).ok).toBe(true);
  const before = session.exportState();
  expect(
    send({ type: 'select-character', selection: { presetId: 'ranger', style: 'anime' } }),
  ).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
  expect(session.exportState()).toEqual(before);
});

it('changes only the caller preset and preserves legacy look data through restoration', () => {
  const legacy = createCharacterLook();
  const session = new GameSession({
    id: 'presets',
    code: 'ABCDEF',
    host: { id: 'host', username: 'Host', characterLook: legacy },
    now: 0,
  });
  session.admit(
    { id: 'peer', username: 'Peer', characterPreset: { presetId: 'baker', style: 'game' } },
    0,
  );
  const command: SessionCommand = {
    type: 'select-character',
    selection: { presetId: 'matriarch', style: 'anime', skin: 'festival', personality: 'stoic' },
    commandId: 'preset',
    matchId: 'presets',
    phaseRevision: session.exportState().phaseRevision,
  };
  expect(session.dispatch('host', command, 0).ok).toBe(true);
  const saved = session.exportState();
  expect(saved.game.players[0]?.characterPreset).toEqual(command.selection);
  expect(saved.game.players[0]?.characterLook).toEqual(legacy);
  expect(saved.game.players[1]?.characterPreset).toEqual({ presetId: 'baker', style: 'game' });
  expect(GameSession.restore(saved).snapshotFor('host', 0).myPlayer?.characterPreset).toEqual(
    command.selection,
  );
  expect(GameSession.restore(saved).dispatch('host', command, 0)).toMatchObject({
    ok: true,
    duplicate: true,
  });
  expect(
    session.dispatch(
      'host',
      { ...command, selection: { presetId: 'missing', style: 'game' }, commandId: 'bad' } as never,
      0,
    ),
  ).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
  expect(() =>
    session.admit(
      {
        id: 'bad',
        username: 'Bad',
        characterPreset: { presetId: 'missing', style: 'game' },
      } as never,
      0,
    ),
  ).toThrow(/preset/i);
});
