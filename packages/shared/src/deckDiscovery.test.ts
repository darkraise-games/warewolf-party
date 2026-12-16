import { expect, it } from 'vitest';

import { searchDecks, deckPreview } from './decks';
it('searches role labels and returns positive exact counts and seat warnings', () => {
  expect(searchDecks('Doctor').map((deck) => deck.id)).toEqual(
    expect.arrayContaining(['classic', 'hunter']),
  );
  expect(searchDecks('Doctor').some((deck) => deck.id === 'witch')).toBe(false);
  expect(searchDecks('lookout').some((deck) => deck.id === 'little-girl')).toBe(true);
  const preview = deckPreview('white-werewolf', 6);
  expect(preview.roles.every((entry) => entry.count > 0)).toBe(true);
  expect(preview.roles.reduce((total, entry) => total + entry.count, 0)).toBe(6);
  expect(preview.warnings.join(' ')).toContain('no wolf target');
  expect(() => deckPreview('classic', 5)).toThrow();
});
