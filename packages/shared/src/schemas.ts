import { z } from 'zod';

import { GenderPreferenceSchema } from './appearance';
import { CharacterLookSchema } from './characterLook';
import { CharacterPresetSelectionSchema } from './characterPresets';
import { DeckSelectionSchema } from './deckDefinition';
import { DeckPresetSchema, deckMinimumSeats } from './decks';
import { ChatChannel, Role, Edition, GameMode, NightActionType, TieBreakRule } from './enums';
import { QuickHuntCreateSchema } from './quickHunt';

// Auth schemas
export const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const RegisterSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be at most 20 characters')
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      'Username can only contain letters, numbers, hyphens, and underscores',
    ),
  email: z.string().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
});

// Game schemas
export const CreateGameSchema = z.preprocess(
  (input) => {
    if (typeof input === 'object' && input !== null && 'deckSelection' in input) {
      const selection = DeckSelectionSchema.safeParse(input.deckSelection);
      if (selection.success && selection.data.kind === 'custom' && !('maxPlayers' in input))
        input = { ...input, maxPlayers: selection.data.definition.seats };
    }
    if (
      typeof input === 'object' &&
      input !== null &&
      'practice' in input &&
      input.practice === true &&
      !('maxPlayers' in input)
    ) {
      const selection =
        'deckSelection' in input ? DeckSelectionSchema.safeParse(input.deckSelection) : null;
      const preset =
        selection?.success && selection.data.kind === 'preset'
          ? { success: true as const, data: selection.data.presetId }
          : 'deckPreset' in input
            ? DeckPresetSchema.safeParse(input.deckPreset)
            : null;
      return { ...input, maxPlayers: preset?.success ? deckMinimumSeats(preset.data) : 6 };
    }
    return input;
  },
  z
    .object({
      matchMode: z.literal('classic').optional(),
      gender: GenderPreferenceSchema.optional(),
      characterLook: CharacterLookSchema.optional(),
      characterPreset: CharacterPresetSelectionSchema.optional(),
      practice: z.boolean().default(false),
      practiceRole: z.nativeEnum(Role).optional(),
      deckPreset: DeckPresetSchema.optional(),
      deckSelection: DeckSelectionSchema.optional(),
      roles: z.never().optional(),
      edition: z.literal(Edition.NORMAL).default(Edition.NORMAL),
      mode: z
        .enum([GameMode.CLASSIC, GameMode.QUICK_PLAY, GameMode.CUSTOM, GameMode.SPEED])
        .default(GameMode.CLASSIC),
      maxPlayers: z.number().int().min(6).max(12).default(12),
      tieBreakRule: z.nativeEnum(TieBreakRule).default(TieBreakRule.REVOTE),
      revealRoleOnDeath: z.boolean().default(true),
      nightDuration: z.number().int().min(30).max(300).default(90),
      dayDiscussionDuration: z.number().int().min(60).max(600).default(300),
      dayVotingDuration: z.number().int().min(30).max(300).default(90),
    })
    .superRefine((value, ctx) => {
      if (value.practiceRole && !value.practice)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Role reservation is only available in practice',
          path: ['practiceRole'],
        });
      const selection = value.deckSelection;
      const preset =
        selection?.kind === 'preset' ? selection.presetId : (value.deckPreset ?? 'classic');
      if (selection?.kind !== 'custom' && value.maxPlayers < deckMinimumSeats(preset))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Capacity is below this preset minimum',
          path: ['maxPlayers'],
        });
      if (!selection) return;
      if (
        value.deckPreset !== undefined &&
        (selection.kind === 'custom' || selection.presetId !== value.deckPreset)
      )
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Conflicting deck selections',
          path: ['deckSelection'],
        });
      if (selection.kind === 'custom' && value.maxPlayers !== selection.definition.seats)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Custom capacity must equal its fixed seat count',
          path: ['maxPlayers'],
        });
    })
    .transform((value) => ({
      ...value,
      deckPreset:
        value.deckSelection?.kind === 'custom'
          ? undefined
          : value.deckSelection?.kind === 'preset'
            ? value.deckSelection.presetId
            : (value.deckPreset ?? 'classic'),
    })),
);

export const CreateMatchSchema = z.union([QuickHuntCreateSchema, CreateGameSchema]);

export const JoinGameSchema = z.object({
  characterPreset: CharacterPresetSelectionSchema.optional(),
  characterLook: CharacterLookSchema.optional(),
  gender: GenderPreferenceSchema.optional(),
  code: z
    .string()
    .length(6, 'Game code must be 6 characters')
    .regex(/^[A-Z0-9]+$/, 'Game code must be uppercase alphanumeric'),
});

export const NightActionSchema = z.object({
  type: z.nativeEnum(NightActionType),
  targetId: z.string().uuid().nullable(),
  secondaryTargetId: z.string().uuid().nullable().optional(),
});

export const VoteSchema = z.object({
  targetId: z.string().uuid().nullable(),
});

export const ChatMessageSchema = z.object({
  content: z
    .string()
    .min(1, 'Message cannot be empty')
    .max(500, 'Message must be at most 500 characters'),
  channel: z.nativeEnum(ChatChannel).default(ChatChannel.ALL),
});

// User schemas
export const UpdateProfileSchema = z.object({
  displayName: z.string().min(1).max(30).optional(),
  avatar: z.string().url().optional(),
  settings: z
    .object({
      gender: GenderPreferenceSchema.optional(),
      characterLook: CharacterLookSchema.optional(),
      characterPreset: CharacterPresetSelectionSchema.optional(),
      language: z.string().optional(),
      volume: z.number().min(0).max(100).optional(),
      textSize: z.enum(['small', 'medium', 'large']).optional(),
      colorblindMode: z.boolean().optional(),
      notifications: z.boolean().optional(),
      soundEnabled: z.boolean().optional(),
    })
    .optional(),
});

// Infer types from schemas
export type LoginInput = z.infer<typeof LoginSchema>;
export type RegisterInput = z.infer<typeof RegisterSchema>;
export type CreateGameInput = z.infer<typeof CreateGameSchema>;
export type JoinGameInput = z.infer<typeof JoinGameSchema>;
export type NightActionInput = z.infer<typeof NightActionSchema>;
export type VoteInput = z.infer<typeof VoteSchema>;
export type ChatMessageInput = z.infer<typeof ChatMessageSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
