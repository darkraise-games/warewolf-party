import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  ROLE_CATALOG,
  sessionCommandSchema,
  type NightAction,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { sessionHasRole, nightActionForRole } from './SessionComposition';
import { observedSeerTeam } from './SessionInvestigations';

export interface AlphaChoice {
  playerId: string;
  round: number;
  phaseRevision: number;
  targetId: string | null;
  targetRole: Role | null;
  outcome: 'converted' | 'blocked' | 'skipped' | null;
  defenderAction?: NightAction | null;
  sourceAction?: NightAction | null;
}

export function assignedRole(saved: SessionSavedState, playerId: string): Role | null {
  return initialRole(saved, playerId);
}
export function alphaAvailable(saved: SessionSavedState): boolean {
  return !(saved.alphaChoices ?? []).some((choice) => choice.targetId !== null);
}
export function alphaConversion(saved: SessionSavedState): AlphaChoice | undefined {
  return saved.alphaChoices?.find((choice) => choice.outcome === 'converted');
}
export function resolveAlphaConversion(
  targetId: string | null,
  shieldedIds: ReadonlySet<string>,
): 'converted' | 'blocked' | 'skipped' {
  return targetId === null ? 'skipped' : shieldedIds.has(targetId) ? 'blocked' : 'converted';
}

