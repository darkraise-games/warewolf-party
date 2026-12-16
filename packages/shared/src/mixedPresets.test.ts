import { expect, it } from 'vitest';

import { deckPreview, getDeckRoleCounts } from './decks';
import { Role } from './enums';
import { CreateGameSchema } from './schemas';
it.each([
  ['investigation', 2, [Role.SEER, Role.FORTUNE_TELLER, Role.WITCH, Role.HUNTER]],
  ['protection', 1, [Role.SEER, Role.WITCH, Role.HUNTER, Role.GUARD, Role.DEFENDER]],
  ['pack-intrigue', 3, [Role.ALPHA_WEREWOLF, Role.WOLF_CUB, Role.SEER, Role.WITCH, Role.HUNTER]],
] as const)(
  'builds experimental %s only for eight to twelve seats',
  (preset, villagers, specials) => {
    const roles = getDeckRoleCounts(preset, 8);
    expect(roles.find((entry) => entry.role === Role.VILLAGER)?.count).toBe(villagers);
    for (const special of specials)
      expect(roles.find((entry) => entry.role === special)?.count).toBe(1);
    for (const seats of [8, 9, 10, 11, 12])
      expect(getDeckRoleCounts(preset, seats).reduce((sum, entry) => sum + entry.count, 0)).toBe(
        seats,
      );
    expect(() => getDeckRoleCounts(preset, 7)).toThrow();
    expect(CreateGameSchema.parse({ practice: true, deckPreset: preset }).maxPlayers).toBe(8);
    expect(deckPreview(preset, 8)).toMatchObject({ minSeats: 8, experimental: true });
  },
);
