import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  isPackRole,
  sessionCommandSchema,
  type NightAction,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';
import { sessionHasRole } from './SessionComposition';

export interface LookoutChoice {
  playerId: string;
  round: number;
  phaseRevision: number;
  peek: boolean;
  roll: number | null;
  observedPackIds: string[];
  outcome: 'survived' | 'dead' | 'skipped' | null;
  defenderAction?: NightAction | null;
}
export function lookoutExposed(choice: Pick<LookoutChoice, 'peek' | 'roll'>): boolean {
  return choice.peek && choice.roll !== null && choice.roll < 0.3;
}
export function lookoutDeath(
  choice: LookoutChoice,
  shieldedIds: ReadonlySet<string>,
): string | null {
  return lookoutExposed(choice) && !shieldedIds.has(choice.playerId) ? choice.playerId : null;
}
export function validateLookoutState(saved: SessionSavedState): void {
  const invalid: () => never = () => {
    throw new Error('Invalid saved Lookout decision or finding');
  };
  const choices = saved.lookoutChoices ?? [];
  const receipts = saved.receipts.filter((entry) => entry.command.type === 'lookout-peek');
  const results = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((result) => result.type === 'peek' || result.type === 'lookout-exposure')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  if (!sessionHasRole(saved, Role.LITTLE_GIRL) || saved.game.round === 0) {
    if (saved.lookoutChoices !== undefined || receipts.length || results.length) invalid();
    return;
  }
  const actors = saved.game.players.filter((p) => initialRole(saved, p.id) === Role.LITTLE_GIRL),
    actor = actors[0];
  if (actors.length !== 1 || !Array.isArray(saved.lookoutChoices)) invalid();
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
    new Set(choices.map((c) => c.round)).size !== choices.length ||
    (saved.receipts.length < 2048 && choices.length !== receipts.length)
  )
    invalid();
  let expectedResults = 0;
  for (const choice of choices) {
    const livingPack = saved.game.players
      .filter((p) => p.isAlive && isPackRole(p.role))
      .map((p) => p.id);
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
      typeof choice.peek !== 'boolean' ||
      !Number.isSafeInteger(choice.round) ||
      choice.round < 1 ||
      choice.round > saved.game.round ||
      !Number.isSafeInteger(choice.phaseRevision) ||
      choice.phaseRevision < 1 ||
      choice.phaseRevision > saved.phaseRevision ||
      !Array.isArray(choice.observedPackIds) ||
      new Set(choice.observedPackIds).size !== choice.observedPackIds.length ||
      (choice.peek
        ? typeof choice.roll !== 'number' ||
          !Number.isFinite(choice.roll) ||
          choice.roll < 0 ||
          choice.roll >= 1 ||
          choice.observedPackIds.length === 0 ||
          choice.observedPackIds.some(
            (id) => !saved.game.players.some((p) => p.id === id && isPackRole(p.role)),
          )
        : choice.roll !== null || choice.observedPackIds.length !== 0) ||
      (pending
        ? choice.outcome !== null ||
          !requireValue(actor).isAlive ||
          choice.defenderAction !== undefined ||
          (!cancelled &&
            choice.phaseRevision !==
              saved.phaseRevision - (saved.game.phase === GamePhase.WITCH_ACTION ? 1 : 0)) ||
          (choice.peek &&
            (choice.observedPackIds.length !== livingPack.length ||
              livingPack.some((id) => !choice.observedPackIds.includes(id))))
        : !['survived', 'dead', 'skipped'].some((candidate) => candidate === choice.outcome))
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
        parsed.data.type !== 'lookout-peek' ||
        parsed.data.peek !== choice.peek ||
        parsed.data.matchId !== saved.game.id
      )
        invalid();
    }
    const findings = results.filter((entry) => entry.result.round === choice.round);
    if (pending) {
      if (findings.length) invalid();
      continue;
    }
    if (!choice.peek) {
      if (choice.outcome !== 'skipped' || choice.defenderAction !== undefined || findings.length)
        invalid();
      continue;
    }
    if (
      choice.outcome === 'skipped' ||
      (choice.outcome === 'dead' && requireValue(actor).isAlive) ||
      (lookoutExposed(choice) && !choice.defenderAction && choice.outcome !== 'dead') ||
      (lookoutExposed(choice)
        ? choice.defenderAction === undefined
        : choice.defenderAction !== undefined)
    )
      invalid();
    const shield = choice.defenderAction;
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
        shield.targetId !== choice.playerId ||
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
    const own = findings.filter(
      (entry) => entry.playerId === choice.playerId && entry.result.type === 'peek',
    );
    if (
      choice.outcome === 'survived'
        ? own.length !== 1 ||
          own[0]?.result.type !== 'peek' ||
          JSON.stringify(own[0].result.playerIds) !== JSON.stringify(choice.observedPackIds)
        : own.length !== 0
    )
      invalid();
    const recipients = lookoutExposed(choice) ? choice.observedPackIds : [];
    const exposed = findings.filter((entry) => entry.result.type === 'lookout-exposure');
    if (
      exposed.length !== recipients.length ||
      recipients.some(
        (id) =>
          exposed.filter(
            (entry) =>
              entry.playerId === id &&
              entry.result.type === 'lookout-exposure' &&
              entry.result.playerId === choice.playerId,
          ).length !== 1,
      )
    )
      invalid();
    expectedResults += (choice.outcome === 'survived' ? 1 : 0) + recipients.length;
  }
  if (results.length !== expectedResults) invalid();
}