export function validateAlphaState(saved: SessionSavedState): void {
  const invalid: () => never = () => {
    throw new Error('Invalid saved Alpha conversion or assignments');
  };
  const choices = saved.alphaChoices ?? [];
  const results = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'conversion')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  const notices = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'converted' && result.source !== 'cursed')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  const receipts = saved.receipts.filter((entry) => entry.command.type === 'alpha-convert');
  const started = sessionHasRole(saved, Role.ALPHA_WEREWOLF) && saved.game.round > 0;
  if (!started) {
    if (
      saved.assignedRoles !== undefined ||
      saved.alphaChoices !== undefined ||
      results.length ||
      notices.length ||
      receipts.length
    )
      invalid();
    return;
  }
  if (!Array.isArray(saved.assignedRoles) || !Array.isArray(saved.alphaChoices)) invalid();
  const assignments = saved.assignedRoles;
  if (
    assignments.length !== saved.game.players.length ||
    new Set(assignments.map((entry) => entry.playerId)).size !== assignments.length ||
    assignments.some((entry) => !saved.game.players.some((player) => player.id === entry.playerId))
  )
    invalid();
  const expected = saved.game.config.roles.filter((entry) => entry.count > 0);
  for (const entry of expected)
    if (
      assignments.filter((assignment) => assignment.role === entry.role).length !== entry.count ||
      saved.game.config.roles
        .filter((config) => config.role === entry.role)
        .reduce((n, config) => n + config.count, 0) !== entry.count
    )
      invalid();
  if (assignments.some((entry) => !expected.some((config) => config.role === entry.role)))
    invalid();
  const alpha = requireValue(assignments.find((entry) => entry.role === Role.ALPHA_WEREWOLF));
  if (
    choices.filter((choice) => choice.targetId !== null).length > 1 ||
    new Set(choices.map((choice) => choice.round)).size !== choices.length ||
    (saved.receipts.length < 2048 && choices.length !== receipts.length)
  )
    invalid();
  for (const choice of choices) {
    const actor = saved.game.players.find((player) => player.id === choice.playerId),
      target = saved.game.players.find((player) => player.id === choice.targetId);
    const cancelled =
      choice.round === saved.game.round &&
      saved.game.status === GameStatus.ABANDONED &&
      choice.outcome === null &&
      [1, 2].includes(saved.phaseRevision - choice.phaseRevision);
    const pending =
      choice.round === saved.game.round &&
      ([GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase) || cancelled);
    if (
      choice.playerId !== alpha.playerId ||
      !actor ||
      !Number.isSafeInteger(choice.round) ||
      choice.round < 1 ||
      choice.round > saved.game.round ||
      !Number.isSafeInteger(choice.phaseRevision) ||
      choice.phaseRevision < 1 ||
      choice.phaseRevision > saved.phaseRevision ||
      (choice.targetId === null
        ? choice.targetRole !== null
        : !target ||
          target.id === alpha.playerId ||
          choice.targetRole !== assignedRole(saved, target.id) ||
          ROLE_CATALOG.find((entry) => entry.role === choice.targetRole)?.team !== Team.VILLAGE) ||
      (pending
        ? choice.outcome !== null ||
          !actor.isAlive ||
          (target && !target.isAlive) ||
          choice.defenderAction !== undefined ||
          choice.sourceAction !== undefined ||
          (!cancelled &&
            choice.phaseRevision !==
              saved.phaseRevision - (saved.game.phase === GamePhase.WITCH_ACTION ? 1 : 0))
        : !['converted', 'blocked', 'skipped'].some((candidate) => candidate === choice.outcome))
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
        parsed.data.type !== 'alpha-convert' ||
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
      const source = choice.sourceAction;
      if (choice.targetId === null ? source !== undefined : source === undefined) invalid();
      if (
        source &&
        (nightActionForRole(choice.targetRole) === null ||
          source.actorId !== choice.targetId ||
          source.type !== nightActionForRole(choice.targetRole) ||
          source.secondaryTargetId !== undefined ||
          (source.targetId !== null &&
            (source.targetId === source.actorId ||
              !saved.game.players.some((player) => player.id === source.targetId))))
      )
        invalid();
      const sourceReceipt = saved.receipts.find(
        (entry) =>
          entry.playerId === choice.targetId &&
          entry.command.type === 'night-action' &&
          entry.command.phaseRevision === choice.phaseRevision,
      );
      if (sourceReceipt) {
        const parsed = sessionCommandSchema.safeParse(sourceReceipt.command);
        if (
          !source ||
          !parsed.success ||
          parsed.data.type !== 'night-action' ||
          parsed.data.matchId !== saved.game.id ||
          parsed.data.actionType !== source.type ||
          parsed.data.targetId !== source.targetId
        )
          invalid();
      } else if (source && saved.receipts.length < 2048) invalid();
      if (choice.outcome === 'converted' && choice.targetRole === Role.SEER) {
        const findings =
          saved.privateResults
            .find((entry) => entry.playerId === choice.targetId)
            ?.results.filter(
              (result) => result.type === 'investigation' && result.round === choice.round,
            ) ?? [];
        if (
          source?.targetId
            ? findings.length !== 1 ||
              findings[0]?.type !== 'investigation' ||
              findings[0].targetId !== source.targetId
            : findings.length !== 0
        )
          invalid();
      }
      const shield = choice.defenderAction;
      if (
        choice.targetId === null
          ? choice.outcome !== 'skipped' || shield !== undefined
          : choice.outcome !== (shield ? 'blocked' : 'converted') || shield === undefined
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
          (!proof && saved.receipts.length < 2048)
        )
          invalid();
        if (proof) {
          const parsed = sessionCommandSchema.safeParse(proof.command);
          if (
            !parsed.success ||
            parsed.data.type !== 'night-action' ||
            parsed.data.matchId !== saved.game.id ||
            parsed.data.actionType !== shield.type ||
            parsed.data.targetId !== shield.targetId
          )
            invalid();
        }
      }
    }
  }
  if (results.length !== choices.filter((choice) => choice.outcome !== null).length) invalid();
  const conversion = alphaConversion(saved);
  for (const player of saved.game.players) {
    const initial = assignedRole(saved, player.id);
    if (
      player.role !==
      (conversion?.targetId === player.id ||
      saved.cursedConversions?.some((proof) => proof.playerId === player.id)
        ? Role.WEREWOLF
        : initial)
    )
      invalid();
  }
  if (
    conversion
      ? notices.length !== 1 ||
        requireValue(notices[0]).playerId !== conversion.targetId ||
        requireValue(notices[0]).result.round !== conversion.round
      : notices.length !== 0
  )
    invalid();
  for (const entry of saved.privateResults) {
    const actorRole = assignedRole(saved, entry.playerId);
    const seen = new Set<number>();
    for (const result of entry.results) {
      if (result.type === 'investigation') {
        const target = saved.game.players.find((player) => player.id === result.targetId);
        if (
          actorRole !== Role.SEER ||
          !Number.isSafeInteger(result.round) ||
          result.round < 1 ||
          result.round > saved.game.round ||
          !target ||
          target.id === entry.playerId ||
          seen.has(result.round) ||
          (conversion?.targetId === entry.playerId && result.round > conversion.round) ||
          (result.team !== null &&
            result.team !== observedSeerTeam(saved, result.targetId, result.round))
        )
          invalid();
        seen.add(result.round);
      }
      if (
        result.type === 'potion' &&
        (actorRole !== Role.WITCH ||
          (conversion?.targetId === entry.playerId && result.round > conversion.round))
      )
        invalid();
      if (
        result.type === 'attack' &&
        conversion?.targetId === entry.playerId &&
        result.round <= conversion.round
      )
        invalid();
    }
  }
  if (conversion)
    for (const receipt of saved.receipts.filter(
      (entry) => entry.playerId === conversion.targetId,
    )) {
      const command = receipt.command;
      if (command.type === 'witch-action' && command.phaseRevision > conversion.phaseRevision + 1)
        invalid();
      if (
        command.type === 'night-action' &&
        ((command.actionType === NightActionType.WEREWOLF_KILL &&
          command.phaseRevision <= conversion.phaseRevision + 1) ||
          (command.actionType !== NightActionType.WEREWOLF_KILL &&
            command.phaseRevision > conversion.phaseRevision))
      )
        invalid();
    }
  if (![GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase)) return;
  const frozen = saved.game.phase === GamePhase.WITCH_ACTION;
  const actions = frozen ? requireValue(saved.pendingWitchNight).actions : saved.actions;
  const revision = saved.phaseRevision - (frozen ? 1 : 0);
  const checks = actions.filter((action) => action.type === NightActionType.SEER_INVESTIGATE);
  const checksReceipts = saved.receipts.filter(
    (entry) =>
      entry.command.type === 'night-action' &&
      entry.command.actionType === NightActionType.SEER_INVESTIGATE &&
      entry.command.phaseRevision === revision,
  );
  if (checks.length !== checksReceipts.length || checks.length > 1) invalid();
  for (const action of checks) {
    const actor = saved.game.players.find((player) => player.id === action.actorId),
      target = saved.game.players.find((player) => player.id === action.targetId);
    const receipt = checksReceipts.find((entry) => entry.playerId === action.actorId);
    if (
      !actor?.isAlive ||
      actor.role !== Role.SEER ||
      (action.targetId !== null && (!target?.isAlive || target.id === actor.id)) ||
      !receipt
    )
      invalid();
    const parsed = sessionCommandSchema.safeParse(receipt.command);
    if (
      !parsed.success ||
      parsed.data.type !== 'night-action' ||
      parsed.data.matchId !== saved.game.id ||
      parsed.data.targetId !== action.targetId
    )
      invalid();
  }
  for (const action of actions)
    if (
      action.type !==
      nightActionForRole(
        saved.game.players.find((player) => player.id === action.actorId)?.role ?? null,
      )
    )
      invalid();
  if (frozen && requireValue(saved.pendingWitchNight).decision) {
    const witch = saved.game.players.find((player) => player.id === saved.witchPotions?.playerId);
    if (witch?.role !== Role.WITCH) invalid();
  }
}
