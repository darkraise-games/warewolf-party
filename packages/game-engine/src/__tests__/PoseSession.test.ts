import { requireValue } from '@warewolf-party/shared';
import { describe, expect, it, vi } from 'vitest';

import { GameSession } from '../GameSession';

function game(cosmetic: () => number) {
  return new GameSession(
    {
      id: 'pose',
      code: 'ABCDEF',
      now: 0,
      host: { id: 'host', username: 'Host', characterVariant: 'female' },
    },
    () => 0.999,
    cosmetic,
  );
}
describe('authority-owned body pose', () => {
  it('draws gaze and pose independently for host, human and bot and ignores incoming pose', () => {
    const draws = [0, 0.8, 0.8, 0.2, 0.4, 0.6];
    const random = vi.fn(() => requireValue(draws.shift()));
    const session = game(random);
    session.admit(
      {
        id: 'human',
        username: 'Human',
        characterVariant: 'male',
        characterPose: 'front',
        characterGaze: 'forward',
      } as never,
      0,
    );
    session.addBot({ id: 'bot', username: 'Bot', characterVariant: 'female' }, 0);
    expect(
      session.exportState().game.players.map((p) => [p.characterGaze, p.characterPose]),
    ).toEqual([
      ['forward', 'front'],
      ['right', 'original'],
      ['left', 'front'],
    ]);
    expect(random).toHaveBeenCalledTimes(6);
  });
  it('preserves assigned pose and missing legacy fields during draw-free restore', () => {
    const saved = game(() => 0.8).exportState();
    const random = vi.fn(() => 0);
    const restored = GameSession.restore(saved, random, random);
    expect(restored.exportState()).toEqual(saved);
    restored.setConnected('host', false, 0);
    restored.setConnected('host', true, 0);
    expect(restored.snapshotFor('host', 0).myPlayer?.characterPose).toBe('front');
    delete requireValue(saved.game.players[0]).characterPose;
    expect(GameSession.restore(saved, random, random).exportState()).toEqual(saved);
    delete requireValue(saved.game.players[0]).characterGaze;
    expect(GameSession.restore(saved, random, random).exportState()).toEqual(saved);
    expect(random).not.toHaveBeenCalled();
  });
  it.each(['back', null, 1])('rejects invalid saved pose %j', (characterPose) => {
    const saved = game(() => 0).exportState();
    Object.assign(requireValue(saved.game.players[0]), { characterPose });
    expect(() => GameSession.restore(saved)).toThrow(/appearance|pose/i);
  });
  it('rejects a saved front pose without gaze', () => {
    const saved = game(() => 0.8).exportState();
    delete requireValue(saved.game.players[0]).characterGaze;
    expect(() => GameSession.restore(saved)).toThrow(/appearance|gaze|pose/i);
  });
});
