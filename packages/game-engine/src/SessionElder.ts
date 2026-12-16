import {
  Role,
  Team,
  TieBreakRule,
  VoteResult,
  sessionCommandSchema,
  type NightAction,
  type VoteResolution,
  type WitchDecision,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { sessionHasRole, nightActionForRole } from './SessionComposition';
import { packVictims } from './SessionPack';

export interface ElderSurvival {
  playerId: string;
  round: number;
  phaseRevision: number;
  actions: NightAction[];
  decision: WitchDecision | null;
}
export interface ElderExecution {
  playerId: string;
  round: number;
  voteRound: number;
  phaseRevision: number;
  resolution: VoteResolution;
}

export function resolvePackDamage({
  attackedId,
  blockedIds,
  healed,
  elderId,
}: {
  attackedId: string | null;
  blockedIds: ReadonlySet<string>;
  healed: boolean;
  elderId: string | null;
}): { victimId: string | null; elderLifeUsed: boolean } {
  const prevented = attackedId === null || healed || blockedIds.has(attackedId);
  const elderLifeUsed = !prevented && attackedId === elderId;
  return { victimId: prevented || elderLifeUsed ? null : attackedId, elderLifeUsed };
}

export function packVictim(actions: NightAction[]): string | null {
  const victims = packVictims(actions);
  return victims.length === 1 ? requireValue(victims[0]) : null;
}

export function validateElderState(saved: SessionSavedState): void {
  const survival = saved.elderSurvival ?? null,
    execution = saved.elderExecution ?? null;
  const outcomes = (type: 'elder-survival' | 'elder-execution') =>
    saved.privateResults.flatMap((entry) =>
      entry.results
        .filter((result) => result.type === type)
        .map((result) => ({ playerId: entry.playerId, result })),
    );
  const invalid: () => never = () => {
    throw new Error('Invalid saved Elder state');
  };
  const validateActor = (proof: ElderSurvival | ElderExecution) => {
    const actor = saved.game.players.find((player) => player.id === proof.playerId);
    if (
      !actor ||
      initialRole(saved, actor.id) !== Role.ELDER ||
      !sessionHasRole(saved, Role.ELDER) ||
      !Number.isSafeInteger(proof.round) ||
      proof.round < 1 ||
      proof.round > saved.game.round ||
      !Number.isSafeInteger(proof.phaseRevision) ||
      proof.phaseRevision < 1 ||
      proof.phaseRevision >= saved.phaseRevision
    )
      invalid();
    return actor;
  };
  const lifeOutcomes = outcomes('elder-survival'),
    executionOutcomes = outcomes('elder-execution');
  if (!survival) {
    if (lifeOutcomes.length) invalid();
  } else {
    const actor = validateActor(survival);
    if (
      lifeOutcomes.length !== 1 ||
      requireValue(lifeOutcomes[0]).playerId !== actor.id ||
      requireValue(lifeOutcomes[0]).result.round !== survival.round ||
      !Array.isArray(survival.actions) ||
      new Set(survival.actions.map((action) => action.actorId)).size !== survival.actions.length ||
      !packVictims(survival.actions).includes(actor.id) ||
      (survival.decision !== null &&
        survival.decision.potion !== 'skip' &&
        survival.decision.potion !== 'poison')
    )
      invalid();
    for (const action of survival.actions) {
      const source = saved.game.players.find((player) => player.id === action.actorId);
      const expected = source ? nightActionForRole(initialRole(saved, source.id)) : null;
      if (
        expected === null ||
        action.type !== expected ||
        (action.targetId !== null &&
          !saved.game.players.some((player) => player.id === action.targetId))
      )
        invalid();
    }
    const receipts = saved.receipts.filter(
      (entry) =>
        entry.command.type === 'night-action' &&
        entry.command.phaseRevision === survival.phaseRevision,
    );
    if (saved.receipts.length < 2048 && receipts.length !== survival.actions.length) invalid();
    for (const receipt of receipts) {
      const parsed = sessionCommandSchema.safeParse(receipt.command);
      if (
        !parsed.success ||
        parsed.data.type !== 'night-action' ||
        parsed.data.matchId !== saved.game.id
      )
        invalid();
      const command = parsed.data;
      if (
        command.type === 'night-action' &&
        !survival.actions.some(
          (action) =>
            action.actorId === receipt.playerId &&
            action.type === command.actionType &&
            action.targetId === command.targetId,
        )
      )
        invalid();
    }
  }
  if (!execution) {
    if (executionOutcomes.length) invalid();
    return;
  }
  const actor = validateActor(execution),
    proof = execution.resolution;
  const outcome = executionOutcomes[0];
  if (
    actor.isAlive ||
    ![1, 2].includes(execution.voteRound) ||
    !proof ||
    proof.result !== VoteResult.ELIMINATED ||
    proof.eliminatedId !== actor.id ||
    !Array.isArray(proof.tally) ||
    !proof.tally.length ||
    executionOutcomes.length !== 1 ||
    outcome?.playerId !== actor.id ||
    outcome.result.round !== execution.round ||
    outcome.result.type !== 'elder-execution' ||
    outcome.result.voteRound !== execution.voteRound
  )
    invalid();
  const ids = new Set(saved.game.players.map((player) => player.id)),
    tally = proof.tally;
  if (
    new Set(tally.map((entry) => entry.playerId)).size !== tally.length ||
    tally.some(
      (entry) =>
        !ids.has(entry.playerId) ||
        !Array.isArray(entry.voters) ||
        !Number.isSafeInteger(entry.voteCount) ||
        entry.voteCount < 0 ||
        entry.voteCount !== entry.voters.length ||
        entry.voters.some((id) => !ids.has(id)),
    )
  )
    invalid();
  const voters = tally.flatMap((entry) => entry.voters);
  if (new Set(voters).size !== voters.length) invalid();
  const maximum = Math.max(...tally.map((entry) => entry.voteCount)),
    leaders = tally.filter((entry) => entry.voteCount === maximum).map((entry) => entry.playerId);
  if (
    maximum < 1 ||
    !leaders.includes(actor.id) ||
    (leaders.length > 1 &&
      (saved.game.config.tieBreakRule !== TieBreakRule.RANDOM || execution.voteRound !== 1)) ||
    (leaders.length > 1
      ? proof.tiedPlayerIds?.length !== leaders.length ||
        leaders.some((id) => !requireValue(proof.tiedPlayerIds).includes(id))
      : proof.tiedPlayerIds !== undefined)
  )
    invalid();
  for (const receipt of saved.receipts.filter(
    (entry) =>
      entry.command.type === 'vote' && entry.command.phaseRevision === execution.phaseRevision,
  )) {
    const parsed = sessionCommandSchema.safeParse(receipt.command);
    if (!parsed.success || parsed.data.type !== 'vote' || parsed.data.matchId !== saved.game.id)
      invalid();
    const command = parsed.data;
    if (
      command.type === 'vote' &&
      (command.targetId === null
        ? voters.includes(receipt.playerId)
        : !tally
            .find((entry) => entry.playerId === command.targetId)
            ?.voters.includes(receipt.playerId))
    )
      invalid();
  }
  if (
    saved.pendingHunterShot ||
    saved.pendingWitchNight?.decision ||
    [...saved.actions, ...(saved.pendingWitchNight?.actions ?? [])].some(
      (action) =>
        saved.game.players.find((player) => player.id === action.actorId)?.team === Team.VILLAGE,
    ) ||
    saved.fortuneChoices?.some((choice) => choice.round > execution.round)
  )
    invalid();
}
