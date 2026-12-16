import { expect, it } from 'vitest';

import { GamePhase, VoteResult } from './enums';
import type { MatchTimelineEntry } from './timeline';
import { describeTimelineEntry } from './timelinePresentation';

const vote = (outcome: Extract<MatchTimelineEntry, { kind: 'vote' }>['outcome']): MatchTimelineEntry => ({
  kind: 'vote', sequence: 1, round: 1, phase: GamePhase.DAY_VOTING,
  phaseRevision: 3, visibility: 'public', outcome,
});
const name = (id: string) => id === 'a' ? 'Alex' : 'Riley';

it('names the recorded eliminated player in a vote summary', () => {
  const entry = vote({ result: VoteResult.ELIMINATED, eliminatedId: 'b',
    tally: [{ playerId: 'b', voteCount: 2, voters: ['a', 'b'] }] });
  expect(describeTimelineEntry(entry, name)).toBe('Riley was eliminated. Riley: 2 votes');
});

it('names a revealed Idiot without describing an elimination', () => {
  const entry = vote({ result: VoteResult.IDIOT_REVEALED, eliminatedId: null,
    revealedPlayerId: 'a', tally: [] });
  expect(describeTimelineEntry(entry, name)).toBe('Alex was revealed as Idiot and survived.');
});

it('does not infer an eliminated player from a tied tally', () => {
  const entry = vote({ result: VoteResult.NO_ELIMINATION, eliminatedId: null,
    tally: [{ playerId: 'b', voteCount: 1, voters: ['a'] }] });
  expect(describeTimelineEntry(entry, name)).toBe('No elimination. Riley: 1 vote');
});
