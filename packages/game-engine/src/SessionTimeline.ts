import {
  GameStatus,
  MatchTimelineEntrySchema,
  TimelineDecisionSchema,
  TimelineRequestSchema,
  type MatchTimelineEntry,
  type SessionCommand,
  type TimelineCursor,
  type TimelinePage,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, entry) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry)
            .filter(([, item]) => item !== undefined)
            .sort(([left], [right]) => left.localeCompare(right)),
        )
      : entry,
  );
export function timelineDecision(command: SessionCommand) {
  const parsed = TimelineDecisionSchema.safeParse(
    Object.fromEntries(
      Object.entries(command).filter(
        ([key]) => !['commandId', 'matchId', 'phaseRevision'].includes(key),
      ),
    ),
  );
  return parsed.success ? parsed.data : null;
}
export function recordTimeline(
  saved: SessionSavedState,
  entry: {
    kind: MatchTimelineEntry['kind'];
    visibility: MatchTimelineEntry['visibility'];
    outcome: unknown;
    actorId?: string;
    targetIds?: string[];
    round?: number;
    phase?: MatchTimelineEntry['phase'];
    phaseRevision?: number;
  },
  insertionIndex?: number,
): void {
  const parsed = MatchTimelineEntrySchema.parse({
    sequence: saved.nextTimelineSequence ?? 1,
    round: saved.game.round,
    phase: saved.game.phase,
    phaseRevision: saved.phaseRevision,
    ...entry,
  });
  const entries = (saved.timeline ??= []),
    offset = insertionIndex ?? entries.length;
  entries.splice(offset, 0, parsed);
  // Only unpublished entries from this command can move; earlier sequence IDs stay immutable.
  for (let index = offset; index < entries.length; index++)
    requireValue(entries[index]).sequence = index + 1;
  saved.nextTimelineSequence = entries.length + 1;
}
export function timelinePage(
  saved: SessionSavedState,
  playerId: string,
  cursor: TimelineCursor | null,
  limit: number,
): TimelinePage {
  if (!saved.game.players.some((p) => p.id === playerId))
    throw new Error('History requires an admitted participant');
  const request = TimelineRequestSchema.parse({ cursor, limit });
  const entries = (saved.timeline ?? []).filter(
    (entry) => saved.game.status === GameStatus.COMPLETED || entry.visibility === 'public',
  );
  if (
    request.cursor &&
    (request.cursor.matchId !== saved.game.id ||
      request.cursor.after === 0 ||
      !entries.some((entry) => entry.sequence === requireValue(request.cursor).after))
  )
    throw new Error('Invalid or out-of-order history cursor');
  const remaining = entries.filter((entry) => entry.sequence > (request.cursor?.after ?? 0));
  const page: TimelinePage = {
    matchId: saved.game.id,
    partial: saved.timelinePartial === true,
    entries: [],
    nextCursor: null,
  };
  for (const entry of remaining.slice(0, request.limit)) {
    page.entries.push(entry);
    page.nextCursor =
      remaining.length > page.entries.length
        ? { matchId: saved.game.id, after: entry.sequence }
        : null;
    if (JSON.stringify(page).length >= 17500) {
      page.entries.pop();
      if (!page.entries.length) throw new Error('History event exceeds the transport limit');
      page.nextCursor = {
        matchId: saved.game.id,
        after: requireValue(page.entries.at(-1)).sequence,
      };
      break;
    }
  }
  return JSON.parse(JSON.stringify(page));
}
export function recentPublicTimeline(saved: SessionSavedState): MatchTimelineEntry[] {
  const entries: MatchTimelineEntry[] = [];
  for (const entry of (saved.timeline ?? [])
    .filter((entry) => entry.visibility === 'public')
    .slice(-20)
    .reverse()) {
    if (JSON.stringify([entry, ...entries]).length > 6000) break;
    entries.unshift(entry);
  }
  return entries;
}
export function validateTimeline(saved: SessionSavedState): void {
  const invalid = (): never => {
    throw new Error('Invalid saved match timeline');
  };
  const entries = saved.timeline;
  if (!Array.isArray(entries) || saved.nextTimelineSequence !== entries.length + 1) invalid();
  const ids = new Set(saved.game.players.map((p) => p.id));
  const findings = new Set(
    saved.privateResults.flatMap((entry) =>
      entry.results.map((result) => `${entry.playerId}:${canonical(result)}`),
    ),
  );
  const decisions = new Set(
    requireValue(entries)
      .filter((entry) => entry.kind === 'decision')
      .map((entry) => `${entry.actorId}:${entry.phaseRevision}:${canonical(entry.outcome)}`),
  );
  for (const [index, entry] of requireValue(entries).entries()) {
    if (
      !MatchTimelineEntrySchema.safeParse(entry).success ||
      entry.sequence !== index + 1 ||
      entry.round > saved.game.round ||
      entry.phaseRevision > saved.phaseRevision ||
      (entry.actorId && !ids.has(entry.actorId)) ||
      entry.targetIds?.some((id) => !ids.has(id))
    )
      invalid();
    if (
      entry.kind === 'finding' &&
      (!entry.actorId ||
        entry.visibility !== 'after-completion' ||
        !findings.has(`${entry.actorId}:${canonical(entry.outcome)}`))
    )
      invalid();
    if (entry.kind === 'decision' && (!entry.actorId || entry.visibility !== 'after-completion'))
      invalid();
    if (
      entry.kind === 'assignments' &&
      (entry.visibility !== 'after-completion' ||
        canonical(entry.outcome.assignments) !== canonical(saved.initialAssignments))
    )
      invalid();
    if (entry.kind === 'victory' && canonical(entry.outcome) !== canonical(saved.winResult))
      invalid();
    if (
      entry.kind === 'death' &&
      (entry.visibility !== 'after-completion' ||
        entry.targetIds?.length !== 1 ||
        saved.game.players.find((p) => p.id === requireValue(entry.targetIds)[0])?.isAlive ||
        entry.outcome.causes.some(
          (cause) =>
            (cause.actorId && !ids.has(cause.actorId)) ||
            (cause.sourceId && !ids.has(cause.sourceId)),
        ))
    )
      invalid();
  }
  if (!saved.timelinePartial) {
    if (
      saved.game.round > 0 &&
      requireValue(entries).filter((e) => e.kind === 'assignments').length !== 1
    )
      invalid();
    if (
      (saved.game.status === GameStatus.COMPLETED ? 1 : 0) !==
      requireValue(entries).filter((e) => e.kind === 'victory').length
    )
      invalid();
    for (const receipt of saved.receipts) {
      const decision = timelineDecision(receipt.command);
      if (!decision) continue;
      if (
        !decisions.has(
          `${receipt.playerId}:${receipt.command.phaseRevision}:${canonical(decision)}`,
        )
      )
        invalid();
    }
  }
}
