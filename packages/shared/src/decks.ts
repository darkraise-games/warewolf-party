import { z } from 'zod';

import { PLAYER_LIMITS } from './constants';
import { Role } from './enums';
import { roleLabel } from './roleCatalog';
import type { RoleConfig } from './types';

export const DeckPresetSchema = z.enum([
  'classic',
  'hunter',
  'witch',
  'cupid',
  'tanner',
  'guard',
  'knight',
  'idiot',
  'fortune-teller',
  'defender',
  'elder',
  'wolf-cub',
  'beauty-werewolf',
  'alpha-werewolf',
  'white-werewolf',
  'little-girl',
  'investigation',
  'protection',
  'pack-intrigue',
  'cursed-villager',
  'vigilante',
  'fool',
  'miller',
  'diseased-villager',
]);
export type DeckPreset = z.infer<typeof DeckPresetSchema>;

export function deckMinimumSeats(preset: DeckPreset): number {
  return ['investigation', 'protection', 'pack-intrigue'].includes(preset) ? 8 : 6;
}

export function searchDecks(query: string) {
  const term = query.trim().toLocaleLowerCase();
  return DECK_PRESETS.filter((deck) =>
    [
      deck.name,
      ...getDeckRoleCounts(deck.id, 12)
        .filter((entry) => entry.count > 0)
        .map((entry) => roleLabel(entry.role)),
    ]
      .join(' ')
      .toLocaleLowerCase()
      .includes(term),
  );
}

export function deckPreview(preset: DeckPreset, seats: number) {
  const roles = getDeckRoleCounts(preset, seats).filter((entry) => entry.count > 0);
  return {
    roles,
    seats,
    minSeats: deckMinimumSeats(preset),
    maxSeats: 12,
    difficulty: ['classic', 'hunter', 'witch'].includes(preset)
      ? 'introductory'
      : ['guard', 'knight', 'idiot'].includes(preset)
        ? 'intermediate'
        : 'advanced',
    experimental: deckMinimumSeats(preset) === 8,
    warnings:
      seats <= 7 && preset === 'white-werewolf'
        ? ['At 6–7 seats there is no wolf target for the secondary attack.']
        : seats <= 7 && preset === 'wolf-cub'
          ? ['At 6–7 seats no pack survives to use the Cub bonus.']
          : [],
  };
}

