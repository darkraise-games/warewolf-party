import { z } from 'zod';

import { DeckSelectionSchema } from './deckDefinition';
import { TieBreakRule } from './enums';
import type { Game } from './types';
export const LobbyConfigurationSchema = z
  .object({
    deckSelection: DeckSelectionSchema,
    maxPlayers: z.number().int().min(6).max(12),
    tieBreakRule: z.nativeEnum(TieBreakRule),
    revealRoleOnDeath: z.boolean(),
    nightDuration: z.number().int().min(1).max(300),
    dayDiscussionDuration: z.number().int().min(1).max(600),
    dayVotingDuration: z.number().int().min(1).max(300),
  })
  .strict();
export type LobbyConfiguration = z.infer<typeof LobbyConfigurationSchema>;
export function lobbyConfiguration(game: Game): LobbyConfiguration {
  return {
    deckSelection: game.config.deckSelection ?? {
      kind: 'preset',
      presetId: game.config.deckPreset ?? 'classic',
    },
    maxPlayers: game.config.maxPlayers,
    tieBreakRule: game.config.tieBreakRule,
    revealRoleOnDeath: game.config.revealRoleOnDeath,
    nightDuration: game.settings.nightDuration,
    dayDiscussionDuration: game.settings.dayDiscussionDuration,
    dayVotingDuration: game.settings.dayVotingDuration,
  };
}
