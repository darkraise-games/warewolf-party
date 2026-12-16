import { DeathCause, Role, Team, WinCondition } from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { WinConditionChecker } from '../WinConditionChecker';

const seat = (id: string, role: Role, team: Team, isAlive = true) => ({ id, role, team, isAlive, statusEffects: [] });
describe('legacy victory authority parity', () => {
  const checker = new WinConditionChecker();
  it('never grants the Idiot a Fool execution win', () => {
    expect(checker.check({ players: [seat('idiot', Role.IDIOT, Team.VILLAGE, false), seat('wolf', Role.WEREWOLF, Team.WEREWOLF), seat('a', Role.VILLAGER, Team.VILLAGE), seat('b', Role.SEER, Team.VILLAGE)], lastDeathCause: DeathCause.VOTE_ELIMINATION, lastEliminatedId: 'idiot' })).toBeNull();
  });
  it('keeps pack parity open while White survives', () => {
    expect(checker.check({ players: [seat('white', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF), seat('wolf', Role.WEREWOLF, Team.WEREWOLF), seat('village', Role.VILLAGER, Team.VILLAGE)] })).toBeNull();
  });
  it('uses ordinary objectives for same-faction lovers', () => {
    expect(checker.check({ players: [seat('a', Role.VILLAGER, Team.VILLAGE), seat('b', Role.SEER, Team.VILLAGE)], loversIds: ['a', 'b'] })?.condition).toBe(WinCondition.VILLAGE_WIN);
  });
  it('includes dead faction members in ordinary winners', () => {
    expect(checker.check({ players: [seat('a', Role.VILLAGER, Team.VILLAGE), seat('b', Role.SEER, Team.VILLAGE, false)] })?.winnerIds).toEqual(['a', 'b']);
  });
});
