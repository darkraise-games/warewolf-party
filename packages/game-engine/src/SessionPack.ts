import {
  GamePhase,
  NightActionType,
  Role,
  isPackRole,
  sessionCommandSchema,
  type NightAction,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { sessionHasRole } from './SessionComposition';

export interface WolfCubDeath {
  playerId: string;
  round: number;
  phaseRevision: number;
  usedRound: number | null;
}

export function packVictims(actions: NightAction[]): string[] {
  const victims: string[] = [];
  for (const slot of ['targetId', 'secondaryTargetId'] as const) {
    const counts = new Map<string, number>();
    for (const action of actions) {
      const id = action[slot];
      if (action.type === NightActionType.WEREWOLF_KILL && id != null)
        counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const maximum = Math.max(0, ...counts.values());
    const leaders = [...counts].filter(([, count]) => count === maximum);
    if (leaders.length === 1 && !victims.includes(requireValue(leaders[0])[0]))
      victims.push(requireValue(leaders[0])[0]);
  }
  return victims;
}

export function packAttackSlots(saved: SessionSavedState): 0 | 1 | 2 {
  if (saved.diseaseTrigger?.usedRound === saved.game.round) return 0;
  return saved.wolfCubDeath?.usedRound === saved.game.round ? 2 : 1;
}

export function frozenVictims(
  pending: NonNullable<SessionSavedState['pendingWitchNight']>,
): string[] {
  return pending.attackedPlayerIds ?? (pending.attackedPlayerId ? [pending.attackedPlayerId] : []);
}

export function validatePackState(saved: SessionSavedState): void {
  const invalid: () => never = () => {
    throw new Error('Invalid saved pack state');
  };
  const cub = saved.game.players.find((player) => player.role === Role.WOLF_CUB);
  if (
    sessionHasRole(saved, Role.WOLF_CUB) &&
    saved.game.round > 0 &&
    (saved.game.players.filter((player) => player.role === Role.WOLF_CUB).length !== 1 ||
      saved.game.players.filter((player) => player.role === Role.WOLF_CUB).length !== 1)
  )
    invalid();
  const proof = saved.wolfCubDeath;
  const outcomes = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'wolf-cub-death')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  if (!proof) {
    if (outcomes.length || (cub && !cub.isAlive)) invalid();
  } else {
    if (
      !cub ||
      cub.isAlive ||
      proof.playerId !== cub.id ||
      !Number.isSafeInteger(proof.round) ||
      proof.round < 1 ||
      proof.round > saved.game.round ||
      !Number.isSafeInteger(proof.phaseRevision) ||
      proof.phaseRevision < 1 ||
      proof.phaseRevision >= saved.phaseRevision ||
      proof.usedRound !== (saved.game.round > proof.round ? proof.round + 1 : null) ||
      outcomes.length !== 1 ||
      requireValue(outcomes[0]).playerId !== cub.id ||
      requireValue(outcomes[0]).result.round !== proof.round ||
      requireValue(outcomes[0]).result.type !== 'wolf-cub-death' ||
      requireValue(outcomes[0]).result.phaseRevision !== proof.phaseRevision
    )
      invalid();
  }
  for (const entry of saved.privateResults)
    for (const result of entry.results) {
      if (result.type !== 'attack' || result.targetIds === undefined) continue;
      const targets = result.targetIds,
        killed = result.killedPlayerIds;
      if (
        !isPackRole(
          saved.game.players.find((player) => player.id === entry.playerId)?.role ?? null,
        ) ||
        !Array.isArray(targets) ||
        targets.length > 2 ||
        new Set(targets).size !== targets.length ||
        !Array.isArray(killed) ||
        new Set(killed).size !== killed.length ||
        !Number.isSafeInteger(result.round) ||
        result.round < 1 ||
        result.round > saved.game.round ||
        targets.some(
          (id) =>
            !saved.game.players.some((player) => player.id === id && !isPackRole(player.role)),
        ) ||
        killed.some(
          (id) =>
            !targets.includes(id) ||
            saved.game.players.find((player) => player.id === id)?.isAlive !== false,
        ) ||
        result.targetId !== (targets.length === 1 ? targets[0] : null) ||
        result.killed !== killed.length > 0
      )
        invalid();
    }
  const frozen = saved.game.phase === GamePhase.WITCH_ACTION;
  if (saved.game.phase !== GamePhase.NIGHT && !frozen) return;
  const actions = frozen ? requireValue(saved.pendingWitchNight).actions : saved.actions;
  const revision = saved.phaseRevision - (frozen ? 1 : 0);
  const receipts = saved.receipts.filter(
    (entry) =>
      entry.command.phaseRevision === revision &&
      (entry.command.type === 'pack-attack' ||
        (entry.command.type === 'night-action' &&
          entry.command.actionType === NightActionType.WEREWOLF_KILL)),
  );
  const ballots = actions.filter((action) => action.type === NightActionType.WEREWOLF_KILL);
  if (
    new Set(ballots.map((action) => action.actorId)).size !== ballots.length ||
    (saved.receipts.length < 2048 && ballots.length !== receipts.length)
  )
    invalid();
  for (const ballot of ballots) {
    const actor = saved.game.players.find((player) => player.id === ballot.actorId);
    if (
      !actor?.isAlive ||
      !isPackRole(actor.role) ||
      (ballot.secondaryTargetId !== undefined && packAttackSlots(saved) !== 2) ||
      (ballot.targetId !== null && ballot.targetId === ballot.secondaryTargetId) ||
      [ballot.targetId, ballot.secondaryTargetId].some(
        (id) =>
          id != null &&
          !saved.game.players.some(
            (player) => player.id === id && player.isAlive && !isPackRole(player.role),
          ),
      )
    )
      invalid();
    const receipt = receipts.find((entry) => entry.playerId === actor.id);
    if (!receipt) invalid();
    const parsed = sessionCommandSchema.safeParse(receipt.command);
    if (!parsed.success || parsed.data.matchId !== saved.game.id) invalid();
    const command = parsed.data;
    if (command.type === 'pack-attack') {
      if (
        packAttackSlots(saved) !== 2 ||
        command.targetIds[0] !== ballot.targetId ||
        command.targetIds[1] !== ballot.secondaryTargetId
      )
        invalid();
    } else if (
      command.type !== 'night-action' ||
      command.targetId !== ballot.targetId ||
      ballot.secondaryTargetId !== undefined
    )
      invalid();
  }
  if (frozen) {
    const pending = requireValue(saved.pendingWitchNight),
      victims = packVictims(actions);
    if (
      pending.attackedPlayerId !== (victims.length === 1 ? victims[0] : null) ||
      (pending.attackedPlayerIds === undefined
        ? victims.length > 1
        : !Array.isArray(pending.attackedPlayerIds) ||
          JSON.stringify(pending.attackedPlayerIds) !== JSON.stringify(victims))
    )
      invalid();
  }
}
