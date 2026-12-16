import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  WinCondition,
  isWolfNature,
  sessionCommandSchema,
  type NightAction,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { sessionHasRole } from './SessionComposition';

export interface WhiteChoice {
  playerId: string;
  round: number;
  phaseRevision: number;
  targetId: string | null;
  outcome: 'killed' | 'blocked' | 'skipped' | null;
  defenderAction?: NightAction | null;
}
export function whiteTargets(saved: SessionSavedState, actorId: string): string[] {
  if (
    saved.game.round % 2 !== 0 ||
    !saved.game.players.some((p) => p.id === actorId && p.role === Role.WHITE_WEREWOLF && p.isAlive)
  )
    return [];
  return saved.game.players
    .filter((p) => p.isAlive && p.id !== actorId && isWolfNature(p.role))
    .map((p) => p.id);
}
export function resolveWhiteKill(
  targetId: string | null,
  shieldedIds: ReadonlySet<string>,
): 'killed' | 'blocked' | 'skipped' {
  return targetId === null ? 'skipped' : shieldedIds.has(targetId) ? 'blocked' : 'killed';
}
export function validateWhiteState(saved: SessionSavedState): void {
  const invalid: () => never = () => {
    throw new Error('Invalid saved White objective or betrayal');
  };
  const choices = saved.whiteChoices ?? [];
  const receipts = saved.receipts.filter((entry) => entry.command.type === 'white-kill');
  const results = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'betrayal')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  if (!sessionHasRole(saved, Role.WHITE_WEREWOLF) || saved.game.round === 0) {
    if (
      saved.whiteObjective !== undefined ||
      saved.whiteChoices !== undefined ||
      receipts.length ||
      results.length
    )
      invalid();
    return;
  }
  const actors = saved.game.players.filter((player) => player.role === Role.WHITE_WEREWOLF),
    actor = actors[0];
  if (
    actors.length !== 1 ||
    !Array.isArray(saved.whiteChoices) ||
    saved.whiteObjective?.objective !== 'last-survivor' ||
    saved.whiteObjective.playerId !== requireValue(actor).id
  )
    invalid();
  for (const config of saved.game.config.roles)
    if (
      saved.game.players.filter((p) => initialRole(saved, p.id) === config.role).length !==
        config.count ||
      saved.game.config.roles
        .filter((r) => r.role === config.role)
        .reduce((n, r) => n + r.count, 0) !== config.count
    )
      invalid();
  if (
    new Set(choices.map((choice) => choice.round)).size !== choices.length ||
    (saved.receipts.length < 2048 && choices.length !== receipts.length)
  )
    invalid();
  for (const choice of choices) {
    const target = saved.game.players.find((p) => p.id === choice.targetId);
    const cancelled =
      choice.round === saved.game.round &&
      saved.game.status === GameStatus.ABANDONED &&
      choice.outcome === null &&
      [1, 2].includes(saved.phaseRevision - choice.phaseRevision);
    const pending =
      choice.round === saved.game.round &&
      ([GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase) || cancelled);
    if (
      choice.playerId !== requireValue(actor).id ||
      !Number.isSafeInteger(choice.round) ||
      choice.round < 2 ||
      choice.round % 2 !== 0 ||
      choice.round > saved.game.round ||
      !Number.isSafeInteger(choice.phaseRevision) ||
      choice.phaseRevision < 1 ||
      choice.phaseRevision > saved.phaseRevision ||
      (choice.targetId !== null &&
        (!target || target.id === requireValue(actor).id || !isWolfNature(target.role))) ||
      (pending
        ? choice.outcome !== null ||
          !requireValue(actor).isAlive ||
          (target && !target.isAlive) ||
          choice.defenderAction !== undefined ||
          (!cancelled &&
            choice.phaseRevision !==
              saved.phaseRevision - (saved.game.phase === GamePhase.WITCH_ACTION ? 1 : 0))
        : !['killed', 'blocked', 'skipped'].some((candidate) => candidate === choice.outcome))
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
        parsed.data.type !== 'white-kill' ||
        parsed.data.matchId !== saved.game.id ||
        parsed.data.targetId !== choice.targetId
      )
        invalid();
    }
    const outcomes = results.filter(
      (entry) => entry.playerId === choice.playerId && entry.result.round === choice.round,
    );
    if (
      pending
        ? outcomes.length !== 0
        : outcomes.length !== 1 ||
          requireValue(outcomes[0]).result.targetId !== choice.targetId ||
          requireValue(outcomes[0]).result.outcome !== choice.outcome
    )
      invalid();
    if (!pending) {
      const shield = choice.defenderAction;
      if (
        choice.targetId === null
          ? choice.outcome !== 'skipped' || shield !== undefined
          : choice.outcome !== (shield ? 'blocked' : 'killed') ||
            shield === undefined ||
            (choice.outcome === 'killed' && requireValue(target).isAlive)
      )
        invalid();
      if (shield) {
        const proof = saved.receipts.find(
          (entry) =>
            entry.playerId === shield.actorId &&
            entry.command.phaseRevision === choice.phaseRevision &&
            entry.command.type === 'night-action',
        );
        if (
          initialRole(saved, shield.actorId) !== Role.DEFENDER ||
          shield.type !== NightActionType.DEFENDER_PROTECT ||
          shield.targetId !== choice.targetId ||
          (!proof && saved.receipts.length < 2048)
        )
          invalid();
        if (proof) {
          const parsed = sessionCommandSchema.safeParse(proof.command);
          if (
            !parsed.success ||
            parsed.data.type !== 'night-action' ||
            parsed.data.actionType !== shield.type ||
            parsed.data.targetId !== shield.targetId ||
            parsed.data.matchId !== saved.game.id
          )
            invalid();
        }
      }
    }
  }
  if (results.length !== choices.filter((choice) => choice.outcome !== null).length) invalid();
  const alive = saved.game.players.filter((p) => p.isAlive),
    winner = saved.winResult;
  if (
    winner &&
    winner.condition !==
      (winner.winningTeam === Team.WHITE_WEREWOLF
        ? WinCondition.WHITE_WEREWOLF_WIN
        : winner.winningTeam === Team.WEREWOLF
          ? WinCondition.WEREWOLF_WIN
          : winner.winningTeam === Team.VILLAGE
            ? WinCondition.VILLAGE_WIN
            : null)
  )
    invalid();
  if (
    winner &&
    (winner.winningTeam === Team.WHITE_WEREWOLF
      ? alive.length !== 1 ||
        requireValue(alive[0]).id !== requireValue(actor).id ||
        winner.winnerIds.length !== 1 ||
        winner.winnerIds[0] !== requireValue(actor).id
      : winner.winningTeam === Team.WEREWOLF
        ? requireValue(actor).isAlive
        : winner.winningTeam === Team.VILLAGE && alive.some((p) => isWolfNature(p.role)))
  )
    invalid();
}
