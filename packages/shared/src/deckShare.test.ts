import { describe, expect, it } from 'vitest';

import { normalizeDeckDefinition } from './deckDefinition';
import { decodeDeckShare, encodeDeckShare } from './deckShare';
import { Role } from './enums';

const deck = {
  version: 1,
  source: 'custom',
  name: 'Moonlight 🐺',
  seats: 6,
  roles: [
    { role: Role.VILLAGER, count: 5 },
    { role: Role.WEREWOLF, count: 1 },
  ],
};
const share = (value: unknown) =>
  'WWP-DECK-1:' + Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

describe('portable custom decks', () => {
  it('round-trips Unicode through the canonical portable envelope', () => {
    const encoded = encodeDeckShare(normalizeDeckDefinition(deck));
    expect(encoded).toMatch(/^WWP-DECK-1:[A-Za-z0-9_-]+$/);
    expect(decodeDeckShare(encoded)).toEqual(normalizeDeckDefinition(deck));
    expect(encoded).toBe(encodeDeckShare(decodeDeckShare(encoded)));
    expect(decodeDeckShare(`  ${encoded}\n`)).toEqual(normalizeDeckDefinition(deck));
  });

  it('normalizes role order and rejects preset identities or extra data', () => {
    expect(encodeDeckShare(normalizeDeckDefinition(deck))).toBe(
      encodeDeckShare(normalizeDeckDefinition({ ...deck, roles: [...deck.roles].reverse() })),
    );
    expect(() =>
      decodeDeckShare(
        share({
          version: 1,
          kind: 'werewolf-party-deck',
          definition: { ...deck, source: 'preset', presetId: 'classic' },
        }),
      ),
    ).toThrow();
    expect(() =>
      decodeDeckShare(
        share({
          version: 1,
          kind: 'werewolf-party-deck',
          definition: deck,
          profile: 'private account',
        }),
      ),
    ).toThrow();
    expect(() =>
      decodeDeckShare(share({ version: 2, kind: 'werewolf-party-deck', definition: deck })),
    ).toThrow();
  });

  it.each([
    'WWP-DECK-2:YWJj',
    'WWP-DECK-1:A',
    'WWP-DECK-1:@@',
    'WWP-DECK-1:YWJj=',
    'WWP-DECK-1:_w',
  ])('rejects malformed format or UTF-8: %s', (text) => {
    expect(() => decodeDeckShare(text)).toThrow();
  });

  it('bounds decoding before parsing untrusted JSON', () => {
    expect(() =>
      decodeDeckShare('WWP-DECK-1:' + Buffer.alloc(8193, 32).toString('base64url')),
    ).toThrow(/large|limit/i);
    expect(() => decodeDeckShare('WWP-DECK-1:' + 'A'.repeat(20000))).toThrow(/large|limit/i);
  });

  it('rejects invalid compositions without repairing them', () => {
    const invalid = {
      ...deck,
      roles: [
        { role: Role.WEREWOLF, count: 3 },
        { role: Role.VILLAGER, count: 3 },
      ],
    };
    expect(() =>
      decodeDeckShare(share({ version: 1, kind: 'werewolf-party-deck', definition: invalid })),
    ).toThrow();
  });
});