export const DECK_PRESETS = [
  {
    id: 'diseased-villager',
    name: 'Diseased Villager',
    description:
      'Adds one Diseased Villager to Witch. Effective pack death suppresses the next collective pack attack.',
  },
  {
    id: 'cursed-villager',
    name: 'Cursed Villager',
    description:
      'Adds a Cursed Villager to Witch. Effective pack damage converts this villager into a wolf.',
  },
  {
    id: 'vigilante',
    name: 'Vigilante',
    description: 'Adds a one-shot Vigilante to Witch. A wrong effective kill causes recoil.',
  },
  {
    id: 'fool',
    name: 'Fool',
    description: 'Adds a neutral Fool to Witch. Direct village execution wins only from round two.',
  },
  {
    id: 'miller',
    name: 'Miller',
    description:
      'Adds one Miller to Witch. Village passive: Seer sees Werewolf, while faction comparisons remain truthful.',
  },
  {
    id: 'investigation',
    name: 'Investigation',
    description:
      'Experimental: Seer, Fortune Teller, Witch and Hunter; compare independent findings. Eight to twelve seats.',
  },
  {
    id: 'protection',
    name: 'Protection',
    description: 'Experimental: Seer, Witch, Hunter, Guard and Defender. Eight to twelve seats.',
  },
  {
    id: 'pack-intrigue',
    name: 'Pack Intrigue',
    description:
      'Experimental: Alpha and Wolf Cub with Seer, Witch and Hunter. Eight to twelve seats.',
  },
  {
    id: 'little-girl',
    name: 'Lookout',
    description:
      'Adds a Lookout to Witch; optional nightly peek has a sealed 30% exposure risk. Survive to learn pack identities at dawn.',
  },
  {
    id: 'white-werewolf',
    name: 'White Werewolf',
    description:
      'Win as the last survivor; independently kill another wolf on even nights. At 6â€“7 seats there is no wolf target.',
  },
  {
    id: 'alpha-werewolf',
    name: 'Alpha Werewolf',
    description:
      'Replaces one wolf; convert a living village player once at dawn, alongside the independent pack ballot.',
  },
  {
    id: 'beauty-werewolf',
    name: 'Beauty Werewolf',
    description:
      'Replaces one wolf; one optional charm links another player to Beauty’s death, alongside the pack ballot.',
  },
  {
    id: 'wolf-cub',
    name: 'Wolf Cub',
    description:
      'Replaces one wolf; death grants two attacks next night. At 6–7 seats no pack survives to use rage.',
  },
  {
    id: 'elder',
    name: 'Elder',
    description:
      'Adds an Elder to Witch; survive one pack attack, but execution disables village powers.',
  },
  {
    id: 'defender',
    name: 'Defender',
    description:
      'Adds a Defender to Witch; shield another player from hostile night effects and investigations.',
  },
  {
    id: 'fortune-teller',
    name: 'Fortune Teller',
    description: 'Adds a Fortune Teller to Witch; privately compare two players each night.',
  },
  {
    id: 'idiot',
    name: 'Idiot',
    description: 'Adds an Idiot to Witch; survive execution but lose your vote.',
  },
  {
    id: 'knight',
    name: 'Knight',
    description: 'Adds a Knight to Witch; challenge another player once during discussion.',
  },
  { id: 'classic', name: 'Classic', description: 'Werewolves, Seer, Doctor and Villagers.' },
  {
    id: 'hunter',
    name: 'Hunter',
    description: 'Adds a Hunter with one optional final shot after elimination.',
  },
  {
    id: 'witch',
    name: 'Witch',
    description: 'Seer, Witch and Hunter; one heal and one poison per match.',
  },
  {
    id: 'cupid',
    name: 'Cupid',
    description: 'Adds one Cupid to Witch; two players may share a linked fate.',
  },
  {
    id: 'tanner',
    name: 'Tanner',
    description: 'Adds one Tanner to Witch; the Tanner wins only through a resolved vote.',
  },
  {
    id: 'guard',
    name: 'Guard',
    description: 'Adds a Guard to Witch; protect another player from wolf attacks each night.',
  },
] as const;

export function deckHasRole(preset: DeckPreset, role: Role): boolean {
  DeckPresetSchema.parse(preset);
  if (deckMinimumSeats(preset) === 8)
    return getDeckRoleCounts(preset, 12).some((entry) => entry.role === role);
  if ([Role.VILLAGER, Role.WEREWOLF, Role.SEER].includes(role)) return true;
  if (role === Role.DOCTOR) return preset === 'classic' || preset === 'hunter';
  if (role === Role.HUNTER) return preset !== 'classic';
  if (role === Role.WITCH)
    return [
      'fool',
      'cursed-villager',
      'vigilante',
      'miller',
      'diseased-villager',
      'witch',
      'cupid',
      'tanner',
      'guard',
      'knight',
      'idiot',
      'fortune-teller',
      'defender',
      'elder',
      'wolf-cub',
      'beauty-werewolf',
      'alpha-werewolf',
      'white-werewolf',
      'little-girl',
    ].includes(preset);
  if (role === Role.CURSED_VILLAGER) return preset === 'cursed-villager';
  if (role === Role.VIGILANTE) return preset === 'vigilante';
  if (role === Role.FOOL) return preset === 'fool';
  if (role === Role.MILLER) return preset === 'miller';
  if (role === Role.DISEASED_VILLAGER) return preset === 'diseased-villager';
  if (role === Role.FORTUNE_TELLER) return preset === 'fortune-teller';
  if (role === Role.LITTLE_GIRL) return preset === 'little-girl';
  if (role === Role.DEFENDER) return preset === 'defender';
  if (role === Role.ELDER) return preset === 'elder';
  if (role === Role.WOLF_CUB) return preset === 'wolf-cub';
  if (role === Role.BEAUTY_WEREWOLF) return preset === 'beauty-werewolf';
  if (role === Role.ALPHA_WEREWOLF) return preset === 'alpha-werewolf';
  if (role === Role.WHITE_WEREWOLF) return preset === 'white-werewolf';
  if (role === Role.IDIOT) return preset === 'idiot';
  if (role === Role.KNIGHT) return preset === 'knight';
  if (role === Role.GUARD) return preset === 'guard';
  return role === Role.CUPID ? preset === 'cupid' : role === Role.TANNER && preset === 'tanner';
}

