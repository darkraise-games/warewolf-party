import { presetDefinition, type DeckDefinition } from './deckDefinition';
import { TieBreakRule } from './enums';
import { NightRecipeSchema, type NightRecipe } from './partyNight';

export function classicNightRecipe(id: string, deck: DeckDefinition = presetDefinition('classic', 6)): NightRecipe {
  return NightRecipeSchema.parse({ id, mode: 'classic', deck, settings: { nightDuration: 60, dayDiscussionDuration: 120, dayVotingDuration: 60, tieBreakRule: TieBreakRule.REVOTE, revealRoleOnDeath: true } });
}
export function quickNightRecipe(id: string, seats = 4): NightRecipe {
  return NightRecipeSchema.parse({ id, mode: 'quick-hunt', deck: { name: 'Quick Hunt', seats }, settings: { nightDuration: 30, dayDiscussionDuration: 120, dayVotingDuration: 30 } });
}
