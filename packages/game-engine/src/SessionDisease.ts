import {
  NightActionType,
  Role,
  sessionCommandSchema,
  WitchDecisionSchema,
  type NightAction,
  type WitchDecision,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { packVictims } from './SessionPack';

export interface DiseaseTrigger {
  playerId: string;
  round: number;
  phaseRevision: number;
  usedRound: number | null;
  actions: NightAction[];
  decision: WitchDecision | null;
}
export function validateDiseaseState(saved: SessionSavedState): void {
  const invalid = (): never => {
    throw new Error('Invalid saved disease causality or suppression');
  };
  const proof = saved.diseaseTrigger;
  const notices = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'disease-triggered')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  if (!proof) {
    if (notices.length) invalid();
    return;
  }
  const owner = saved.game.players.find((player) => player.id === proof.playerId);
  if (
    !owner ||
    owner.isAlive ||
    owner.role !== Role.DISEASED_VILLAGER ||
    initialRole(saved, owner.id) !== Role.DISEASED_VILLAGER ||
    !Number.isSafeInteger(proof.round) ||
    proof.round < 1 ||
    proof.round > saved.game.round ||
    !Number.isSafeInteger(proof.phaseRevision) ||
    proof.phaseRevision < 1 ||
    proof.phaseRevision >= saved.phaseRevision ||
    (saved.elderExecution && saved.elderExecution.round < proof.round) ||
    proof.usedRound !== (saved.game.round > proof.round ? proof.round + 1 : null) ||
    !Array.isArray(proof.actions) ||
    proof.actions.length > 12 ||
    new Set(proof.actions.map((action) => action.actorId)).size !== proof.actions.length ||
    !packVictims(proof.actions).includes(owner.id)
  )
    invalid();
  if (
    notices.length !== 1 ||
    requireValue(notices[0]).playerId !== requireValue(owner).id ||
    requireValue(notices[0]).result.round !== proof.round ||
    requireValue(notices[0]).result.type !== 'disease-triggered' ||
    requireValue(notices[0]).result.phaseRevision !== proof.phaseRevision
  )
    invalid();
  if (
    proof.actions.some(
      (action) =>
        [
          NightActionType.DOCTOR_PROTECT,
          NightActionType.GUARD_PROTECT,
          NightActionType.DEFENDER_PROTECT,
        ].includes(action.type) && action.targetId === requireValue(owner).id,
    )
  )
    invalid();
  if (proof.decision !== null && !WitchDecisionSchema.safeParse(proof.decision).success) invalid();
  if (
    proof.decision?.potion === 'heal' &&
    (proof.decision.targetId ?? packVictims(proof.actions)[0]) === requireValue(owner).id
  )
    invalid();
  const nightReceipts = saved.receipts.filter(
    (entry) =>
      entry.command.phaseRevision === proof.phaseRevision &&
      ['night-action', 'pack-attack'].includes(entry.command.type),
  );
  if (saved.receipts.length < 2048 && nightReceipts.length !== proof.actions.length) invalid();
  const packFindings = saved.privateResults.flatMap((entry) =>
    entry.results.filter((result) => result.type === 'attack' && result.round === proof.round),
  );
  if (
    !packFindings.some(
      (result) =>
        result.type === 'attack' &&
        (result.killedPlayerIds?.includes(requireValue(owner).id) ||
          (result.targetId === requireValue(owner).id && result.killed)),
    )
  )
    invalid();
  for (const action of proof.actions) {
    if (!saved.game.players.some((player) => player.id === action.actorId)) invalid();
    const receipt = saved.receipts.find(
      (entry) =>
        entry.playerId === action.actorId &&
        entry.command.phaseRevision === proof.phaseRevision &&
        ['night-action', 'pack-attack'].includes(entry.command.type),
    );
    if (!receipt) {
      if (saved.receipts.length < 2048) invalid();
      continue;
    }
    const parsed = sessionCommandSchema.safeParse(receipt.command);
    if (!parsed.success) invalid();
    const command = requireValue(parsed.data);
    if (
      command.type === 'night-action'
        ? command.actionType !== action.type ||
          command.targetId !== action.targetId ||
          action.secondaryTargetId !== undefined
        : command.type !== 'pack-attack' ||
          action.type !== NightActionType.WEREWOLF_KILL ||
          command.targetIds[0] !== action.targetId ||
          command.targetIds[1] !== action.secondaryTargetId
    )
      invalid();
  }
  if (proof.decision) {
    const receipt = saved.receipts.find(
      (entry) =>
        entry.command.type === 'witch-action' &&
        entry.command.phaseRevision === proof.phaseRevision + 1,
    );
    if (!receipt && saved.receipts.length < 2048) invalid();
    if (
      receipt?.command.type === 'witch-action' &&
      (receipt.command.potion !== proof.decision.potion ||
        (receipt.command.potion !== 'skip' &&
          proof.decision.potion !== 'skip' &&
          receipt.command.targetId !== proof.decision.targetId))
    )
      invalid();
  }
}
