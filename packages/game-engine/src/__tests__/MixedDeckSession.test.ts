import {
  GamePhase,
  NightActionType,
  Role,
  Team,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { GameSession } from '../GameSession';

const definition = (roles: Array<{ role: Role; count: number }>) => ({
  version: 1 as const,
  source: 'custom' as const,
  name: 'Mixed party',
  seats: roles.reduce((sum, entry) => sum + entry.count, 0),
  roles,
});
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      commandId: crypto.randomUUID(),
      matchId: 'mixed',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
function start(roles: Array<{ role: Role; count: number }>) {
  const deck = definition(roles);
  const s = new GameSession(
    {
      id: 'mixed',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckSelection: { kind: 'custom', definition: deck } },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let i = 1; i < deck.seats; i++) s.admit({ id: `p${i}`, username: `Player ${i}` }, 0);
  for (const p of s.exportState().game.players)
    expect(act(s, p.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(s, 'p0', { type: 'start' }).ok).toBe(true);
  return s;
}
const role = (s: GameSession, r: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === r)).id;
const advance = (s: GameSession) => s.tick(requireValue(s.exportState().deadlineAt));
describe('composition-driven mixed authority', () => {
  it('fixes custom capacity, protects both Doctor and Guard targets and restores accepted actions', () => {
    let s = start([
      { role: Role.WEREWOLF, count: 2 },
      { role: Role.DOCTOR, count: 1 },
      { role: Role.GUARD, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.WOLF_CUB, count: 1 },
      { role: Role.VILLAGER, count: 2 },
    ]);
    expect(s.exportState().game.config.minPlayers).toBe(8);
    const guard = role(s, Role.GUARD),
      doctor = role(s, Role.DOCTOR),
      villager = role(s, Role.VILLAGER);
    expect(
      act(s, doctor, {
        type: 'night-action',
        actionType: NightActionType.DOCTOR_PROTECT,
        targetId: guard,
      }).ok,
    ).toBe(true);
    expect(
      act(s, guard, {
        type: 'night-action',
        actionType: NightActionType.GUARD_PROTECT,
        targetId: villager,
      }).ok,
    ).toBe(true);
    for (const p of s.exportState().game.players.filter((p) => p.team === Team.WEREWOLF))
      act(s, p.id, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: villager,
      });
    s = GameSession.restore(s.exportState());
    advance(s);
    advance(s);
    expect(requireValue(s.exportState().game.players.find((p) => p.id === villager)).isAlive).toBe(
      true,
    );
  });
  it('blocks Alpha with Defender and resolves conversions before investigators', () => {
    let s = start([
      { role: Role.ALPHA_WEREWOLF, count: 1 },
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.DEFENDER, count: 1 },
      { role: Role.SEER, count: 1 },
      { role: Role.FORTUNE_TELLER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.VILLAGER, count: 2 },
    ]);
    const alpha = role(s, Role.ALPHA_WEREWOLF),
      defender = role(s, Role.DEFENDER),
      target = role(s, Role.VILLAGER),
      seer = role(s, Role.SEER);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: target }).ok).toBe(true);
    expect(
      act(s, defender, {
        type: 'night-action',
        actionType: NightActionType.DEFENDER_PROTECT,
        targetId: target,
      }).ok,
    ).toBe(true);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: target,
      }).ok,
    ).toBe(true);
    s = GameSession.restore(s.exportState());
    advance(s);
    advance(s);
    expect(s.snapshotFor(alpha, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'conversion',
      round: 1,
      targetId: target,
      outcome: 'blocked',
    });
    expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: target,
      team: null,
    });
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('expands Beauty and Cupid links to a fixed point before the Hunter window', () => {
    let s = start([
      { role: Role.BEAUTY_WEREWOLF, count: 1 },
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.CUPID, count: 1 },
      { role: Role.HUNTER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.VILLAGER, count: 3 },
    ]);
    const beauty = role(s, Role.BEAUTY_WEREWOLF),
      cupid = role(s, Role.CUPID),
      hunter = role(s, Role.HUNTER),
      villager = role(s, Role.VILLAGER),
      witch = role(s, Role.WITCH);
    act(s, cupid, { type: 'cupid-link', targetIds: [villager, hunter] });
    advance(s);
    act(s, beauty, { type: 'beauty-charm', targetId: villager });
    advance(s);
    act(s, witch, { type: 'witch-action', potion: 'poison', targetId: beauty });
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(
      s
        .exportState()
        .game.players.filter((p) => !p.isAlive)
        .map((p) => p.id),
    ).toEqual(expect.arrayContaining([beauty, villager, hunter]));
    s = GameSession.restore(s.exportState());
    expect(act(s, hunter, { type: 'hunter-shot', targetId: null }).ok).toBe(true);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('keeps accepted protection after Alpha converts its actor and updates only the lover pair objective', () => {
    let s = start([
      { role: Role.ALPHA_WEREWOLF, count: 1 },
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.CUPID, count: 1 },
      { role: Role.GUARD, count: 1 },
      { role: Role.SEER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.VILLAGER, count: 2 },
    ]);
    const alpha = role(s, Role.ALPHA_WEREWOLF),
      guard = role(s, Role.GUARD),
      cupid = role(s, Role.CUPID),
      villager = role(s, Role.VILLAGER),
      seer = role(s, Role.SEER);
    act(s, cupid, { type: 'cupid-link', targetIds: [guard, villager] });
    advance(s);
    act(s, guard, {
      type: 'night-action',
      actionType: NightActionType.GUARD_PROTECT,
      targetId: seer,
    });
    act(s, alpha, { type: 'alpha-convert', targetId: guard });
    for (const p of s.exportState().game.players.filter((p) => p.team === Team.WEREWOLF))
      act(s, p.id, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      });
    advance(s);
    advance(s);
    expect(s.exportState().game.players.find((p) => p.id === seer)?.isAlive).toBe(true);
    expect(s.snapshotFor(guard, s.exportState().lastNow).lover?.objective).toBe('last-pair');
    expect(s.snapshotFor(cupid, s.exportState().lastNow).lover).toBeNull();
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(guard, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
    expect(s.exportState().initialAssignments?.find((p) => p.playerId === guard)?.role).toBe(
      Role.GUARD,
    );
  });
  it('restores a converted Lookout with White while retaining the preconversion peek', () => {
    const s = start([
      { role: Role.ALPHA_WEREWOLF, count: 1 },
      { role: Role.WHITE_WEREWOLF, count: 1 },
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.LITTLE_GIRL, count: 1 },
      { role: Role.SEER, count: 1 },
      { role: Role.WITCH, count: 1 },
      { role: Role.HUNTER, count: 1 },
      { role: Role.VILLAGER, count: 5 },
    ]);
    const lookout = role(s, Role.LITTLE_GIRL),
      alpha = role(s, Role.ALPHA_WEREWOLF);
    act(s, lookout, { type: 'lookout-peek', peek: true });
    act(s, alpha, { type: 'alpha-convert', targetId: lookout });
    advance(s);
    advance(s);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
    expect(s.snapshotFor(lookout, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
    const peek = s
      .snapshotFor(lookout, s.exportState().lastNow)
      .privateResults.find((result) => result.type === 'peek');
    expect(peek?.type === 'peek' && peek.playerIds.includes(lookout)).toBe(false);
  });
});
