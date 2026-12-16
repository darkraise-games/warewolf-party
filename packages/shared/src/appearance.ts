import { z } from 'zod';

import { requireValue } from './required';

export const GenderPreferenceSchema = z.enum(['male', 'female', 'not-sure', 'prefer-not-to-say']);
export const CharacterVariantSchema = z.enum(['male', 'female']);
export type GenderPreference = z.infer<typeof GenderPreferenceSchema>;
export type CharacterVariant = z.infer<typeof CharacterVariantSchema>;
export const CharacterGazeSchema = z.enum(['forward', 'left', 'right']);
export type CharacterGaze = z.infer<typeof CharacterGazeSchema>;
export const CharacterPoseSchema = z.enum(['original', 'front']);
export type CharacterPose = z.infer<typeof CharacterPoseSchema>;
export const CharacterAppearanceSchema = z
  .object({
    characterGaze: CharacterGazeSchema.optional(),
    characterPose: CharacterPoseSchema.optional(),
  })
  .refine((value) => value.characterPose !== 'front' || value.characterGaze !== undefined, {
    message: 'Front body pose requires a gaze',
    path: ['characterGaze'],
  });
export function resolveCharacterPose(random: () => number): CharacterPose {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1)
    throw new Error('Cosmetic random input must be in [0, 1)');
  return requireValue(CharacterPoseSchema.options[Math.floor(value * 2)]);
}
export function resolveCharacterGaze(random: () => number): CharacterGaze {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1)
    throw new Error('Cosmetic random input must be in [0, 1)');
  return requireValue(CharacterGazeSchema.options[Math.floor(value * 3)]);
}
export const GENDER_CHOICES: ReadonlyArray<{ value: GenderPreference; label: string }> = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'not-sure', label: 'Not sure' },
  { value: 'prefer-not-to-say', label: "I don't want to tell" },
];

export function resolveCharacterVariant(
  preference: GenderPreference | undefined,
  random: () => number,
): CharacterVariant {
  if (preference === 'male' || preference === 'female') return preference;
  return random() < 0.5 ? 'male' : 'female';
}

export function readGenderPreference(settings: unknown): GenderPreference | undefined {
  if (!settings || typeof settings !== 'object' || !('gender' in settings)) return undefined;
  const parsed = GenderPreferenceSchema.safeParse(settings.gender);
  return parsed.success ? parsed.data : undefined;
}

export function legacyCharacterVariant(playerId: string): CharacterVariant {
  let hash = 2166136261;
  for (const char of playerId) hash = Math.imul(hash ^ requireValue(char.codePointAt(0)), 16777619);
  return (hash >>> 0) % 2 === 0 ? 'male' : 'female';
}
