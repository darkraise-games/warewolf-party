import { z } from 'zod';

// Saved sessions still carry the original appearance identifiers. Godot renders
// its own travelers, so only the validated identity and body mapping are needed.
export const CHARACTER_PRESET_IDS = [
  'weaver',
  'ranger',
  'herbalist',
  'baker',
  'scholar',
  'scout',
  'bard',
  'smith',
  'tailor',
  'merchant',
  'farmer',
  'healer',
  'matriarch',
  'elder',
  'captain',
  'innkeeper',
  'traveler',
  'artisan',
] as const;
export const WARDROBE_MODEL_IDS = [
  'matriarch',
  'elder',
  'captain',
  'innkeeper',
  'traveler',
  'artisan',
] as const;
export const CharacterPresetSelectionSchema = z
  .object({
    presetId: z.enum(CHARACTER_PRESET_IDS),
    style: z.enum(['game', 'anime']),
    skin: z.enum(['everyday', 'festival']).optional(),
    personality: z
      .enum(['cheerful', 'reserved', 'mischievous', 'confident', 'gentle', 'stoic'])
      .optional(),
  })
  .strict()
  .superRefine((selection, context) => {
    if (
      selection.skin === 'festival' &&
      !WARDROBE_MODEL_IDS.some((id) => id === selection.presetId)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['skin'],
        message: 'This character does not have a festival skin.',
      });
  });
export type CharacterPresetSelection = z.infer<typeof CharacterPresetSelectionSchema>;
const presetBodies: Record<CharacterPresetSelection['presetId'], 'female' | 'male'> = {
  weaver: 'female',
  ranger: 'male',
  herbalist: 'female',
  baker: 'male',
  scholar: 'female',
  scout: 'male',
  bard: 'female',
  smith: 'male',
  tailor: 'female',
  merchant: 'male',
  farmer: 'female',
  healer: 'male',
  matriarch: 'female',
  elder: 'male',
  captain: 'female',
  innkeeper: 'male',
  traveler: 'female',
  artisan: 'male',
};
export function getCharacterPreset(selection: CharacterPresetSelection) {
  const { presetId, style } = CharacterPresetSelectionSchema.parse(selection);
  return { id: presetId, style, body: presetBodies[presetId] };
}

export function readCharacterPreset(settings: unknown): CharacterPresetSelection | undefined {
  if (!settings || typeof settings !== 'object' || !('characterPreset' in settings))
    return undefined;
  const parsed = CharacterPresetSelectionSchema.safeParse(settings.characterPreset);
  return parsed.success ? parsed.data : undefined;
}
export function resolveCharacterPreset(
  settings: unknown,
  variant: 'male' | 'female' = 'female',
): CharacterPresetSelection {
  const selected = readCharacterPreset(settings);
  if (selected) return selected;
  const legacy =
    settings && typeof settings === 'object' && 'characterLook' in settings
      ? settings.characterLook
      : undefined;
  const body =
    legacy &&
    typeof legacy === 'object' &&
    'body' in legacy &&
    (legacy.body === 'male' || legacy.body === 'female')
      ? legacy.body
      : variant;
  const style =
    legacy && typeof legacy === 'object' && 'style' in legacy && legacy.style === 'anime'
      ? 'anime'
      : 'game';
  return { presetId: body === 'male' ? 'ranger' : 'weaver', style };
}
