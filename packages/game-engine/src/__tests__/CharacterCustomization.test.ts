import {
  createCharacterLook,
  GamePhase,
  NightActionType,
  Role,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { GameSession } from '../GameSession';

function lobby() {
  return new GameSession(
    {
      id: 'look',
      code: 'ABCDEF',
      host: { id: 'host', username: 'Host', characterLook: createCharacterLook('female') },
      now: 0,
      config: { practice: true },
    },
    () => 0.999,
  );
}
function customize(session: GameSession, look = createCharacterLook('male'), commandId = 'look-1') {
  return {
    type: 'customize-character',
    look,
    commandId,
    matchId: 'look',
    phaseRevision: session.snapshotFor('host', 0).phaseRevision,
  } as SessionCommand;
}

describe('authoritative character customization', () => {
  it('preserves and isolates admitted looks through restoration and re-admission', () => {
    const session = lobby();
    const look = createCharacterLook('male');
    session.admit({ id: 'peer', username: 'Peer', characterLook: look }, 0);
    look.style = 'anime';
    expect(session.snapshotFor('host', 0).game.players[1]?.characterLook?.style).toBe('game');
    const saved = session.exportState();
    expect(GameSession.restore(saved).exportState().game.players).toEqual(saved.game.players);
    const next = new GameSession({
      id: 'next',
      code: 'ABCDEF',
      host: requireValue(saved.game.players[0]),
      now: 0,
    });
    expect(next.snapshotFor('host', 0).myPlayer?.characterLook).toEqual(
      createCharacterLook('female'),
    );
  });
  it('changes only the caller, retains deduplication and restores saved receipts', () => {
    const session = lobby();
    session.admit({ id: 'peer', username: 'Peer' }, 0);
    const before = session.snapshotFor('host', 0);
    const input = customize(session, {
      ...createCharacterLook('male'),
      style: 'anime',
      faceShape: 'square',
    });
    expect(session.dispatch('peer', input, 0).ok).toBe(true);
    expect(session.snapshotFor('host', 0).myPlayer?.characterLook).toEqual(
      before.myPlayer?.characterLook,
    );
    expect(session.snapshotFor('peer', 0).myPlayer?.characterLook).toMatchObject({
      style: 'anime',
      faceShape: 'square',
    });
    const revision = session.exportState().revision;
    expect(GameSession.restore(session.exportState()).dispatch('peer', input, 0)).toMatchObject({
      ok: true,
      duplicate: true,
      revision,
    });
    expect(
      session.dispatch(
        'peer',
        { ...input, look: createCharacterLook('female') } as SessionCommand,
        0,
      ),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
  });
  it('rejects malformed looks on admission, restoration and commands without mutation', () => {
    const session = lobby();
    const invalid = { ...createCharacterLook(), faceShape: 'invalid' };
    expect(() =>
      session.admit({ id: 'peer', username: 'Peer', characterLook: invalid } as never, 0),
    ).toThrow(/look/i);
    const before = session.exportState();
    expect(
      session.dispatch('host', { ...customize(session), look: invalid } as never, 0),
    ).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    expect(session.exportState()).toEqual(before);
    requireValue(before.game.players[0]).characterLook = invalid as never;
    expect(() => GameSession.restore(before)).toThrow(/look/i);
  });
  it('blocks changes during play and permits them after completion', () => {
    const session = lobby();
    for (let i = 1; i < 6; i++) session.admit({ id: `peer:${i}`, username: `Peer ${i}` }, 0);
    const send = (body: object, commandId: string, playerId = 'host') =>
      session.dispatch(
        playerId,
        {
          commandId,
          matchId: 'look',
          phaseRevision: session.exportState().phaseRevision,
          ...body,
        } as SessionCommand,
        session.exportState().lastNow,
      );
    for (const player of session.exportState().game.players.slice(1))
      expect(send({ type: 'ready', ready: true }, `ready:${player.id}`, player.id).ok).toBe(true);
    expect(send({ type: 'ready', ready: true }, 'ready').ok).toBe(true);
    expect(send({ type: 'start' }, 'start').ok).toBe(true);
    expect(
      send({ type: 'customize-character', look: createCharacterLook() }, 'active'),
    ).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
    const wolf = requireValue(
      session.exportState().game.players.find((player) => player.role === Role.WEREWOLF),
    );
    const victim = requireValue(
      session
        .exportState()
        .game.players.find((player) => player.role === Role.VILLAGER && player.id !== 'host'),
    );
    expect(
      send(
        { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId: victim.id },
        'attack',
        wolf.id,
      ).ok,
    ).toBe(true);
    session.tick(requireValue(session.exportState().deadlineAt));
    session.tick(requireValue(session.exportState().deadlineAt));
    for (const player of session.exportState().game.players.filter((player) => player.isAlive))
      expect(send({ type: 'vote', targetId: wolf.id }, `vote:${player.id}`, player.id).ok).toBe(
        true,
      );
    session.tick(requireValue(session.exportState().deadlineAt));
    expect(session.exportState().game.phase).toBe(GamePhase.GAME_OVER);
    expect(send({ type: 'customize-character', look: createCharacterLook() }, 'after').ok).toBe(
      true,
    );
  });
});
