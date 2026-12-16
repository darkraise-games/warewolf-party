import { expect, it } from 'vitest';

import { requireValue } from './required';

it.each([null, undefined])('rejects a missing invariant value: %s', (value) => {
  expect(() => requireValue(value)).toThrow(TypeError);
});
it.each([0, false, ''])('preserves a present falsy value: %s', (value) => {
  expect(requireValue(value)).toBe(value);
});
it('preserves the identity of a present value', () => {
  const value = { id: 'present' };
  expect(requireValue(value)).toBe(value);
});
