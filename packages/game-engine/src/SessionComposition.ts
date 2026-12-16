import {
  DeckSelectionSchema,
  NightActionType,
  Role,
  compositionHasRole,
  getDeckRoleCounts,
  deckMinimumSeats,
  normalizeDeckDefinition,
  isPackRole,
  type SessionConfig,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';

export function sessionHasRole(saved: SessionSavedState, role: Role): boolean {
  return compositionHasRole(
    saved.game.config.roles.length
      ? saved.game.config.roles
      : (saved.deckDefinition?.roles ??
          getDeckRoleCounts(
            saved.game.config.deckPreset ?? 'classic',
            saved.game.config.maxPlayers,
          )),
    role,
  );
}
export function normalizeComposition(config: SessionConfig): void {
  if (!config.deckSelection) {
    config.minPlayers = Math.max(
      config.minPlayers,
      deckMinimumSeats(config.deckPreset ?? 'classic'),
    );
    return;
  }
  const selection = DeckSelectionSchema.parse(config.deckSelection);
  config.deckSelection = selection;
  if (selection.kind === 'preset') {
    config.deckPreset = selection.presetId;
    config.minPlayers = Math.max(config.minPlayers, deckMinimumSeats(selection.presetId));
    return;
  }
  const definition = normalizeDeckDefinition(selection.definition);
  config.minPlayers = definition.seats;
  config.maxPlayers = definition.seats;
  config.roles = definition.roles;
}
export function initiallyHasRole(saved: SessionSavedState, playerId: string, role: Role): boolean {
  return initialRole(saved, playerId) === role;
}

export function nightActionForRole(role: Role | null): NightActionType | null {
  if (isPackRole(role)) return NightActionType.WEREWOLF_KILL;
  if (role === Role.SEER) return NightActionType.SEER_INVESTIGATE;
  if (role === Role.DOCTOR) return NightActionType.DOCTOR_PROTECT;
  if (role === Role.GUARD) return NightActionType.GUARD_PROTECT;
  if (role === Role.DEFENDER) return NightActionType.DEFENDER_PROTECT;
  return null;
}
