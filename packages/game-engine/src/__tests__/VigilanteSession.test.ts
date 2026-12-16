import { NightActionType, Role, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
const fixture = () =>
  startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VIGILANTE, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.DEFENDER, count: 1 },
    { role: Role.VILLAGER, count: 3 },
  ]);
it.each(['wolf', 'village', 'blocked', 'skip'] as const)(
  'resolves shot charge, recoil and proof: %s',
  (mode) => {
    let s = fixture();
    const vigilante = actor(s, Role.VIGILANTE),
      target = actor(s, mode === 'wolf' ? Role.WEREWOLF : Role.VILLAGER);
    const saved = s.exportState(),
      input = {
        type: 'vigilante-shot' as const,
        matchId: saved.game.id,
        commandId: 'shot',
        phaseRevision: saved.phaseRevision,
        targetId: mode === 'skip' ? null : target,
      };
    expect(s.dispatch(vigilante, input, saved.lastNow).ok).toBe(true);
    expect(s.dispatch(vigilante, input, saved.lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    if (mode === 'blocked')
      command(s, actor(s, Role.DEFENDER), {
        type: 'night-action',
        actionType: NightActionType.DEFENDER_PROTECT,
        targetId: target,
      });
    next(s);
    next(s);
    const players = s.exportState().game.players;
    expect(requireValue(players.find((p) => p.id === target)).isAlive).toBe(
      mode === 'skip' || mode === 'blocked',
    );
    expect(requireValue(players.find((p) => p.id === vigilante)).isAlive).toBe(mode !== 'village');
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(vigilante, s.exportState().lastNow).vigilante?.shotAvailable).toBe(
      mode === 'skip',
    );
    if (mode !== 'skip') {
      const bad = s.exportState();
      requireValue(requireValue(bad.vigilanteChoices)[0]).targetId = null;
      expect(() => GameSession.restore(bad)).toThrow();
    }
  },
);
it('rejects another actor and self-target without consuming a charge', () => {
  const s = fixture(),
    vigilante = actor(s, Role.VIGILANTE);
  expect(
    command(s, actor(s, Role.VILLAGER), { type: 'vigilante-shot', targetId: vigilante }).ok,
  ).toBe(false);
  expect(command(s, vigilante, { type: 'vigilante-shot', targetId: vigilante }).ok).toBe(false);
  expect(s.snapshotFor(vigilante, 0).vigilante?.shotAvailable).toBe(true);
});
