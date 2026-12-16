import { describe, expect, it, vi } from 'vitest';

import { CharacterVariantSchema, GenderPreferenceSchema, resolveCharacterVariant, readGenderPreference, legacyCharacterVariant } from './appearance';
import { CreateGameSchema, JoinGameSchema, UpdateProfileSchema } from './schemas';

describe('gender preference and character variant', () => {
  it.each(['male', 'female', 'not-sure', 'prefer-not-to-say'])('accepts %s in profile and room admission', gender => {
    expect(GenderPreferenceSchema.parse(gender)).toBe(gender);
    expect(CreateGameSchema.parse({ gender }).gender).toBe(gender);
    expect(JoinGameSchema.parse({ code: 'ABC123', gender }).gender).toBe(gender);
    expect(UpdateProfileSchema.parse({ settings: { gender } }).settings?.gender).toBe(gender);
  });
  it('rejects unsupported choices at every boundary', () => {
    expect(GenderPreferenceSchema.safeParse('other').success).toBe(false);
    expect(CharacterVariantSchema.safeParse('not-sure').success).toBe(false);
    expect(CreateGameSchema.safeParse({ gender: 'unknown' }).success).toBe(false);
    expect(JoinGameSchema.safeParse({ code: 'ABC123', gender: 'unknown' }).success).toBe(false);
  });
  it.each(['male', 'female'] as const)('does not randomize an explicit %s preference', gender => {
    const random = vi.fn(() => 0.1);
    expect(resolveCharacterVariant(gender, random)).toBe(gender);
    expect(random).not.toHaveBeenCalled();
  });
  it.each(['not-sure', 'prefer-not-to-say', undefined] as const)('allows both variants for undisclosed preference %s', gender => {
    expect(resolveCharacterVariant(gender, () => 0)).toBe('male');
    expect(resolveCharacterVariant(gender, () => 0.999)).toBe('female');
  });
  it('reads only a validated preference from legacy settings', () => {
    expect(readGenderPreference({ gender: 'female', volume: 40 })).toBe('female');
    for (const value of [null, {}, { gender: 'invalid' }, [], 'male']) expect(readGenderPreference(value)).toBeUndefined();
    expect(legacyCharacterVariant('persistent-player')).toBe(legacyCharacterVariant('persistent-player'));
    expect(new Set(Array.from({ length: 12 }, (_, i) => legacyCharacterVariant(`player-${i}`))).size).toBe(2);
  });
});
