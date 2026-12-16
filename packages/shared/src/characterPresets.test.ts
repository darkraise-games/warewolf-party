import { describe, expect, it } from 'vitest';

import {
  CharacterPresetSelectionSchema,
  getCharacterPreset,
  readCharacterPreset,
  resolveCharacterPreset,
  CHARACTER_PRESET_IDS,
} from './characterPresets';

describe('saved character identities', () => {
  it('maps every saved preset to a stable body in both styles', () => {
    for (const presetId of CHARACTER_PRESET_IDS) {
      const original = getCharacterPreset({ presetId, style: 'game' });
      expect(original.id).toBe(presetId);
      expect(['male', 'female']).toContain(original.body);
      expect(getCharacterPreset({ presetId, style: 'anime' }).body).toBe(original.body);
    }
  });
  it('preserves legacy settings and chooses a deterministic fallback', () => {
    const settings = {
      language: 'en',
      characterLook: { body: 'male', style: 'anime', hair: 'crop' },
    };
    expect(readCharacterPreset(settings)).toBeUndefined();
    expect(resolveCharacterPreset(settings)).toEqual({ presetId: 'ranger', style: 'anime' });
    expect(settings.characterLook.hair).toBe('crop');
    expect(
      resolveCharacterPreset({
        characterPreset: { presetId: 'tailor', style: 'game' },
        ...settings,
      }),
    ).toEqual({ presetId: 'tailor', style: 'game' });
    expect(resolveCharacterPreset({}, 'male')).toEqual({ presetId: 'ranger', style: 'game' });
    expect(
      readCharacterPreset({ characterPreset: { presetId: 'unknown', style: 'game' } }),
    ).toBeUndefined();
  });
  it('rejects unsupported selections and unknown fields', () => {
    expect(
      CharacterPresetSelectionSchema.safeParse({ presetId: 'missing', style: 'game' }).success,
    ).toBe(false);
    expect(
      CharacterPresetSelectionSchema.safeParse({ presetId: 'weaver', style: 'game', hair: 'bob' })
        .success,
    ).toBe(false);
  });
});

describe('wardrobe selections', () => {
  it('retains legacy selection shapes and validates model-specific skins and cosmetic personalities', () => {
    const legacy = { presetId: 'weaver', style: 'game' };
    expect(CharacterPresetSelectionSchema.parse(legacy)).toEqual(legacy);
    const selection = {
      presetId: 'matriarch',
      style: 'anime',
      skin: 'festival',
      personality: 'stoic',
    };
    expect(CharacterPresetSelectionSchema.parse(selection)).toEqual(selection);
    for (const invalid of [
      { ...selection, skin: 'missing' },
      { ...selection, personality: 'missing' },
      { ...selection, presetId: 'weaver' },
    ])
      expect(CharacterPresetSelectionSchema.safeParse(invalid).success).toBe(false);
    expect(resolveCharacterPreset({ characterPreset: selection })).toEqual(selection);
  });
});
