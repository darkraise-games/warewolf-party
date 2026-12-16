import { requireValue } from '@warewolf-party/shared';
import { describe, expect, it, vi } from 'vitest';

import { GameSession } from '../GameSession';

describe('authoritative character appearance', () => {
  it('assigns unspecified gender and gaze once without consuming gameplay randomness', () => {
    const gameplay = vi.fn(() => 0.9),
      appearance = vi.fn(() => 0.2);
    const session = new GameSession(
      { id: 'room', code: 'ABC123', host: { id: 'host', username: 'Host' }, now: 0 },
      gameplay,
      appearance,
    );
    expect(session.snapshotFor('host', 0).myPlayer?.characterVariant).toBe('male');
    expect(session.snapshotFor('host', 0).myPlayer?.characterGaze).toBe('forward');
    expect(appearance).toHaveBeenCalledTimes(3);
    session.setConnected('host', false, 0);
    session.setConnected('host', true, 0);
    expect(session.snapshotFor('host', 0).myPlayer?.characterVariant).toBe('male');
    expect(session.snapshotFor('host', 0).myPlayer?.characterGaze).toBe('forward');
    expect(appearance).toHaveBeenCalledTimes(3);
    expect(gameplay).not.toHaveBeenCalled();
  });
  it('preserves explicit variants, bots, saved state and group re-admission', () => {
    const appearance = vi.fn(() => 0.8);
    const session = new GameSession(
      {
        id: 'room',
        code: 'ABC123',
        host: { id: 'host', username: 'Host', characterVariant: 'female' },
        now: 0,
      },
      () => 0.9,
      appearance,
    );
    session.addBot({ id: 'bot', username: 'Bot' }, 0);
    const before = session.exportState();
    expect(before.game.players.map((player) => player.characterVariant)).toEqual([
      'female',
      'female',
    ]);
    const restored = GameSession.restore(before);
    expect(restored.exportState().game.players).toEqual(before.game.players);
    const next = new GameSession({
      id: 'next',
      code: 'DEF123',
      host: requireValue(before.game.players[0]),
      now: 0,
    });
    next.addBot(requireValue(before.game.players[1]), 0);
    expect(next.exportState().game.players.map((player) => player.characterVariant)).toEqual([
      'female',
      'female',
    ]);
  });
  it('restores legacy seats with a stable fallback', () => {
    const session = new GameSession({
      id: 'room',
      code: 'ABC123',
      host: { id: 'host', username: 'Host' },
      now: 0,
    });
    const saved = session.exportState();
    delete requireValue(saved.game.players[0]).characterVariant;
    expect(GameSession.restore(saved).exportState()).toEqual(
      GameSession.restore(saved).exportState(),
    );
    expect(GameSession.restore(saved).snapshotFor('host', 0).myPlayer?.characterVariant).toMatch(
      /^(male|female)$/,
    );
  });
  it('rejects malformed variants on admission and restore', () => {
    const session = new GameSession({
      id: 'room',
      code: 'ABC123',
      host: { id: 'host', username: 'Host' },
      now: 0,
    });
    expect(() =>
      session.admit({ id: 'peer', username: 'Peer', characterVariant: 'unknown' } as never, 0),
    ).toThrow(/variant/i);
    const saved = session.exportState();
    requireValue(saved.game.players[0]).characterVariant = 'unknown' as never;
    expect(() => GameSession.restore(saved)).toThrow(/variant/i);
  });
});
