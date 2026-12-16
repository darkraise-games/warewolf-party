import { z } from 'zod';

import { MAX_DECK_SEATS } from './deckDefinition';
import { Team } from './enums';
const id = z.string().min(1).max(128);
const FortuneTargetsSchema = z
  .tuple([id, id])
  .refine((ids) => ids[0] !== ids[1])
  .nullable();
export const PrivateResultSchema = z.union([
  z
    .object({
      type: z.literal('disease-triggered'),
      round: z.number().int().positive(),
      phaseRevision: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      type: z.literal('peek'),
      round: z.number().int().positive(),
      playerIds: z.array(id).max(MAX_DECK_SEATS),
    })
    .strict(),
  z
    .object({
      type: z.literal('lookout-exposure'),
      round: z.number().int().positive(),
      playerId: id,
    })
    .strict(),
  z
    .object({
      type: z.literal('vigilante-shot'),
      round: z.number().int().positive(),
      targetId: id.nullable(),
      outcome: z.enum(['killed', 'blocked', 'skipped']),
      recoil: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal('converted'),
      round: z.number().int().positive(),
      source: z.enum(['alpha', 'cursed']).optional(),
    })
    .strict(),
  z
    .object({
      round: z.number().int().positive(),
      type: z.literal('betrayal'),
      targetId: id.nullable(),
      outcome: z.enum(['killed', 'blocked', 'skipped']),
    })
    .strict(),
  z
    .object({
      type: z.literal('conversion'),
      round: z.number().int().positive(),
      targetId: id.nullable(),
      outcome: z.enum(['converted', 'blocked', 'skipped']),
    })
    .strict(),
  z
    .object({
      type: z.literal('charm'),
      round: z.number().int().positive(),
      targetId: id.nullable(),
      outcome: z.enum(['linked', 'blocked', 'skipped']),
    })
    .strict(),
  z
    .object({
      type: z.literal('wolf-cub-death'),
      round: z.number().int().positive(),
      phaseRevision: z.number().int().positive(),
    })
    .strict(),
  z.object({ type: z.literal('elder-survival'), round: z.number().int().positive() }).strict(),
  z
    .object({
      type: z.literal('elder-execution'),
      round: z.number().int().positive(),
      voteRound: z.number().int().min(1).max(2),
    })
    .strict(),
  z
    .object({
      type: z.literal('pair-investigation'),
      round: z.number().int().positive(),
      targetIds: FortuneTargetsSchema,
      result: z.enum(['same', 'different', 'unavailable']),
    })
    .strict()
    .refine((value) => value.targetIds !== null || value.result === 'unavailable'),
  z
    .object({
      type: z.literal('idiot-reveal'),
      round: z.number().int().positive(),
      voteRound: z.number().int().min(1).max(2),
    })
    .strict(),
  z
    .object({
      round: z.number().int().positive(),
      type: z.literal('challenge'),
      targetId: id,
      deadPlayerIds: z.array(id).max(MAX_DECK_SEATS),
    })
    .strict(),
  z
    .object({
      type: z.literal('investigation'),
      round: z.number().int().positive(),
      targetId: id,
      team: z.enum([Team.VILLAGE, Team.WEREWOLF]).nullable(),
    })
    .strict(),
  z
    .object({
      round: z.number().int().positive(),
      type: z.literal('protection'),
      targetId: id.nullable(),
      saved: z.boolean(),
    })
    .strict(),
  z
    .object({
      round: z.number().int().positive(),
      type: z.literal('attack'),
      targetId: id.nullable(),
      killed: z.boolean(),
      targetIds: z.array(id).max(2).optional(),
      killedPlayerIds: z.array(id).max(2).optional(),
    })
    .strict(),
  z
    .object({
      round: z.number(),
      type: z.literal('potion'),
      potion: z.enum(['heal', 'poison', 'skip']),
      targetId: id.nullable(),
      saved: z.boolean(),
    })
    .strict(),
]);
