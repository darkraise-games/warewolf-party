import {
  NightActionType,
  Role,
  Team,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';
import { resolveSeerFinding } from '../SessionInvestigations';

import { startCustom, actor, command, next } from './fixtures/sessionFixture';
function fixture() {
  const s = new GameSession(
    {
      id: 'miller',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'miller' },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let index = 1; index < 6; index++)
    s.admit({ id: `p${index}`, username: `Peer ${index}` }, 0);
  for (const p of s.exportState().game.players) act(s, p.id, { type: 'ready', ready: true });
  act(s, 'p0', { type: 'start' });
  return s;
}
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      matchId: 'miller',
      phaseRevision: s.exportState().phaseRevision,
      commandId: crypto.randomUUID(),
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
it('deceives only Seer, keeps village privacy, and rejects altered restored findings', () => {
  let s = fixture();
  const seer = requireValue(s.exportState().game.players.find((p) => p.role === Role.SEER)).id,
    miller = requireValue(s.exportState().game.players.find((p) => p.role === Role.MILLER)).id;
  expect(s.snapshotFor(miller, 0).myTeam).toBe(Team.VILLAGE);
  expect(s.snapshotFor(miller, 0).werewolfPlayerIds).toEqual([]);
  expect(
    act(s, miller, {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: seer,
    }).ok,
  ).toBe(false);
  act(s, seer, {
    type: 'night-action',
    actionType: NightActionType.SEER_INVESTIGATE,
    targetId: miller,
  });
  s.tick(requireValue(s.exportState().deadlineAt));
  s.tick(requireValue(s.exportState().deadlineAt));
  expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'investigation',
    round: 1,
    targetId: miller,
    team: Team.WEREWOLF,
  });
  s = GameSession.restore(s.exportState());
  const corrupted = s.exportState();
  const result = requireValue(
    corrupted.privateResults
      .flatMap((entry) => entry.results)
      .find((result) => result.type === 'investigation'),
  );
  if (result.type === 'investigation') result.team = Team.VILLAGE;
  expect(() => GameSession.restore(corrupted)).toThrow();
});
it('removes Miller deception through suppression and keeps Defender checks generic', () => {
  const target = { id: 'miller', role: Role.MILLER, team: Team.VILLAGE };
  expect(resolveSeerFinding(target, new Set(), false)).toBe(Team.WEREWOLF);
  expect(resolveSeerFinding(target, new Set(), true)).toBe(Team.VILLAGE);
  expect(resolveSeerFinding(target, new Set(['miller']), false)).toBeNull();
});
it('uses true factions for Pairs and excludes Miller from Lookout observations', () => {
  const s = startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.MILLER, count: 1 },
    { role: Role.FORTUNE_TELLER, count: 1 },
    { role: Role.LITTLE_GIRL, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.VILLAGER, count: 2 },
  ]);
  const miller = actor(s, Role.MILLER),
    villager = actor(s, Role.VILLAGER),
    fortune = actor(s, Role.FORTUNE_TELLER),
    lookout = actor(s, Role.LITTLE_GIRL),
    wolf = actor(s, Role.WEREWOLF);
  command(s, fortune, { type: 'fortune-check', targetIds: [miller, villager] });
  command(s, lookout, { type: 'lookout-peek', peek: true });
  next(s);
  next(s);
  expect(s.snapshotFor(fortune, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'pair-investigation',
    round: 1,
    targetIds: [miller, villager],
    result: 'same',
  });
  expect(s.snapshotFor(lookout, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'peek',
    round: 1,
    playerIds: [wolf],
  });
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
it('converts Miller normally and reclassifies Pair findings at the same dawn', () => {
  let s = startCustom([
    { role: Role.ALPHA_WEREWOLF, count: 1 },
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.MILLER, count: 1 },
    { role: Role.FORTUNE_TELLER, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.VILLAGER, count: 2 },
  ]);
  const miller = actor(s, Role.MILLER),
    alpha = actor(s, Role.ALPHA_WEREWOLF),
    fortune = actor(s, Role.FORTUNE_TELLER),
    villager = actor(s, Role.VILLAGER);
  command(s, fortune, { type: 'fortune-check', targetIds: [miller, villager] });
  command(s, alpha, { type: 'alpha-convert', targetId: miller });
  next(s);
  next(s);
  expect(s.snapshotFor(fortune, s.exportState().lastNow).privateResults).toContainEqual({
    type: 'pair-investigation',
    round: 1,
    targetIds: [miller, villager],
    result: 'different',
  });
  s = GameSession.restore(s.exportState());
  expect(s.snapshotFor(miller, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
  expect(s.exportState().initialAssignments?.find((entry) => entry.playerId === miller)?.role).toBe(
    Role.MILLER,
  );
});
