import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { getDeckRoleCounts, type DeckPreset } from './decks';
const original = JSON.parse(
  readFileSync(new URL('./fixtures/original-decks.json', import.meta.url), 'utf8'),
);
it('preserves all original sixteen presets at each supported size', () => {
  expect(Object.keys(original)).toHaveLength(16);
  for (const [preset, sizes] of Object.entries(original))
    for (const [seats, roles] of Object.entries(sizes as object))
      expect(getDeckRoleCounts(preset as DeckPreset, Number(seats))).toEqual(roles);
});
