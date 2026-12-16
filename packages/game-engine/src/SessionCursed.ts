import {
  NightActionType,
  Role,
  Team,
  WitchDecisionSchema,
  type NightAction,
  type WitchDecision,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { packVictims } from './SessionPack';

export interface CursedConversion {
  playerId: string;
  round: number;
  phaseRevision: number;
  actions: NightAction[];
  decision: WitchDecision | null;
}
export function validateCursedState(saved: SessionSavedState): void {
  const invalid = (): never => {
    throw new Error('Invalid saved Cursed conversion proof');
  };
  const conversions = saved.cursedConversions ?? [];
  const notices = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'converted' && result.source === 'cursed')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  if (
    !Array.isArray(conversions) ||
    conversions.length > 1 ||
    notices.length !== conversions.length
  )
    invalid();
  for (const proof of conversions) {
    const player = saved.game.players.find((p) => p.id === proof.playerId);
    if (
      !player ||
      initialRole(saved, proof.playerId) !== Role.CURSED_VILLAGER ||
      player.role !== Role.WEREWOLF ||
      player.team !== Team.WEREWOLF ||
      !Number.isSafeInteger(proof.round) ||
      proof.round < 1 ||
      proof.round > saved.game.round ||
      !Number.isSafeInteger(proof.phaseRevision) ||
      proof.phaseRevision < 1 ||
      proof.phaseRevision >= saved.phaseRevision ||
      (saved.elderExecution && saved.elderExecution.round < proof.round) ||
      saved.alphaChoices?.some(
        (choice) => choice.targetId === proof.playerId && choice.outcome === 'converted',
      ) ||
      !Array.isArray(proof.actions) ||
      proof.actions.length > 12 ||
      new Set(proof.actions.map((a) => a.actorId)).size !== proof.actions.length ||
      !packVictims(proof.actions).includes(proof.playerId)
    )
      invalid();
    if (
      proof.actions.some(
        (a) =>
          [
            NightActionType.DOCTOR_PROTECT,
            NightActionType.GUARD_PROTECT,
            NightActionType.DEFENDER_PROTECT,
          ].includes(a.type) && a.targetId === proof.playerId,
      ) ||
      (proof.decision !== null && !WitchDecisionSchema.safeParse(proof.decision).success) ||
      (proof.decision?.potion === 'heal' &&
        (proof.decision.targetId ?? packVictims(proof.actions)[0]) === proof.playerId)
    )
      invalid();
    const notice = notices.find(
      (n) => n.playerId === proof.playerId && n.result.round === proof.round,
    );
    if (!notice) invalid();
    const receipts = saved.receipts.filter(
      (r) =>
        r.command.phaseRevision === proof.phaseRevision &&
        ['night-action', 'pack-attack'].includes(r.command.type),
    );
    if (saved.receipts.length < 2048 && receipts.length !== proof.actions.length) invalid();
    for (const action of proof.actions) {
      const command = receipts.find((r) => r.playerId === action.actorId)?.command;
      if (!command) {
        if (saved.receipts.length < 2048) invalid();
        continue;
      }
      if (
        command.type === 'night-action'
          ? action.type !== command.actionType ||
            action.targetId !== command.targetId ||
            action.secondaryTargetId !== undefined
          : command.type !== 'pack-attack' ||
            action.type !== NightActionType.WEREWOLF_KILL ||
            action.targetId !== command.targetIds[0] ||
            action.secondaryTargetId !== command.targetIds[1]
      )
        invalid();
    }
    const witch = saved.receipts.find(
      (r) =>
        r.command.phaseRevision === proof.phaseRevision + 1 && r.command.type === 'witch-action',
    )?.command;
    if (
      proof.decision &&
      saved.receipts.length < 2048 &&
      (!witch ||
        witch.type !== 'witch-action' ||
        witch.potion !== proof.decision.potion ||
        (witch.potion !== 'skip' &&
          proof.decision.potion !== 'skip' &&
          witch.targetId !== proof.decision.targetId))
    )
      invalid();
  }
}
