import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  sessionCommandSchema,
  type NightAction,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { sessionHasRole } from './SessionComposition';

export interface BeautyChoice {
  playerId: string;
  round: number;
  phaseRevision: number;
  targetId: string | null;
  outcome: 'linked' | 'blocked' | 'skipped' | null;
  defenderAction?: NightAction | null;
}
export function resolveBeautyCharm(
  targetId: string | null,
  shieldedIds: ReadonlySet<string>,
): 'linked' | 'blocked' | 'skipped' {
  return targetId === null ? 'skipped' : shieldedIds.has(targetId) ? 'blocked' : 'linked';
}

export function beautyAvailable(saved: SessionSavedState): boolean {
  return !(saved.beautyChoices ?? []).some((choice) => choice.targetId !== null);
}

export function beautyLink(saved: SessionSavedState): string | null {
  return saved.beautyChoices?.find((choice) => choice.outcome === 'linked')?.targetId ?? null;
}

export function validateBeautyState(saved: SessionSavedState): void {
  const invalid: () => never = () => {
    throw new Error('Invalid saved Beauty charm');
  };
  const actors = saved.game.players.filter((player) => player.role === Role.BEAUTY_WEREWOLF);
  const choices = saved.beautyChoices ?? [];
  const results = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'charm')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  const receipts = saved.receipts.filter((entry) => entry.command.type === 'beauty-charm');
  if (
    saved.game.round > 0 &&
    sessionHasRole(saved, Role.BEAUTY_WEREWOLF) &&
    (actors.length !== 1 ||
      !Array.isArray(saved.beautyChoices) ||
      saved.game.players.filter((player) => player.role === Role.BEAUTY_WEREWOLF).length !== 1)
  )
    invalid();
  if (!actors.length && (choices.length || results.length || receipts.length)) invalid();
  if (
    choices.filter((choice) => choice.targetId !== null).length > 1 ||
    new Set(choices.map((choice) => choice.round)).size !== choices.length
  )
    invalid();
  if (saved.receipts.length < 2048 && choices.length !== receipts.length) invalid();
  for (const choice of choices) {
    const actor = actors[0];
    const target = saved.game.players.find((player) => player.id === choice.targetId);
    const cancelledPending =
      choice.round === saved.game.round &&
      saved.game.status === GameStatus.ABANDONED &&
      choice.outcome === null &&
      [1, 2].includes(saved.phaseRevision - choice.phaseRevision);
    const currentPending =
      choice.round === saved.game.round &&
      ([GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase) || cancelledPending);
    if (
      !actor ||
      choice.playerId !== actor.id ||
      !Number.isSafeInteger(choice.round) ||
      choice.round < 1 ||
      choice.round > saved.game.round ||
      !Number.isSafeInteger(choice.phaseRevision) ||
      choice.phaseRevision < 1 ||
      choice.phaseRevision > saved.phaseRevision ||
      (choice.targetId !== null && (!target || target.id === actor.id)) ||
      (currentPending
        ? choice.outcome !== null ||
          !actor.isAlive ||
          (target && !target.isAlive) ||
          (!cancelledPending &&
            choice.phaseRevision !==
              saved.phaseRevision - (saved.game.phase === GamePhase.WITCH_ACTION ? 1 : 0)) ||
          choice.defenderAction !== undefined
        : !['linked', 'blocked', 'skipped'].some((candidate) => candidate === choice.outcome))
    )
      invalid();
    const receipt = receipts.find(
      (entry) =>
        entry.playerId === choice.playerId && entry.command.phaseRevision === choice.phaseRevision,
    );
    if (!receipt && saved.receipts.length < 2048) invalid();
    if (receipt) {
      const parsed = sessionCommandSchema.safeParse(receipt.command);
      if (
        !parsed.success ||
        parsed.data.type !== 'beauty-charm' ||
        parsed.data.matchId !== saved.game.id ||
        parsed.data.targetId !== choice.targetId
      )
        invalid();
    }
    const outcomes = results.filter(
      (entry) => entry.playerId === choice.playerId && entry.result.round === choice.round,
    );
    if (
      currentPending
        ? outcomes.length !== 0
        : outcomes.length !== 1 ||
          requireValue(outcomes[0]).result.targetId !== choice.targetId ||
          requireValue(outcomes[0]).result.outcome !== choice.outcome
    )
      invalid();
    if (!currentPending) {
      const shield = choice.defenderAction;
      if (
        choice.targetId === null
          ? choice.outcome !== 'skipped' || shield !== undefined
          : choice.outcome !== (shield ? 'blocked' : 'linked') || shield === undefined
      )
        invalid();
      if (shield) {
        const defender = saved.game.players.find((player) => player.id === shield.actorId);
        const proof = saved.receipts.find(
          (entry) =>
            entry.playerId === shield.actorId &&
            entry.command.phaseRevision === choice.phaseRevision &&
            entry.command.type === 'night-action',
        );
        if (
          !defender ||
          initialRole(saved, defender.id) !== Role.DEFENDER ||
          shield.type !== NightActionType.DEFENDER_PROTECT ||
          shield.targetId !== choice.targetId ||
          (!proof && saved.receipts.length < 2048) ||
          (proof &&
            (proof.command.type !== 'night-action' ||
              proof.command.actionType !== shield.type ||
              proof.command.targetId !== shield.targetId))
        )
          invalid();
      }
      if (choice.outcome === 'linked' && !actor.isAlive && requireValue(target).isAlive) invalid();
    }
  }
  if (results.length !== choices.filter((choice) => choice.outcome !== null).length) invalid();
}
