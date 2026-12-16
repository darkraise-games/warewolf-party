import { NightActionType, Role, Team, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
function fixture() {
  return startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.CURSED_VILLAGER, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.FORTUNE_TELLER, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.DEFENDER, count: 1 },
    { role: Role.VILLAGER, count: 2 },
  ]);
}
it('converts effective pack damage before investigations and preserves proof across restore', () => {
  let s = fixture();
  const cursed = actor(s, Role.CURSED_VILLAGER),
    wolf = actor(s, Role.WEREWOLF),
    seer = actor(s, Role.SEER),
    fortune = actor(s, Role.FORTUNE_TELLER);
  command(s, wolf, {
    type: 'night-action',
    actionType: NightActionType.WEREWOLF_KILL,
    targetId: cursed,
  });
  command(s, seer, {
    type: 'night-action',
    actionType: NightActionType.SEER_INVESTIGATE,
    targetId: cursed,
  });
  command(s, fortune, { type: 'fortune-check', targetIds: [cursed, wolf] });
  next(s);
  next(s);
  expect(s.snapshotFor(cursed, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
  expect(s.exportState().game.players.find((p) => p.id === cursed)?.isAlive).toBe(true);
  expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'investigation',
    round: 1,
    targetId: cursed,
    team: Team.WEREWOLF,
  });
  expect(s.snapshotFor(fortune, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'pair-investigation',
    round: 1,
    targetIds: [cursed, wolf],
    result: 'same',
  });
  s = GameSession.restore(s.exportState());
  const bad = s.exportState();
  requireValue(requireValue(bad.cursedConversions)[0]).actions = [];
  expect(() => GameSession.restore(bad)).toThrow();
});
it.each(['shield', 'heal', 'poison'] as const)(
  'resolves Cursed prevention and independent damage: %s',
  (effect) => {
    const s = fixture(),
      cursed = actor(s, Role.CURSED_VILLAGER);
    command(s, actor(s, Role.WEREWOLF), {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: cursed,
    });
    if (effect === 'shield')
      command(s, actor(s, Role.DEFENDER), {
        type: 'night-action',
        actionType: NightActionType.DEFENDER_PROTECT,
        targetId: cursed,
      });
    next(s);
    if (effect !== 'shield')
      command(s, actor(s, Role.WITCH), { type: 'witch-action', potion: effect, targetId: cursed });
    next(s);
    const player = requireValue(s.exportState().game.players.find((p) => p.id === cursed));
    expect(player.role).toBe(effect === 'poison' ? Role.WEREWOLF : Role.CURSED_VILLAGER);
    expect(player.isAlive).toBe(effect !== 'poison');
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  },
);
