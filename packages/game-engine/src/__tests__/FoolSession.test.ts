import { DeathCause, Role, Team, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';
import { WinConditionChecker } from '../WinConditionChecker';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
const fixture = () =>
  startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.FOOL, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.WITCH, count: 1 },
    { role: Role.VILLAGER, count: 4 },
  ]);
it.each([1, 2, 3])('only grants direct execution victory from round two: %s', (round) => {
  const s = fixture(),
    fool = actor(s, Role.FOOL);
  while (s.exportState().game.round < round) {
    next(s);
    next(s);
    next(s);
    next(s);
  }
  next(s);
  next(s);
  next(s);
  for (const p of s.exportState().game.players) command(s, p.id, { type: 'vote', targetId: fool });
  next(s);
  expect(s.exportState().game.players.find((p) => p.id === fool)?.isAlive).toBe(false);
  expect(s.exportState().winResult?.winningTeam === Team.FOOL).toBe(round >= 2);
  expect(() => GameSession.restore(s.exportState())).not.toThrow();
});
it('legacy helper requires explicit round and never grants a non-vote Fool victory', () => {
  const s = fixture(),
    players = s
      .exportState()
      .game.players.map((p) => ({ ...p, role: requireValue(p.role), team: requireValue(p.team) })),
    id = actor(s, Role.FOOL),
    checker = new WinConditionChecker();
  requireValue(players.find((p) => p.id === id)).isAlive = false;
  expect(
    checker.check({
      players,
      lastDeathCause: DeathCause.VOTE_ELIMINATION,
      lastEliminatedId: id,
      round: 2,
    })?.winningTeam,
  ).toBe(Team.FOOL);
  expect(
    checker.check({ players, lastDeathCause: DeathCause.VOTE_ELIMINATION, lastEliminatedId: id })
      ?.winningTeam,
  ).not.toBe(Team.FOOL);
  expect(
    checker.check({
      players,
      lastDeathCause: DeathCause.WITCH_POISON,
      lastEliminatedId: id,
      round: 2,
    })?.winningTeam,
  ).not.toBe(Team.FOOL);
});
