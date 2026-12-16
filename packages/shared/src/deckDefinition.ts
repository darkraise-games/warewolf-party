import { z } from 'zod';

import { DeckPresetSchema, getDeckRoleCounts } from './decks';
import { Role } from './enums';
import { ROLE_CATALOG } from './roleCatalog';
import { isWolfNature } from './roleNature';
import type { RoleConfig } from './types';

// Extended Godot tables use a fixed custom composition. Other lobbies keep their own limits.
export const MAX_DECK_SEATS = 16;

const roleCount = z
  .object({ role: z.nativeEnum(Role), count: z.number().int().nonnegative().max(MAX_DECK_SEATS) })
  .strict();
export const DeckDefinitionSchema = z
  .object({
    version: z.literal(1),
    source: z.enum(['preset', 'custom']),
    presetId: DeckPresetSchema.optional(),
    name: z.string().trim().min(1).max(40),
    seats: z.number().int().min(6).max(MAX_DECK_SEATS),
    roles: z.array(roleCount).min(1).max(24),
  })
  .strict()
  .superRefine((deck, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (deck.source === 'preset' ? deck.presetId === undefined : deck.presetId !== undefined)
      issue('Preset identity must agree with the deck source');
    if (new Set(deck.roles.map((entry) => entry.role)).size !== deck.roles.length)
      issue('Each role must occur only once');
    if (deck.roles.some((entry) => !ROLE_CATALOG.some((metadata) => metadata.role === entry.role)))
      issue('A selected role is not available');
    if (
      deck.roles.some(
        (entry) => ![Role.VILLAGER, Role.WEREWOLF].includes(entry.role) && entry.count > 1,
      )
    )
      issue('Special roles are limited to one seat');
    if (deck.roles.reduce((total, entry) => total + entry.count, 0) !== deck.seats)
      issue('Role counts must equal the seat count');
    const wolves = deck.roles
      .filter((entry) => isWolfNature(entry.role))
      .reduce((total, entry) => total + entry.count, 0);
    if (wolves < 1 || wolves * 2 >= deck.seats)
      issue('Include at least one wolf and fewer wolf seats than half the party');
  })
  .transform((deck) => ({
    ...deck,
    roles: deck.roles
      .filter((entry) => entry.count > 0)
      .sort(
        (a, b) =>
          ROLE_CATALOG.findIndex((entry) => entry.role === a.role) -
          ROLE_CATALOG.findIndex((entry) => entry.role === b.role),
      ),
  }));
export type DeckDefinition = z.infer<typeof DeckDefinitionSchema>;
export const DeckSelectionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('preset'), presetId: DeckPresetSchema }).strict(),
  z
    .object({
      kind: z.literal('custom'),
      definition: DeckDefinitionSchema.refine(
        (value) => value.source === 'custom',
        'Custom selection requires a custom definition',
      ),
    })
    .strict(),
]);
export type DeckSelection = z.infer<typeof DeckSelectionSchema>;
export function normalizeDeckDefinition(input: unknown): DeckDefinition {
  return DeckDefinitionSchema.parse(input);
}
export function compositionHasRole(roles: readonly RoleConfig[], role: Role): boolean {
  return roles.some((entry) => entry.role === role && entry.count > 0);
}
export function validateDeckDefinition(input: unknown): {
  definition?: DeckDefinition;
  errors: string[];
  warnings: string[];
} {
  const parsed = DeckDefinitionSchema.safeParse(input);
  if (!parsed.success)
    return { errors: parsed.error.issues.map((issue) => issue.message), warnings: [] };
  const present = (roles: Role[]) =>
    parsed.data.roles.filter((entry) => roles.includes(entry.role)).length;
  const warnings = [];
  if (present([Role.SEER, Role.FORTUNE_TELLER]) > 1)
    warnings.push('Multiple investigators make this an advanced mixture.');
  if (present([Role.DOCTOR, Role.GUARD, Role.DEFENDER, Role.WITCH]) > 1)
    warnings.push('Multiple protectors can prolong a match.');
  if (present([Role.WHITE_WEREWOLF, Role.TANNER, Role.FOOL]) > 1)
    warnings.push('Multiple independent objectives need careful explanation.');
  if (!compositionHasRole(parsed.data.roles, Role.VILLAGER))
    warnings.push('There are no ordinary Villagers.');
  return { definition: parsed.data, errors: [], warnings };
}
export function presetDefinition(
  presetId: z.infer<typeof DeckPresetSchema>,
  seats: number,
): DeckDefinition {
  return normalizeDeckDefinition({
    version: 1,
    source: 'preset',
    presetId,
    name: presetId,
    seats,
    roles: getDeckRoleCounts(presetId, seats),
  });
}
