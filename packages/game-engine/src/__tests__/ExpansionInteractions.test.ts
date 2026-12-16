import { GamePhase, NightActionType, Role, Team, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
it('finishes accepted support and blocked shots across conversion, chained death and Hunter before victory', () => {
  let s = startCustom(
    [
      Role.ALPHA_WEREWOLF,
      Role.WEREWOLF,
      Role.CURSED_VILLAGER,
      Role.VIGILANTE,
      Role.SEER,
      Role.DOCTOR,
      Role.GUARD,
      Role.DEFENDER,
      Role.ELDER,
      Role.CUPID,
      Role.HUNTER,
      Role.WITCH,
    ].map((role) => ({ role, count: 1 })),
  );
  const ids = Object.fromEntries(
      s.exportState().game.players.map((p) => [requireValue(p.role), p.id]),
    ),
    guard = requireValue(ids[Role.GUARD]),
    cursed = requireValue(ids[Role.CURSED_VILLAGER]),
    vig = requireValue(ids[Role.VIGILANTE]),
    hunter = requireValue(ids[Role.HUNTER]);
  command(s, requireValue(ids[Role.CUPID]), { type: 'cupid-link', targetIds: [hunter, vig] });
  next(s);
  command(s, guard, {
    type: 'night-action',
    actionType: NightActionType.GUARD_PROTECT,
    targetId: cursed,
  });
  command(s, requireValue(ids[Role.DEFENDER]), {
    type: 'night-action',
    actionType: NightActionType.DEFENDER_PROTECT,
    targetId: ids[Role.DOCTOR],
  });
  command(s, requireValue(ids[Role.WEREWOLF]), {
    type: 'night-action',
    actionType: NightActionType.WEREWOLF_KILL,
    targetId: cursed,
  });
  command(s, requireValue(ids[Role.ALPHA_WEREWOLF]), { type: 'alpha-convert', targetId: guard });
  command(s, vig, { type: 'vigilante-shot', targetId: ids[Role.DOCTOR] });
  command(s, requireValue(ids[Role.SEER]), {
    type: 'night-action',
    actionType: NightActionType.SEER_INVESTIGATE,
    targetId: guard,
  });
  next(s);
  command(s, requireValue(ids[Role.WITCH]), {
    type: 'witch-action',
    potion: 'poison',
    targetId: hunter,
  });
  next(s);
  expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
  expect(s.exportState().winResult).toBeNull();
  expect(s.snapshotFor(cursed, s.exportState().lastNow).myRole).toBe(Role.CURSED_VILLAGER);
  expect(s.snapshotFor(guard, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
  expect(s.snapshotFor(vig, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'vigilante-shot',
    round: 1,
    targetId: ids[Role.DOCTOR],
    outcome: 'blocked',
    recoil: false,
  });
  s = GameSession.restore(s.exportState());
  command(s, hunter, { type: 'hunter-shot', targetId: ids[Role.WEREWOLF] });
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
  const deaths = requireValue(s.exportState().timeline).filter((e) => e.kind === 'death');
  expect(deaths.find((e) => e.targetIds?.includes(vig))?.outcome).toEqual({
    causes: [{ type: 'heartbreak', sourceId: hunter }],
  });
});
it.each(['Doctor', 'Guard'] as const)(
  'prevents Cursed conversion with accepted %s support',
  (kind) => {
    const role = kind === 'Doctor' ? Role.DOCTOR : Role.GUARD,
      s = startCustom([
        { role: Role.WEREWOLF, count: 1 },
        { role: Role.CURSED_VILLAGER, count: 1 },
        { role, count: 1 },
        { role: Role.VILLAGER, count: 3 },
      ]),
      cursed = actor(s, Role.CURSED_VILLAGER);
    command(s, actor(s, role), {
      type: 'night-action',
      actionType:
        kind === 'Doctor' ? NightActionType.DOCTOR_PROTECT : NightActionType.GUARD_PROTECT,
      targetId: cursed,
    });
    command(s, actor(s, Role.WEREWOLF), {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: cursed,
    });
    next(s);
    expect(s.snapshotFor(cursed, s.exportState().lastNow).myRole).toBe(Role.CURSED_VILLAGER);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  },
);
it('classifies Vigilante recoil after Alpha converts its target and finishes an accepted shot by a converted actor', () => {
  let s = startCustom([
    { role: Role.ALPHA_WEREWOLF, count: 1 },
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VIGILANTE, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ]);
  const vig = actor(s, Role.VIGILANTE),
    target = actor(s, Role.VILLAGER);
  command(s, vig, { type: 'vigilante-shot', targetId: target });
  command(s, actor(s, Role.ALPHA_WEREWOLF), { type: 'alpha-convert', targetId: target });
  next(s);
  expect(s.exportState().game.players.find((p) => p.id === vig)?.isAlive).toBe(true);
  expect(s.snapshotFor(vig, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'vigilante-shot',
    round: 1,
    targetId: target,
    outcome: 'killed',
    recoil: false,
  });
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
  s = startCustom([
    { role: Role.ALPHA_WEREWOLF, count: 1 },
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VIGILANTE, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ]);
  const shooter = actor(s, Role.VIGILANTE),
    wolf = actor(s, Role.WEREWOLF);
  command(s, shooter, { type: 'vigilante-shot', targetId: wolf });
  command(s, actor(s, Role.ALPHA_WEREWOLF), { type: 'alpha-convert', targetId: shooter });
  next(s);
  expect(s.snapshotFor(shooter, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
  expect(s.exportState().game.players.find((p) => p.id === wolf)?.isAlive).toBe(false);
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
it('Elder execution suppresses all future new village powers without suppressing Fool', () => {
  const s = startCustom([
    { role: Role.WEREWOLF, count: 2 },
    ...[
      Role.ELDER,
      Role.CURSED_VILLAGER,
      Role.DISEASED_VILLAGER,
      Role.VIGILANTE,
      Role.MILLER,
      Role.SEER,
      Role.FOOL,
    ].map((role) => ({ role, count: 1 })),
    { role: Role.VILLAGER, count: 3 },
  ]);
  const elder = actor(s, Role.ELDER),
    cursed = actor(s, Role.CURSED_VILLAGER),
    fool = actor(s, Role.FOOL);
  next(s);
  next(s);
  for (const player of s.exportState().game.players)
    command(s, player.id, { type: 'vote', targetId: elder });
  next(s);
  expect(
    command(s, actor(s, Role.VIGILANTE), { type: 'vigilante-shot', targetId: cursed }).ok,
  ).toBe(false);
  command(s, actor(s, Role.WEREWOLF), {
    type: 'night-action',
    actionType: NightActionType.WEREWOLF_KILL,
    targetId: cursed,
  });
  next(s);
  expect(s.exportState().game.players.find((p) => p.id === cursed)?.isAlive).toBe(false);
  next(s);
  for (const player of s.exportState().game.players.filter((p) => p.isAlive))
    command(s, player.id, { type: 'vote', targetId: fool });
  next(s);
  expect(s.exportState().winResult?.winningTeam).toBe(Team.FOOL);
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
it('rejects altered historical Pair findings even when the result and history are changed together', () => {
  const s = startCustom([
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.FORTUNE_TELLER, count: 1 },
      { role: Role.VILLAGER, count: 4 },
    ]),
    fortune = actor(s, Role.FORTUNE_TELLER);
  command(s, fortune, {
    type: 'fortune-check',
    targetIds: [actor(s, Role.WEREWOLF), actor(s, Role.VILLAGER)],
  });
  next(s);
  const bad = s.exportState();
  const result = requireValue(
    requireValue(bad.privateResults.find((p) => p.playerId === fortune)).results.find(
      (r) => r.type === 'pair-investigation',
    ),
  );
  if (result.type === 'pair-investigation') result.result = 'same';
  const event = requireValue(
    requireValue(bad.timeline).find((e) => e.kind === 'finding' && e.actorId === fortune),
  );
  if (event.kind === 'finding' && event.outcome.type === 'pair-investigation')
    event.outcome.result = 'same';
  expect(() => GameSession.restore(bad)).toThrow();
});
it('gives Alpha precedence over the Cursed passive on the same pack target', () => {
  const s = startCustom([
      { role: Role.ALPHA_WEREWOLF, count: 1 },
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.CURSED_VILLAGER, count: 1 },
      { role: Role.VILLAGER, count: 5 },
    ]),
    cursed = actor(s, Role.CURSED_VILLAGER);
  command(s, actor(s, Role.ALPHA_WEREWOLF), { type: 'alpha-convert', targetId: cursed });
  command(s, actor(s, Role.WEREWOLF), {
    type: 'night-action',
    actionType: NightActionType.WEREWOLF_KILL,
    targetId: cursed,
  });
  next(s);
  expect(s.snapshotFor(cursed, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
  expect(s.exportState().cursedConversions).toBeUndefined();
  expect(s.exportState().game.players.find((p) => p.id === cursed)?.isAlive).toBe(true);
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
it.each(['Doctor', 'Guard', 'heal'] as const)(
  'Vigilante bypasses %s while prevented pack damage cannot trigger disease',
  (prevention) => {
    const support = prevention === 'Guard' ? Role.GUARD : Role.DOCTOR,
      s = startCustom([
        { role: Role.WEREWOLF, count: 1 },
        { role: Role.VIGILANTE, count: 1 },
        { role: Role.DISEASED_VILLAGER, count: 1 },
        { role: Role.WITCH, count: 1 },
        { role: support, count: 1 },
        { role: Role.VILLAGER, count: 3 },
      ]),
      target = actor(s, Role.DISEASED_VILLAGER),
      shooter = actor(s, Role.VIGILANTE);
    command(s, actor(s, Role.WEREWOLF), {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: target,
    });
    command(s, shooter, { type: 'vigilante-shot', targetId: target });
    if (prevention !== 'heal')
      command(s, actor(s, support), {
        type: 'night-action',
        actionType:
          support === Role.GUARD ? NightActionType.GUARD_PROTECT : NightActionType.DOCTOR_PROTECT,
        targetId: target,
      });
    next(s);
    if (prevention === 'heal')
      command(s, actor(s, Role.WITCH), { type: 'witch-action', potion: 'heal', targetId: target });
    next(s);
    expect(s.exportState().game.players.find((p) => p.id === target)?.isAlive).toBe(false);
    expect(s.exportState().game.players.find((p) => p.id === shooter)?.isAlive).toBe(false);
    expect(s.exportState().diseaseTrigger).toBeUndefined();
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  },
);
it('never grants Fool victory from a secondary linked execution in round two', () => {
  const s = startCustom([
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.CUPID, count: 1 },
      { role: Role.FOOL, count: 1 },
      { role: Role.VILLAGER, count: 5 },
    ]),
    fool = actor(s, Role.FOOL),
    target = actor(s, Role.VILLAGER);
  command(s, actor(s, Role.CUPID), { type: 'cupid-link', targetIds: [fool, target] });
  while (s.exportState().game.round < 2 || s.exportState().game.phase !== GamePhase.DAY_VOTING)
    next(s);
  for (const p of s.exportState().game.players)
    command(s, p.id, { type: 'vote', targetId: target });
  next(s);
  expect(s.exportState().game.players.find((p) => p.id === fool)?.isAlive).toBe(false);
  expect(s.exportState().winResult?.winningTeam).not.toBe(Team.FOOL);
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
it('restores accepted Defender shields for Beauty and Lookout when Alpha converts the Defender that dawn', () => {
  const s = startCustom(
    [
      Role.ALPHA_WEREWOLF,
      Role.BEAUTY_WEREWOLF,
      Role.WHITE_WEREWOLF,
      Role.DEFENDER,
      Role.LITTLE_GIRL,
      Role.WITCH,
      Role.SEER,
      Role.DOCTOR,
      Role.CURSED_VILLAGER,
      Role.VIGILANTE,
      Role.HUNTER,
      Role.VILLAGER,
    ].map((role) => ({ role, count: 1 })),
    () => 0,
  );
  const defender = actor(s, Role.DEFENDER),
    lookout = actor(s, Role.LITTLE_GIRL);
  command(s, defender, {
    type: 'night-action',
    actionType: NightActionType.DEFENDER_PROTECT,
    targetId: lookout,
  });
  command(s, actor(s, Role.ALPHA_WEREWOLF), { type: 'alpha-convert', targetId: defender });
  command(s, actor(s, Role.BEAUTY_WEREWOLF), { type: 'beauty-charm', targetId: lookout });
  command(s, lookout, { type: 'lookout-peek', peek: true });
  next(s);
  next(s);
  expect(s.snapshotFor(defender, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
  expect(s.exportState().game.players.find((p) => p.id === lookout)?.isAlive).toBe(true);
  expect(s.exportState().beautyChoices?.[0]?.outcome).toBe('blocked');
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
