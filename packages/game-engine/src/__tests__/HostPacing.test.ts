import { GamePhase, Role, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
it('preserves remaining time and choices, blocks progression, and permits exact retries while paused', () => {
  let s = startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ]);
  const saved = s.exportState(),
    input = {
      type: 'pause-match' as const,
      matchId: saved.game.id,
      phaseRevision: saved.phaseRevision,
      commandId: 'pause',
    };
  const result = s.dispatch('p0', input, 300);
  expect(result.ok).toBe(true);
  expect(s.dispatch('p0', input, 400)).toMatchObject({ ok: true, duplicate: true });
  expect(s.tick(5000)).toBe(false);
  expect(s.runBots(5000)).toEqual([]);
  expect(
    command(s, actor(s, Role.WEREWOLF), {
      type: 'night-action',
      actionType: 'WEREWOLF_KILL',
      targetId: null,
    }).ok,
  ).toBe(false);
  s = GameSession.restore(s.exportState());
  expect(s.snapshotFor('p0', 5000).paused).toBe(true);
  expect(s.dispatch('p0', { ...input, type: 'resume-match', commandId: 'resume' }, 5000).ok).toBe(
    true,
  );
  expect(s.exportState().deadlineAt).toBe(5700);
  expect(s.exportState().phaseRevision).toBe(saved.phaseRevision);
  next(s);
  expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
  expect(command(s, 'p1', { type: 'advance-discussion' }).ok).toBe(false);
  expect(command(s, 'p0', { type: 'advance-discussion' }).ok).toBe(true);
  expect(s.exportState().game.phase).toBe(GamePhase.DAY_VOTING);
});
it('rejects non-host pacing and manual night skipping', () => {
  const s = startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ]);
  expect(command(s, 'p1', { type: 'pause-match' }).ok).toBe(false);
  expect(command(s, 'p0', { type: 'advance-discussion' }).ok).toBe(false);
});
it.each([Role.CUPID, Role.WITCH, Role.HUNTER])(
  'retains the %s decision window and accepted effects through paused recovery',
  (role) => {
    let s = startCustom([
      { role: Role.WEREWOLF, count: 1 },
      { role, count: 1 },
      { role: Role.VILLAGER, count: 4 },
    ]);
    if (role === Role.CUPID) {
      expect(
        command(s, actor(s, role), {
          type: 'cupid-link',
          targetIds: [actor(s, Role.WEREWOLF), actor(s, Role.VILLAGER)],
        }).ok,
      ).toBe(true);
      expect(s.exportState().game.phase).toBe(GamePhase.CUPID_LINK);
    } else {
      const target = actor(s, role === Role.HUNTER ? Role.HUNTER : Role.VILLAGER);
      expect(
        command(s, actor(s, Role.WEREWOLF), {
          type: 'night-action',
          actionType: 'WEREWOLF_KILL',
          targetId: target,
        }).ok,
      ).toBe(true);
      next(s);
      expect(s.exportState().game.phase).toBe(
        role === Role.HUNTER ? GamePhase.HUNTER_SHOT : GamePhase.WITCH_ACTION,
      );
      if (role === Role.WITCH)
        expect(command(s, actor(s, role), { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    }
    const before = s.exportState();
    const pauseAt = before.lastNow + 1;
    expect(
      s.dispatch(
        'p0',
        {
          type: 'pause-match',
          commandId: 'pause-window',
          matchId: before.game.id,
          phaseRevision: before.phaseRevision,
        },
        pauseAt,
      ).ok,
    ).toBe(true);
    s = GameSession.restore(s.exportState());
    expect(s.tick(pauseAt + 100000)).toBe(false);
    expect(s.runBots(pauseAt + 100000)).toEqual([]);
    const paused = s.exportState();
    expect(paused.pendingWitchNight).toEqual(before.pendingWitchNight);
    expect(paused.pendingHunterShot).toEqual(before.pendingHunterShot);
    expect(paused.cupidSelection).toEqual(before.cupidSelection);
    expect(paused.witchPotions).toEqual(before.witchPotions);
    expect(paused.actions).toEqual(before.actions);
    expect(command(s, 'p0', { type: 'resume-match' }).ok).toBe(true);
    expect(s.exportState().game.phase).toBe(before.game.phase);
    expect(s.exportState().phaseRevision).toBe(before.phaseRevision);
    expect(requireValue(s.exportState().deadlineAt) - s.exportState().lastNow).toBe(
      requireValue(before.deadlineAt) - pauseAt,
    );
    if (role === Role.HUNTER) {
      expect(command(s, actor(s, role), { type: 'hunter-shot', targetId: null }).ok).toBe(true);
    } else {
      const receipt = requireValue(
        before.receipts
          .slice()
          .reverse()
          .find(
            (value) => value.command.type === (role === Role.CUPID ? 'cupid-link' : 'witch-action'),
          ),
      );
      expect(s.dispatch(receipt.playerId, receipt.command, s.exportState().lastNow)).toMatchObject({
        ok: true,
        duplicate: true,
      });
      next(s);
    }
  },
);
