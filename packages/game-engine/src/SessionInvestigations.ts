import {
  Role,
  Team,
  ROLE_CATALOG,
  isWolfNature,
  type Player,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';

type Target = Pick<Player, 'id' | 'team'> & Partial<Pick<Player, 'role'>>;

export function resolveSeerFinding(
  target: Target,
  shieldedIds: ReadonlySet<string>,
  villageSuppressed = false,
): Team | null {
  if (shieldedIds.has(target.id)) return null;
  if (target.role === Role.MILLER && !villageSuppressed) return Team.WEREWOLF;
  return [Team.WEREWOLF, Team.WHITE_WEREWOLF].some((candidate) => candidate === target.team)
    ? Team.WEREWOLF
    : Team.VILLAGE;
}

export function observedSeerTeam(saved: SessionSavedState, playerId: string, round: number): Team {
  const converted =
    saved.alphaChoices?.some(
      (choice) =>
        choice.targetId === playerId && choice.outcome === 'converted' && choice.round <= round,
    ) ||
    saved.cursedConversions?.some((proof) => proof.playerId === playerId && proof.round <= round);
  const role = converted ? Role.WEREWOLF : initialRole(saved, playerId);
  if (
    isWolfNature(role) ||
    (role === Role.MILLER && (!saved.elderExecution || saved.elderExecution.round >= round))
  )
    return Team.WEREWOLF;
  return Team.VILLAGE;
}
export function observedTeam(saved: SessionSavedState, playerId: string, round: number): Team {
  if (
    saved.alphaChoices?.some(
      (choice) =>
        choice.targetId === playerId && choice.outcome === 'converted' && choice.round <= round,
    ) ||
    saved.cursedConversions?.some((proof) => proof.playerId === playerId && proof.round <= round)
  )
    return Team.WEREWOLF;
  return requireValue(ROLE_CATALOG.find((entry) => entry.role === initialRole(saved, playerId)))
    .team;
}

export function resolvePairFinding(
  targets: readonly [Target, Target],
  shieldedIds: ReadonlySet<string>,
): 'same' | 'different' | 'unavailable' {
  if (targets.some((target) => shieldedIds.has(target.id))) return 'unavailable';
  return targets[0].team === targets[1].team ? 'same' : 'different';
}
