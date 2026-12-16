import { describe, expect, it } from 'vitest';

import { CharacterAppearanceSchema, CharacterPoseSchema, resolveCharacterPose } from './appearance';

describe('saved body pose', () => {
  it.each([
    [0, 'original'],
    [0.499999, 'original'],
    [0.5, 'front'],
    [0.999999, 'front'],
  ] as const)('selects %s as %s', (draw, expected) =>
    expect(resolveCharacterPose(() => draw)).toBe(expected),
  );
  it.each([-1, 1, NaN, Infinity])('rejects invalid draw %s', (draw) =>
    expect(() => resolveCharacterPose(() => draw)).toThrow(),
  );
  it('validates pose and gaze together while retaining legacy missing fields', () => {
    for (const appearance of [
      {},
      { characterGaze: 'left' },
      { characterPose: 'original' },
      { characterPose: 'front', characterGaze: 'right' },
    ])
      expect(CharacterAppearanceSchema.parse(appearance)).toEqual(appearance);
    for (const appearance of [
      { characterPose: 'front' },
      { characterPose: 'back', characterGaze: 'left' },
      { characterPose: 'front', characterGaze: 'up' },
      { characterPose: null },
    ])
      expect(CharacterAppearanceSchema.safeParse(appearance).success).toBe(false);
    expect(CharacterPoseSchema.options).toEqual(['original', 'front']);
  });
});
