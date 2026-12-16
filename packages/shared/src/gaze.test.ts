import { describe, expect, it } from 'vitest';

import { CharacterGazeSchema, resolveCharacterGaze } from './appearance';

describe('character gaze selection', () => {
  it.each([
    [0, 'forward'],
    [0.333333333333, 'forward'],
    [1 / 3, 'left'],
    [0.5, 'left'],
    [2 / 3, 'right'],
    [0.999999, 'right'],
  ] as const)('selects %s as %s', (draw, expected) => {
    expect(resolveCharacterGaze(() => draw)).toBe(expected);
  });
  it.each([-1, 1, NaN, Infinity])('rejects invalid cosmetic random input %s', (draw) =>
    expect(() => resolveCharacterGaze(() => draw)).toThrow(),
  );
  it('validates only the three public cosmetic values', () => {
    for (const value of ['forward', 'left', 'right'])
      expect(CharacterGazeSchema.parse(value)).toBe(value);
    for (const value of ['up', '', null, 1])
      expect(CharacterGazeSchema.safeParse(value).success).toBe(false);
  });
});
