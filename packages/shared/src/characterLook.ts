import { z } from 'zod';

import type { CharacterVariant } from './appearance';

export const CharacterLookSchema = z
  .object({
    style: z.enum(['game', 'anime']),
    body: z.enum(['male', 'female']),
    faceShape: z.enum(['round', 'oval', 'square', 'heart', 'long']),
    eyes: z.enum(['bright', 'almond', 'gentle']),
    brows: z.enum(['natural', 'arched', 'straight']),
    nose: z.enum(['soft', 'button', 'defined']),
    mouth: z.enum(['smile', 'calm', 'grin']),
    freckles: z.boolean(),
    facialHair: z.enum(['none', 'mustache', 'beard']),
    hair: z.enum(['waves', 'braid', 'bob', 'crop', 'curls', 'bald']),
    hairColor: z.enum(['black', 'brown', 'auburn', 'blond', 'silver']),
    skinTone: z.enum(['porcelain', 'fair', 'warm', 'tan', 'brown', 'deep']),
    eyeColor: z.enum(['brown', 'hazel', 'blue', 'green', 'gray']),
    top: z.enum(['blouse', 'vest', 'tunic']),
    bottom: z.enum(['trousers', 'skirt', 'shorts']),
    dress: z.enum(['none', 'village', 'linen', 'festival']),
    clothingColor: z.enum(['rust', 'sage', 'cream', 'blue', 'plum', 'teal']),
    shoes: z.enum(['boots', 'shoes', 'sandals']),
    shoeColor: z.enum(['brown', 'black', 'tan']),
    headwear: z.enum(['none', 'straw-hat', 'beret']),
    glasses: z.enum(['none', 'round', 'square']),
    earrings: z.enum(['none', 'studs', 'hoops']),
    necklace: z.enum(['none', 'pendant', 'beads']),
    extra: z.enum(['none', 'scarf', 'shawl', 'cape']),
  })
  .strict();
export type CharacterLook = z.infer<typeof CharacterLookSchema>;
export type LookChoiceKey = Exclude<keyof CharacterLook, 'freckles'>;
export const LOOK_OPTIONS = Object.fromEntries(
  Object.entries(CharacterLookSchema.shape)
    .filter(([, schema]) => schema instanceof z.ZodEnum)
    .map(([key, schema]) => [key, (schema as z.ZodEnum<[string, ...string[]]>).options]),
) as unknown as { [K in LookChoiceKey]: readonly CharacterLook[K][] };
export const LOOK_LABELS: Record<keyof CharacterLook, string> = {
  style: 'Art style',
  body: 'Body',
  faceShape: 'Face shape',
  eyes: 'Eyes',
  brows: 'Brows',
  nose: 'Nose',
  mouth: 'Mouth',
  freckles: 'Freckles',
  facialHair: 'Facial hair',
  hair: 'Hairstyle',
  hairColor: 'Hair color',
  skinTone: 'Skin tone',
  eyeColor: 'Eye color',
  top: 'Top',
  bottom: 'Bottom',
  dress: 'Dress',
  clothingColor: 'Clothing color',
  shoes: 'Footwear',
  shoeColor: 'Shoe color',
  headwear: 'Headwear',
  glasses: 'Glasses',
  earrings: 'Earrings',
  necklace: 'Necklace',
  extra: 'Layer',
};
export const LOOK_COLORS = {
  hairColor: {
    black: '#292027',
    brown: '#70432d',
    auburn: '#9c472b',
    blond: '#dab568',
    silver: '#cbd2d0',
  },
  skinTone: {
    porcelain: '#f7d8bc',
    fair: '#efc09b',
    warm: '#dba075',
    tan: '#b87951',
    brown: '#8f583c',
    deep: '#5c372b',
  },
  eyeColor: {
    brown: '#71402b',
    hazel: '#9c7a3a',
    blue: '#5a95b8',
    green: '#698954',
    gray: '#88999a',
  },
  clothingColor: {
    rust: '#a95537',
    sage: '#798665',
    cream: '#e5d6b5',
    blue: '#54758d',
    plum: '#82566e',
    teal: '#43807c',
  },
  shoeColor: { brown: '#684432', black: '#302c30', tan: '#a17b4e' },
} as const;
export function lookChoiceLabel(value: string): string {
  return value
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
export function createCharacterLook(body: CharacterVariant = 'female'): CharacterLook {
  return {
    style: 'game',
    body,
    faceShape: 'oval',
    eyes: 'bright',
    brows: 'natural',
    nose: 'soft',
    mouth: 'smile',
    freckles: false,
    facialHair: 'none',
    hair: body === 'female' ? 'braid' : 'crop',
    hairColor: 'brown',
    skinTone: 'warm',
    eyeColor: 'brown',
    top: 'blouse',
    bottom: 'trousers',
    dress: body === 'female' ? 'village' : 'none',
    clothingColor: 'sage',
    shoes: 'boots',
    shoeColor: 'brown',
    headwear: 'none',
    glasses: 'none',
    earrings: 'none',
    necklace: 'none',
    extra: 'none',
  };
}
export function readCharacterLook(settings: unknown): CharacterLook | undefined {
  if (!settings || typeof settings !== 'object' || !('characterLook' in settings)) return undefined;
  const parsed = CharacterLookSchema.safeParse(settings.characterLook);
  return parsed.success ? parsed.data : undefined;
}
