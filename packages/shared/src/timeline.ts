import { z } from 'zod';

import { MAX_DECK_SEATS } from './deckDefinition';
import { GamePhase, NightActionType, Role, Team, VoteResult, WinCondition } from './enums';
import { PrivateResultSchema } from './privateResults';
const id = z.string().min(1).max(128);
export const TimelineCursorSchema = z
  .object({ matchId: id, after: z.number().int().nonnegative() })
  .strict();
export type TimelineCursor = z.infer<typeof TimelineCursorSchema>;
export const TimelineRequestSchema = z
  .object({
    cursor: TimelineCursorSchema.nullable().default(null),
    limit: z.number().int().min(1).max(10).default(10),
  })
  .strict();
export const EffectiveCauseSchema = z
  .object({
    type: z.enum([
      'pack',
      'poison',
      'white',
      'vigilante',
      'recoil',
      'exposure',
      'execution',
      'hunter',
      'knight',
      'heartbreak',
      'charm',
    ]),
    actorId: id.optional(),
    sourceId: id.optional(),
  })
  .strict();
export type EffectiveCause = z.infer<typeof EffectiveCauseSchema>;
export const TimelineDecisionSchema = z
  .object({
    type: z.enum([
      'night-action',
      'pack-attack',
      'vigilante-shot',
      'lookout-peek',
      'fortune-check',
      'white-kill',
      'alpha-convert',
      'beauty-charm',
      'cupid-link',
      'witch-action',
      'vote',
      'knight-challenge',
      'hunter-shot',
    ]),
    targetId: id.nullable().optional(),
    targetIds: z.array(id.nullable()).max(2).nullable().optional(),
    actionType: z.nativeEnum(NightActionType).optional(),
    potion: z.enum(['heal', 'poison', 'skip']).optional(),
    peek: z.boolean().optional(),
  })
  .strict();
const base = {
  sequence: z.number().int().positive(),
  round: z.number().int().nonnegative(),
  phase: z.nativeEnum(GamePhase),
  phaseRevision: z.number().int().nonnegative(),
  visibility: z.enum(['public', 'after-completion']),
  actorId: id.optional(),
  targetIds: z.array(id).max(MAX_DECK_SEATS).optional(),
};
export const MatchTimelineEntrySchema = z.discriminatedUnion('kind', [
  z
    .object({
      ...base,
      kind: z.literal('phase'),
      outcome: z.object({ phase: z.nativeEnum(GamePhase) }).strict(),
    })
    .strict(),
  z.object({ ...base, kind: z.literal('decision'), outcome: TimelineDecisionSchema }).strict(),
  z.object({ ...base, kind: z.literal('finding'), outcome: PrivateResultSchema }).strict(),
  z
    .object({
      ...base,
      kind: z.literal('death'),
      outcome: z.object({ causes: z.array(EffectiveCauseSchema).min(1).max(MAX_DECK_SEATS) }).strict(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('announcement'),
      outcome: z.object({ message: z.string().max(2000) }).strict(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('vote'),
      outcome: z
        .object({
          result: z.nativeEnum(VoteResult),
          eliminatedId: id.nullable(),
          tally: z
            .array(
              z
                .object({
                  playerId: id,
                  voteCount: z.number().int().nonnegative().max(MAX_DECK_SEATS),
                  voters: z.array(id).max(MAX_DECK_SEATS),
                })
                .strict(),
            )
            .max(MAX_DECK_SEATS),
          tiedPlayerIds: z.array(id).max(MAX_DECK_SEATS).optional(),
          revealedPlayerId: id.optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('suppression'),
      outcome: z.object({ ability: z.enum(['village', 'pack']), active: z.boolean() }).strict(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('victory'),
      outcome: z
        .object({
          condition: z.nativeEnum(WinCondition),
          winningTeam: z.nativeEnum(Team),
          winnerIds: z.array(id).max(MAX_DECK_SEATS),
          reason: z.string().max(2000),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('assignments'),
      outcome: z
        .object({
          assignments: z
            .array(z.object({ playerId: id, role: z.nativeEnum(Role) }).strict())
            .max(MAX_DECK_SEATS),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('pacing'),
      outcome: z
        .object({
          paused: z.boolean(),
          remainingMs: z.number().nonnegative().max(3600000),
          operation: z.enum(['pause-match', 'resume-match', 'advance-discussion']).optional(),
        })
        .strict(),
    })
    .strict(),
]);
export type MatchTimelineEntry = z.infer<typeof MatchTimelineEntrySchema>;
export const TimelinePageSchema = z
  .object({
    matchId: id,
    partial: z.boolean(),
    entries: z.array(MatchTimelineEntrySchema).max(10),
    nextCursor: TimelineCursorSchema.nullable(),
  })
  .strict();
export type TimelinePage = z.infer<typeof TimelinePageSchema>;
