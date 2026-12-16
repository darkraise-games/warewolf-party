import { expect, it } from 'vitest';

import { presetDefinition } from './deckDefinition';
import { Team, TieBreakRule } from './enums';
import { PartyNightSchema, NightRecipeSchema, createPartyNight, applyNightRequest, appendNightResult } from './partyNight';
import { requireValue } from './required';

const recipe = () => NightRecipeSchema.parse({ id: 'recipe', mode: 'classic', deck: presetDefinition('classic', 6), settings: { nightDuration: 90, dayDiscussionDuration: 300, dayVotingDuration: 90, tieBreakRule: TieBreakRule.REVOTE, revealRoleOnDeath: true } });
it('copies immutable recipes and bounds queues/results without invented scores', () => {
  const source = recipe(), night = createPartyNight({ id: 'night', facilitatorId: 'host', transport: 'nearby', currentMatchId: 'match', queue: [source] });
  const copied = requireValue(night.queue[0]);
  if (source.mode !== 'classic' || copied.mode !== 'classic') throw new Error('Expected Classic recipe');
  requireValue(source.deck.roles[0]).count = 12; expect(copied.deck.roles[0]?.count).not.toBe(12);
  expect(PartyNightSchema.safeParse({ ...night, queue: Array.from({ length: 11 }, (_, index) => ({ ...recipe(), id: `recipe-${index}` })) }).success).toBe(false);
  const summary = { matchId: 'match', mode: 'classic' as const, finishedAt: 1, rounds: 2, winningTeam: Team.VILLAGE, reason: 'Recorded outcome', players: [{ id: 'host', name: 'Host', isBot: false }] };
  const first = appendNightResult(night, summary); expect(appendNightResult(first, summary)).toEqual(first);
  expect(first.results).toHaveLength(1); expect(first.results[0]).not.toHaveProperty('score');
});
it('requires exact revisions, actor-scoped payload receipts and persists progression once', () => {
  const night = appendNightResult(createPartyNight({ id: 'night', facilitatorId: 'host', transport: 'online', currentMatchId: 'match', queue: [recipe()] }), { matchId: 'match', mode: 'classic', finishedAt: 1, rounds: 1, winningTeam: Team.VILLAGE, reason: 'Recorded outcome', players: [{ id: 'host', name: 'Host', isBot: false }] });
  const record = { version: 1 as const, night, receipts: [] };
  const request = { version: 1 as const, type: 'advance' as const, requestId: 'next', nightId: 'night', expectedRevision: night.revision };
  const first = applyNightRequest(record, request, 'host', 'a'.repeat(64), { betweenMatches: true, nextMatchId: 'new' });
  expect(first.record.night.queue).toHaveLength(0); expect(first.record.night.currentMatchId).toBe('new');
  const duplicate = applyNightRequest(first.record, request, 'host', 'a'.repeat(64), { betweenMatches: true, nextMatchId: 'ignored' });
  expect(duplicate.duplicate).toBe(true); expect(duplicate.record).toEqual(first.record);
  expect(() => applyNightRequest(first.record, request, 'host', 'b'.repeat(64), { betweenMatches: true })).toThrow(/payload/i);
  expect(() => applyNightRequest(record, request, 'peer', 'a'.repeat(64), { betweenMatches: true, nextMatchId: 'new' })).toThrow(/facilitator/i);
  expect(() => applyNightRequest(record, request, 'host', 'a'.repeat(64), { betweenMatches: false, nextMatchId: 'new' })).toThrow(/between/i);
});

it('rejects an unfinished advance, duplicate identities, unknown versions and result overflow', () => {
  const night = createPartyNight({ id: 'night', facilitatorId: 'host', transport: 'nearby', currentMatchId: 'match', queue: [recipe()] });
  expect(() => applyNightRequest({ version: 1, night, receipts: [] }, { version: 1, type: 'advance', requestId: 'next', nightId: 'night', expectedRevision: 1 }, 'host', 'a'.repeat(64), { betweenMatches: true, nextMatchId: 'new' })).toThrow(/Finish/);
  expect(PartyNightSchema.safeParse({ ...night, version: 2 }).success).toBe(false);
  expect(PartyNightSchema.safeParse({ ...night, queue: [recipe(), recipe()] }).success).toBe(false);
  const summary = { matchId: 'match', mode: 'classic' as const, finishedAt: 1, rounds: 1, winningTeam: Team.VILLAGE, reason: 'Recorded', players: [] };
  expect(PartyNightSchema.safeParse({ ...night, results: Array.from({ length: 21 }, (_, index) => ({ ...summary, matchId: `match-${index}` })) }).success).toBe(false);
});
