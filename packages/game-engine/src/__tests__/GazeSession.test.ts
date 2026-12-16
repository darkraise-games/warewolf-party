import { Role, type SessionCommand, requireValue } from '@warewolf-party/shared';
import { describe, expect, it, vi } from 'vitest';

import { GameSession } from '../GameSession';

function game(gazeRandom: () => number, gameplayRandom: () => number = () => 0.999) {
  return new GameSession(
    {
      id: 'gaze',
      code: 'ABCDEF',
      host: { id: 'host', username: 'Host', characterVariant: 'female' },
      now: 0,
    },
    gameplayRandom,
    gazeRandom,
  );
}
function start(s: GameSession) {
  for (let i = 1; i < 6; i++)
    s.admit({ id: `p${i}`, username: `Player ${i}`, characterVariant: 'male' }, 0);
  for (const p of s.exportState().game.players)
    expect(
      s.dispatch(
        p.id,
        { type: 'ready', ready: true, commandId: `r-${p.id}`, matchId: 'gaze', phaseRevision: 0 },
        0,
      ).ok,
    ).toBe(true);
  expect(
    s.dispatch('host', { type: 'start', commandId: 'start', matchId: 'gaze', phaseRevision: 0 }, 0)
      .ok,
  ).toBe(true);
}
describe('saved character gaze', () => {
  it('keeps default cosmetic draws out of the default gameplay stream', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.999);
    try {
      const s = new GameSession({
        id: 'gaze',
        code: 'ABCDEF',
        host: { id: 'host', username: 'Host', characterVariant: 'female' },
        now: 0,
      });
      expect(random).not.toHaveBeenCalled();
      start(s);
      expect(random).toHaveBeenCalledTimes(5);
    } finally {
      random.mockRestore();
    }
  });
  it('assigns independently at admission for host, human and bot without accepting a client preference', () => {
    const cosmetic = vi
      .fn()
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.8)
      .mockReturnValueOnce(0.4)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.8)
      .mockReturnValueOnce(0.8);
    const gameplay = vi.fn(() => 0.999),
      s = game(cosmetic, gameplay);
    s.admit(
      {
        id: 'human',
        username: 'Human',
        characterVariant: 'male',
        characterGaze: 'forward',
      } as never,
      0,
    );
    s.addBot({ id: 'bot', username: 'Bot', characterVariant: 'female' }, 0);
    expect(s.exportState().game.players.map((p) => p.characterGaze)).toEqual([
      'forward',
      'left',
      'right',
    ]);
    expect(gameplay).not.toHaveBeenCalled();
    expect(cosmetic).toHaveBeenCalledTimes(6);
  });
  it('retains saved gaze without drawing during restore, reconnect or phase change', () => {
    const s = game(() => 0.4);
    start(s);
    const before = s.exportState(),
      gameplay = vi.fn(() => 0.999),
      cosmetic = vi.fn(() => 0.8);
    const restored = GameSession.restore(before, gameplay, cosmetic);
    expect(restored.exportState()).toEqual(before);
    restored.setConnected('host', false, 0);
    restored.setConnected('host', true, 0);
    restored.tick(requireValue(before.deadlineAt));
    expect(
      restored.snapshotFor('host', restored.exportState().lastNow).myPlayer?.characterGaze,
    ).toBe('left');
    expect(gameplay).not.toHaveBeenCalled();
    expect(cosmetic).not.toHaveBeenCalled();
  });
  it('does not add gaze to legacy saves, and retains the cosmetic generator for fresh admissions', () => {
    const s = game(() => 0);
    const saved = s.exportState();
    for (const p of saved.game.players) {
      delete p.characterGaze;
      delete p.characterPose;
    }
    const cosmetic = vi.fn(() => 0.8),
      restored = GameSession.restore(saved, () => 0.999, cosmetic);
    expect(restored.exportState()).toEqual(saved);
    expect(cosmetic).not.toHaveBeenCalled();
    restored.admit({ id: 'new', username: 'New', characterVariant: 'female' }, 0);
    expect(restored.exportState().game.players[1]?.characterGaze).toBe('right');
    expect(cosmetic).toHaveBeenCalledTimes(2);
  });
  it.each(['up', '', null, 1])('rejects invalid saved gaze %j', (characterGaze) => {
    const saved = game(() => 0).exportState();
    Object.assign(requireValue(saved.game.players[0]), { characterGaze });
    expect(() => GameSession.restore(saved)).toThrow(/gaze/i);
  });
  it('does not alter role assignments or gameplay random consumption', () => {
    const leftRandom = vi.fn(() => 0.8),
      rightRandom = vi.fn(() => 0.8);
    const first = game(() => 0, leftRandom),
      second = game(() => 0.999, rightRandom);
    start(first);
    start(second);
    expect(first.exportState().game.players.map((p) => p.role)).toEqual(
      second.exportState().game.players.map((p) => p.role),
    );
    expect(leftRandom.mock.calls).toHaveLength(rightRandom.mock.calls.length);
    expect(first.exportState().game.players.some((p) => p.role === Role.WEREWOLF)).toBe(true);
    const body: SessionCommand = {
      type: 'vote',
      commandId: 'not-open',
      matchId: 'gaze',
      phaseRevision: 1,
      targetId: null,
    };
    expect(first.dispatch('host', body, 0).ok).toBe(false);
  });
});
