import { describe, expect, it } from 'vitest';

import * as appearance from './characterLook';
import { UpdateProfileSchema } from './schemas';

describe('character wardrobe', () => {
  it('provides a complete independently customizable default', () => {
    const look = appearance.createCharacterLook('female');
    expect(appearance.CharacterLookSchema.parse(look)).toEqual(look);
    expect(look.body).toBe('female');
    expect(
      appearance.CharacterLookSchema.parse({
        ...look,
        style: 'anime',
        faceShape: 'square',
        hair: 'bob',
        dress: 'festival',
        shoes: 'sandals',
      }),
    ).toMatchObject({
      style: 'anime',
      faceShape: 'square',
      hair: 'bob',
      dress: 'festival',
      shoes: 'sandals',
    });
  });
  it('rejects unknown choices, missing fields and untrusted extra fields', () => {
    const look = appearance.createCharacterLook();
    for (const patch of [
      { style: 'other' },
      { skinTone: '#abcdef' },
      { faceShape: 'triangle' },
      { role: 'WEREWOLF' },
      { hair: undefined },
    ]) {
      expect(appearance.CharacterLookSchema.safeParse({ ...look, ...patch }).success).toBe(false);
    }
  });
  it('reads validated profile looks and validates profile updates', () => {
    const look = {
      ...appearance.createCharacterLook(),
      style: 'anime' as const,
      faceShape: 'heart' as const,
    };
    expect(appearance.readCharacterLook({ characterLook: look })).toEqual(look);
    expect(
      appearance.readCharacterLook({ characterLook: { ...look, shoes: 'evil' } }),
    ).toBeUndefined();
    expect(
      UpdateProfileSchema.parse({ settings: { characterLook: look, gender: 'male' } }).settings
        ?.characterLook,
    ).toEqual(look);
    expect(
      UpdateProfileSchema.safeParse({ settings: { characterLook: { ...look, faceShape: 'bad' } } })
        .success,
    ).toBe(false);
  });
});
