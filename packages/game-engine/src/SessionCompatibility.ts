import {
  normalizeDeckDefinition,
  presetDefinition,
  type Role,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';

export function normalizeSavedSession(input: SessionSavedState): SessionSavedState {
  if (input.version !== 1 && input.version !== 2) throw new Error('Unsupported session version');
  const saved: SessionSavedState = JSON.parse(JSON.stringify(input));
  if (saved.version === 1) {
    saved.version = 2;
    saved.initialAssignments =
      saved.game.round > 0
        ? saved.game.players.map((player) => ({
            playerId: player.id,
            role:
              saved.assignedRoles?.find((entry) => entry.playerId === player.id)?.role ??
              requireValue(player.role),
          }))
        : [];
    saved.deckDefinition =
      saved.game.round > 0
        ? normalizeDeckDefinition({
            version: 1,
            source: 'preset',
            presetId: saved.game.config.deckPreset ?? 'classic',
            name: saved.game.config.deckPreset ?? 'classic',
            seats: saved.game.players.length,
            roles: saved.game.config.roles,
          })
        : presetDefinition(saved.game.config.deckPreset ?? 'classic', saved.game.config.maxPlayers);
    saved.timelinePartial = true;
  }
  if (saved.timelineVersion !== undefined && saved.timelineVersion !== 1)
    throw new Error('Unsupported timeline version');
  if (saved.timeline === undefined) {
    if (saved.timelineVersion === 1) throw new Error('Missing saved timeline');
    saved.timeline = [];
    saved.nextTimelineSequence = 1;
    saved.timelinePartial = true;
  }
  if (
    !Array.isArray(saved.initialAssignments) ||
    !saved.deckDefinition ||
    typeof saved.timelinePartial !== 'boolean'
  )
    throw new Error('Missing version 2 composition identity');
  const normalized = normalizeDeckDefinition(saved.deckDefinition);
  const selection = saved.game.config.deckSelection;
  if (selection?.kind === 'custom') {
    const selected = normalizeDeckDefinition(selection.definition);
    if (
      normalized.source !== 'custom' ||
      normalized.name !== selected.name ||
      normalized.seats !== selected.seats ||
      saved.game.config.minPlayers !== selected.seats ||
      saved.game.config.maxPlayers !== selected.seats ||
      normalized.roles.length !== selected.roles.length ||
      normalized.roles.some(
        (entry, index) =>
          entry.role !== selected.roles[index]?.role ||
          entry.count !== selected.roles[index]?.count,
      )
    )
      throw new Error('Saved custom selection disagrees with its deck identity');
  } else if (
    normalized.source !== 'preset' ||
    normalized.presetId !==
      (selection?.kind === 'preset'
        ? selection.presetId
        : (saved.game.config.deckPreset ?? 'classic'))
  )
    throw new Error('Saved preset selection disagrees with its deck identity');
  if (
    normalized.name !== saved.deckDefinition.name ||
    normalized.roles.length !== saved.deckDefinition.roles.length ||
    normalized.roles.some(
      (entry, index) =>
        entry.role !== requireValue(saved.deckDefinition).roles[index]?.role ||
        entry.count !== requireValue(saved.deckDefinition).roles[index]?.count,
    )
  )
    throw new Error('Saved deck identity is not normalized');
  const assignments = saved.initialAssignments;
  if (
    saved.game.round > 0 &&
    saved.game.config.practiceRole !== undefined &&
    assignments.find((entry) => entry.playerId === saved.game.hostId)?.role !==
      saved.game.config.practiceRole
  )
    throw new Error('Reserved practice role disagrees with the host assignment');
  if (
    saved.game.round === 0
      ? assignments.length !== 0
      : assignments.length !== saved.game.players.length || normalized.seats !== assignments.length
  )
    throw new Error('Invalid initial assignments');
  if (new Set(assignments.map((entry) => entry.playerId)).size !== assignments.length)
    throw new Error('Duplicate initial assignments');
  for (const entry of assignments) {
    const player = saved.game.players.find((value) => value.id === entry.playerId);
    if (!player || !normalized.roles.some((value) => value.role === entry.role))
      throw new Error('Unknown initial assignment');
    if (
      player.role !== entry.role &&
      !(
        player.role === 'WEREWOLF' &&
        (saved.alphaChoices?.some(
          (choice) => choice.targetId === player.id && choice.outcome === 'converted',
        ) ||
          saved.cursedConversions?.some((proof) => proof.playerId === player.id))
      )
    )
      throw new Error('Current role has no conversion proof');
    const alphaRole = saved.assignedRoles?.find((value) => value.playerId === entry.playerId)?.role;
    if (alphaRole !== undefined && alphaRole !== entry.role)
      throw new Error('Initial assignments disagree');
  }
  for (const entry of normalized.roles)
    if (
      saved.game.round > 0 &&
      assignments.filter((value) => value.role === entry.role).length !== entry.count
    )
      throw new Error('Initial assignment inventory differs');
  if (
    saved.game.round > 0 &&
    (saved.game.config.roles.length !== normalized.roles.length ||
      normalized.roles.some(
        (entry) =>
          saved.game.config.roles.find((value) => value.role === entry.role)?.count !== entry.count,
      ))
  )
    throw new Error('Configured roles differ from saved deck identity');
  return saved;
}

export function initialRole(saved: SessionSavedState, playerId: string): Role | null {
  return (
    saved.initialAssignments?.find((entry) => entry.playerId === playerId)?.role ??
    saved.assignedRoles?.find((entry) => entry.playerId === playerId)?.role ??
    saved.game.players.find((entry) => entry.id === playerId)?.role ??
    null
  );
}
