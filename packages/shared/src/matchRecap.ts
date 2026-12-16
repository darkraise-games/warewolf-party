import { z } from 'zod';

import { MatchTimelineEntrySchema, type MatchTimelineEntry } from './timeline';
import { describeTimelineEntry } from './timelinePresentation';

const id = z.string().min(1).max(128);
const optionsSchema = z.object({ matchId: id, complete: z.boolean(), partial: z.boolean() }).strict();
const inputSchema = z.object({ matchId: id, entry: MatchTimelineEntrySchema }).strict();
export interface RecapInput { matchId: string; entry: MatchTimelineEntry; }
export interface RecapFact {
  kind: MatchTimelineEntry['kind']; label: string; sourceSequences: number[]; causalSources: number[];
}
export interface MatchRecap {
  matchId: string; complete: boolean; partial: boolean;
  rounds: Array<{ round: number; facts: RecapFact[] }>;
  victory: Extract<MatchTimelineEntry, { kind: 'victory' }>['outcome'] | null;
}

export function buildMatchRecap(inputs: readonly RecapInput[], options: { matchId: string; complete: boolean; partial: boolean }, name: (id: string) => string = id => id): MatchRecap {
  optionsSchema.parse(options);
  const unique = new Map<number, MatchTimelineEntry>();
  for (const input of inputs) {
    const { matchId, entry } = inputSchema.parse(input);
    if (matchId !== options.matchId) throw new Error('Recap input belongs to a different match');
    const prior = unique.get(entry.sequence);
    if (prior && JSON.stringify(prior) !== JSON.stringify(entry)) throw new Error('Conflicting recorded facts for the same sequence');
    if (entry.kind === 'death' && !entry.targetIds?.length) throw new Error('Recorded death is missing its target');
    unique.set(entry.sequence, entry);
  }
  const entries = [...unique.values()].sort((a, b) => a.sequence - b.sequence);
  const rounds = new Map<number, RecapFact[]>();
  let victory: MatchRecap['victory'] = null;
  for (const entry of entries) {
    const facts = rounds.get(entry.round) ?? [];
    const causalSources = entry.kind === 'death' ? entry.outcome.causes.flatMap(cause => {
      if (!cause.sourceId || !['heartbreak', 'charm'].includes(cause.type)) return [];
      const source = entries.filter(candidate => candidate.kind === 'death' && candidate.round === entry.round && candidate.sequence !== entry.sequence && candidate.targetIds?.includes(cause.sourceId as string));
      return source.length === 1 ? [source[0]?.sequence as number] : [];
    }) : [];
    facts.push({ kind: entry.kind, label: (entry.kind === 'assignments' ? 'Initial roles: ' : '') + describeTimelineEntry(entry, name), sourceSequences: [entry.sequence], causalSources: [...new Set(causalSources)] });
    rounds.set(entry.round, facts);
    if (entry.kind === 'victory') victory = { ...entry.outcome, winnerIds: [...entry.outcome.winnerIds] };
  }
  const gaps = entries.some((entry, index) => entry.sequence !== index + 1);
  return { ...options, partial: options.partial || !options.complete || !entries.length || gaps || !victory,
    rounds: [...rounds].sort(([a], [b]) => a - b).map(([round, facts]) => ({ round, facts })), victory };
}
