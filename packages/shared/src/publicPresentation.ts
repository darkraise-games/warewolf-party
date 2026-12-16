import { z } from 'zod';


import { CharacterVariantSchema } from './appearance';
import { CharacterLookSchema } from './characterLook';
import { CharacterPresetSelectionSchema } from './characterPresets';
import { MAX_DECK_SEATS } from './deckDefinition';
import { GamePhase, GameStatus, Role, Team } from './enums';

const id = z.string().min(1).max(128);
export const PUBLIC_AUDIO_CLIPS = ['opening', 'night', 'discussion', 'voting', 'decision', 'results', 'closed'] as const;
export const PublicCueSchema = z.object({ id: z.string().min(1).max(160), clip: z.enum(PUBLIC_AUDIO_CLIPS), caption: z.string().min(1).max(300) }).strict();
export type PublicCue = z.infer<typeof PublicCueSchema>;

export const PublicMatchPresentationSchema = z.object({
  version: z.literal(1),
  matchId: id,
  mode: z.enum(['classic', 'quick-hunt']),
  publicRevision: z.number().int().positive().safe(),
  phaseRevision: z.number().int().nonnegative().safe(),
  phase: z.nativeEnum(GamePhase),
  status: z.nativeEnum(GameStatus),
  round: z.number().int().nonnegative(),
  deadlineAt: z.number().nonnegative().safe().nullable(),
  paused: z.boolean(),
  speaker: z.enum(['host', 'display', 'none']),
  players: z.array(z.object({
    id, name: z.string().max(128), seat: z.number().int().min(0).max(MAX_DECK_SEATS - 1),
    isAlive: z.boolean(), isConnected: z.boolean(), isReady: z.boolean(), isBot: z.boolean(),
    avatarIndex: z.number().int().min(0).max(11), characterVariant: CharacterVariantSchema,
    characterPreset: CharacterPresetSelectionSchema.optional(), characterLook: CharacterLookSchema.optional(),
    publicRole: z.nativeEnum(Role).nullable(),
  }).strict()).max(MAX_DECK_SEATS),
  publishedTally: z.array(z.object({ playerId: id, voteCount: z.number().int().min(0).max(MAX_DECK_SEATS) }).strict()).max(MAX_DECK_SEATS).nullable(),
  announcements: z.array(z.object({ type: z.string().max(128), message: z.string().max(500) }).strict()).max(10),
  cue: PublicCueSchema.nullable(),
  winningTeam: z.nativeEnum(Team).nullable(),
}).strict();
export type PublicMatchPresentation = z.infer<typeof PublicMatchPresentationSchema>;

export const PublicPresentationStateSchema = z.object({
  version: z.literal(1), matchId: id, revision: z.number().int().positive().safe(), fingerprint: z.string().max(48000),
}).strict();
export type PublicPresentationState = z.infer<typeof PublicPresentationStateSchema>;
