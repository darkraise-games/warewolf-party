import { expect, it } from 'vitest';

import { GamePhase, Role, Team, WinCondition } from './enums';
import { buildMatchRecap } from './matchRecap';
import type { MatchTimelineEntry } from './timeline';

const base = { round: 1, phase: GamePhase.NIGHT, phaseRevision: 2, visibility: 'after-completion' as const };
const wrap = <T extends MatchTimelineEntry>(entry: T) => ({ matchId: 'match', entry });
it('orders paginated facts, deduplicates exact copies and links recorded chained deaths', () => {
  const assignments = wrap({ ...base, sequence: 1, kind: 'assignments', outcome: { assignments: [{ playerId: 'a', role: Role.VILLAGER }] } });
  const conversion = wrap({ ...base, sequence: 2, kind: 'finding', actorId: 'a', outcome: { type: 'converted', round: 1, source: 'cursed' } });
  const source = wrap({ ...base, sequence: 3, kind: 'death', targetIds: ['a'], outcome: { causes: [{ type: 'pack' }] } });
  const linked = wrap({ ...base, sequence: 4, kind: 'death', targetIds: ['b'], outcome: { causes: [{ type: 'heartbreak', sourceId: 'a' }] } });
  const victory = wrap({ ...base, sequence: 5, kind: 'victory', outcome: { condition: WinCondition.WEREWOLF_WIN, winningTeam: Team.WEREWOLF, winnerIds: ['a'], reason: 'The recorded victory reason' } });
  const result = buildMatchRecap([linked, source, assignments, conversion, assignments, victory], { matchId: 'match', complete: true, partial: false });
  expect(result.partial).toBe(false); expect(result.rounds[0]?.facts.map(fact => fact.sourceSequences[0])).toEqual([1, 2, 3, 4, 5]);
  expect(result.rounds[0]?.facts[0]?.label).toContain('Initial roles');
  expect(result.rounds[0]?.facts[1]?.label).toContain('became Werewolf');
  expect(result.rounds[0]?.facts[3]?.causalSources).toEqual([3]);
  expect(result.victory?.reason).toBe('The recorded victory reason');
});
it('never infers protection or a cause from the absence of a death', () => {
  const phase = wrap({ ...base, sequence: 1, kind: 'phase', outcome: { phase: GamePhase.DAY_DISCUSSION } });
  const result = buildMatchRecap([phase], { matchId: 'match', complete: true, partial: false });
  expect(result.rounds.flatMap(round => round.facts).map(fact => fact.label).join(' ')).not.toMatch(/protected|saved|blocked/);
});
it('labels gaps, recent-only/legacy subsets and incomplete matches as partial', () => {
  const entry = wrap({ ...base, sequence: 12, kind: 'announcement', outcome: { message: 'Recorded public message' } });
  expect(buildMatchRecap([entry], { matchId: 'match', complete: true, partial: false }).partial).toBe(true);
  expect(buildMatchRecap([], { matchId: 'match', complete: false, partial: false }).partial).toBe(true);
});
it('rejects mixed matches, conflicting duplicates and invalid recorded facts', () => {
  const entry = wrap({ ...base, sequence: 1, kind: 'announcement', outcome: { message: 'One' } });
  expect(() => buildMatchRecap([{ ...entry, matchId: 'other' }], { matchId: 'match', complete: true, partial: false })).toThrow(/match/i);
  expect(() => buildMatchRecap([entry, wrap({ ...entry.entry, outcome: { message: 'Different' } })], { matchId: 'match', complete: true, partial: false })).toThrow(/conflict/i);
});
