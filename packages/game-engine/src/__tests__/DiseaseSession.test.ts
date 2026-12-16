import { GamePhase, NightActionType, Role } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
const roles = [
  { role: Role.WEREWOLF, count: 1 },
  { role: Role.DISEASED_VILLAGER, count: 1 },
  { role: Role.WITCH, count: 1 },
  { role: Role.VILLAGER, count: 3 },
];
const attack = (s: GameSession, targetId: string) =>
  expect(
    command(s, actor(s, Role.WEREWOLF), {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId,
    }).ok,
  ).toBe(true);
it('suppresses exactly the next collective night after effective pack death and validates restored causality', () => {
  let s = startCustom(roles);
  const diseased = actor(s, Role.DISEASED_VILLAGER),
    wolf = actor(s, Role.WEREWOLF);
  attack(s, diseased);
  next(s);
  command(s, actor(s, Role.WITCH), { type: 'witch-action', potion: 'skip' });
  next(s);
  expect(s.exportState().game.players.find((p) => p.id === diseased)?.isAlive).toBe(false);
  s = GameSession.restore(s.exportState());
  next(s);
  next(s);
  const view = s.snapshotFor(wolf, s.exportState().lastNow);
  expect(view.pack?.attackSlots).toBe(0);
  expect(view.actionRequired).toBe(false);
  expect(
    command(s, wolf, {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: null,
    }),
  ).toMatchObject({ ok: false, code: 'ABILITY_UNAVAILABLE' });
  s = GameSession.restore(s.exportState());
  const broken = s.exportState();
  delete broken.diseaseTrigger;
  expect(() => GameSession.restore(broken)).toThrow();
  next(s);
  next(s);
  next(s);
  next(s);
  expect(s.exportState().game.phase).toBe(GamePhase.NIGHT);
  expect(s.snapshotFor(wolf, s.exportState().lastNow).pack?.attackSlots).toBe(1);
});
it.each(['heal', 'poison-only', 'pack-plus-poison'] as const)(
  'uses effective pack causality for %s',
  (mode) => {
    const s = startCustom(roles),
      diseased = actor(s, Role.DISEASED_VILLAGER),
      witch = actor(s, Role.WITCH);
    if (mode !== 'poison-only') attack(s, diseased);
    next(s);
    command(
      s,
      witch,
      mode === 'heal'
        ? { type: 'witch-action', potion: 'heal' }
        : { type: 'witch-action', potion: 'poison', targetId: diseased },
    );
    next(s);
    expect(!!s.exportState().diseaseTrigger).toBe(mode === 'pack-plus-poison');
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  },
);
it.each([Role.DOCTOR, Role.GUARD, Role.DEFENDER])(
  'does not trigger after %s prevents pack damage',
  (protector) => {
    const s = startCustom([
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.DISEASED_VILLAGER, count: 1 },
      { role: protector, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.VILLAGER, count: 2 },
    ]);
    const diseased = actor(s, Role.DISEASED_VILLAGER);
    command(s, actor(s, protector), {
      type: 'night-action',
      actionType:
        protector === Role.DOCTOR
          ? NightActionType.DOCTOR_PROTECT
          : protector === Role.GUARD
            ? NightActionType.GUARD_PROTECT
            : NightActionType.DEFENDER_PROTECT,
      targetId: diseased,
    });
    attack(s, diseased);
    next(s);
    next(s);
    expect(s.exportState().diseaseTrigger).toBeUndefined();
    expect(s.exportState().game.players.find((player) => player.id === diseased)?.isAlive).toBe(
      true,
    );
  },
);
it('consumes Cub bonus on the skipped night while White can still make an independent kill', () => {
  let s = startCustom([
    { role: Role.WOLF_CUB, count: 1 },
    { role: Role.WHITE_WEREWOLF, count: 1 },
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.DISEASED_VILLAGER, count: 1 },
    { role: Role.CUPID, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.HUNTER, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.DEFENDER, count: 1 },
    { role: Role.VILLAGER, count: 3 },
  ]);
  const diseased = actor(s, Role.DISEASED_VILLAGER),
    cub = actor(s, Role.WOLF_CUB),
    white = actor(s, Role.WHITE_WEREWOLF),
    wolf = actor(s, Role.WEREWOLF);
  command(s, actor(s, Role.CUPID), { type: 'cupid-link', targetIds: [cub, diseased] });
  next(s);
  for (const id of [cub, white, wolf])
    command(s, id, {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: diseased,
    });
  next(s);
  command(s, actor(s, Role.WITCH), { type: 'witch-action', potion: 'skip' });
  next(s);
  next(s);
  next(s);
  expect(s.snapshotFor(white, s.exportState().lastNow).pack?.attackSlots).toBe(0);
  expect(s.exportState().wolfCubDeath?.usedRound).toBe(2);
  expect(command(s, white, { type: 'white-kill', targetId: wolf }).ok).toBe(true);
  s = GameSession.restore(s.exportState());
  next(s);
  next(s);
  next(s);
  next(s);
  expect(s.exportState().game.round).toBe(3);
  expect(s.snapshotFor(white, s.exportState().lastNow).pack?.attackSlots).toBe(1);
  expect(s.exportState().wolfCubDeath?.usedRound).toBe(2);
});