export function getDeckRoleCounts(preset: DeckPreset, seats: number): RoleConfig[] {
  DeckPresetSchema.parse(preset);
  if (
    !Number.isInteger(seats) ||
    seats < deckMinimumSeats(preset) ||
    seats > PLAYER_LIMITS.MAX_PLAYERS
  ) {
    throw new Error(`Deck requires ${deckMinimumSeats(preset)} to twelve players`);
  }
  if (deckMinimumSeats(preset) === 8) {
    const wolves = Math.floor(seats / 4);
    const specials =
      preset === 'investigation'
        ? [Role.SEER, Role.FORTUNE_TELLER, Role.WITCH, Role.HUNTER]
        : preset === 'protection'
          ? [Role.SEER, Role.WITCH, Role.HUNTER, Role.GUARD, Role.DEFENDER]
          : [Role.SEER, Role.WITCH, Role.HUNTER];
    return [
      { role: Role.WEREWOLF, count: wolves - (preset === 'pack-intrigue' ? 2 : 0) },
      ...(preset === 'pack-intrigue'
        ? [
            { role: Role.ALPHA_WEREWOLF, count: 1 },
            { role: Role.WOLF_CUB, count: 1 },
          ]
        : []),
      ...specials.map((role) => ({ role, count: 1 })),
      { role: Role.VILLAGER, count: seats - wolves - specials.length },
    ];
  }
  const hunter = preset === 'classic' ? 0 : 1;
  const wolves = Math.floor(seats / 4);
  const extra =
    preset === 'cursed-villager'
      ? Role.CURSED_VILLAGER
      : preset === 'diseased-villager'
        ? Role.DISEASED_VILLAGER
        : preset === 'vigilante'
          ? Role.VIGILANTE
          : preset === 'fool'
            ? Role.FOOL
            : preset === 'miller'
              ? Role.MILLER
              : preset === 'little-girl'
                ? Role.LITTLE_GIRL
                : preset === 'elder'
                  ? Role.ELDER
                  : preset === 'defender'
                    ? Role.DEFENDER
                    : preset === 'fortune-teller'
                      ? Role.FORTUNE_TELLER
                      : preset === 'idiot'
                        ? Role.IDIOT
                        : preset === 'knight'
                          ? Role.KNIGHT
                          : preset === 'cupid'
                            ? Role.CUPID
                            : preset === 'tanner'
                              ? Role.TANNER
                              : preset === 'guard'
                                ? Role.GUARD
                                : null;
  return [
    {
      role: Role.WEREWOLF,
      count:
        wolves -
        (['wolf-cub', 'beauty-werewolf', 'alpha-werewolf', 'white-werewolf'].includes(preset)
          ? 1
          : 0),
    },
    ...(preset === 'wolf-cub' ? [{ role: Role.WOLF_CUB, count: 1 }] : []),
    ...(preset === 'beauty-werewolf' ? [{ role: Role.BEAUTY_WEREWOLF, count: 1 }] : []),
    ...(preset === 'alpha-werewolf' ? [{ role: Role.ALPHA_WEREWOLF, count: 1 }] : []),
    ...(preset === 'white-werewolf' ? [{ role: Role.WHITE_WEREWOLF, count: 1 }] : []),
    { role: Role.SEER, count: 1 },
    { role: deckHasRole(preset, Role.WITCH) ? Role.WITCH : Role.DOCTOR, count: 1 },
    ...(hunter ? [{ role: Role.HUNTER, count: hunter }] : []),
    ...(extra ? [{ role: extra, count: 1 }] : []),
    { role: Role.VILLAGER, count: seats - wolves - hunter - 2 - (extra ? 1 : 0) },
  ];
}
