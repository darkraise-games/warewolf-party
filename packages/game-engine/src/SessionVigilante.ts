import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  isWolfNature,
  requireValue,
} from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';
import { initialRole } from './SessionCompatibility';

export interface VigilanteChoice {
  playerId: string;
  round: number;
  phaseRevision: number;
  targetId: string | null;
  outcome: 'killed' | 'blocked' | 'skipped' | null;
  recoil?: boolean;
}
export const vigilanteAvailable = (saved: SessionSavedState): boolean =>
  !(saved.vigilanteChoices ?? []).some((choice) => choice.targetId !== null);
export function validateVigilanteState(saved: SessionSavedState): void {
  const invalid = (): never => {
    throw new Error('Invalid saved Vigilante charge or shot');
  };
  const choices = saved.vigilanteChoices ?? [],
    receipts = saved.receipts.filter((r) => r.command.type === 'vigilante-shot');
  const results = saved.privateResults.flatMap((entry) =>
    entry.results
      .filter((r) => r.type === 'vigilante-shot')
      .map((result) => ({ playerId: entry.playerId, result })),
  );
  if (
    !Array.isArray(choices) ||
    new Set(choices.map((c) => c.round)).size !== choices.length ||
    choices.filter((c) => c.targetId !== null).length > 1 ||
    (saved.receipts.length < 2048 && receipts.length !== choices.length) ||
    results.length !== choices.filter((c) => c.outcome !== null).length
  )
    invalid();
  for (const choice of choices) {
    const actor = saved.game.players.find((p) => p.id === choice.playerId),
      target = saved.game.players.find((p) => p.id === choice.targetId);
    const conversion = saved.alphaChoices?.find(
      (c) => c.targetId === choice.playerId && c.outcome === 'converted',
    );
    if (
      !actor ||
      initialRole(saved, actor.id) !== Role.VIGILANTE ||
      !Number.isSafeInteger(choice.round) ||
      choice.round < 1 ||
      choice.round > saved.game.round ||
      !Number.isSafeInteger(choice.phaseRevision) ||
      choice.phaseRevision < 1 ||
      choice.phaseRevision > saved.phaseRevision ||
      (choice.targetId !== null && (!target || target.id === actor.id)) ||
      (conversion && conversion.round < choice.round) ||
      (saved.elderExecution && saved.elderExecution.round < choice.round)
    )
      invalid();
    const receipt = receipts.find(
      (r) => r.playerId === choice.playerId && r.command.phaseRevision === choice.phaseRevision,
    )?.command;
    if (!receipt) {
      if (saved.receipts.length < 2048) invalid();
    } else if (receipt.type !== 'vigilante-shot' || receipt.targetId !== choice.targetId) invalid();
    const pending =
      choice.round === saved.game.round &&
      ([GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase) ||
        saved.game.status === GameStatus.ABANDONED) &&
      choice.outcome === null;
    const findings = results.filter(
      (r) => r.playerId === choice.playerId && r.result.round === choice.round,
    );
    if (pending) {
      if (choice.recoil !== undefined || findings.length) invalid();
      continue;
    }
    const shield = saved.receipts.some(
      (r) =>
        r.command.phaseRevision === choice.phaseRevision &&
        r.command.type === 'night-action' &&
        r.command.actionType === NightActionType.DEFENDER_PROTECT &&
        r.command.targetId === choice.targetId,
    );
    const converted =
      saved.alphaChoices?.some(
        (c) =>
          c.targetId === choice.targetId && c.outcome === 'converted' && c.round <= choice.round,
      ) ||
      saved.cursedConversions?.some(
        (c) => c.playerId === choice.targetId && c.round <= choice.round,
      );
    const outcome = choice.targetId === null ? 'skipped' : shield ? 'blocked' : 'killed';
    const recoil =
      outcome === 'killed' &&
      !converted &&
      !isWolfNature(initialRole(saved, requireValue(choice.targetId)));
    if (
      !['killed', 'blocked', 'skipped'].some((candidate) => candidate === choice.outcome) ||
      (saved.receipts.length < 2048 && choice.outcome !== outcome) ||
      choice.recoil !== recoil ||
      (choice.outcome === 'killed' && requireValue(target).isAlive) ||
      (recoil && requireValue(actor).isAlive) ||
      findings.length !== 1 ||
      requireValue(findings[0]).result.type !== 'vigilante-shot' ||
      requireValue(findings[0]).result.targetId !== choice.targetId ||
      requireValue(findings[0]).result.outcome !== choice.outcome ||
      requireValue(findings[0]).result.recoil !== choice.recoil
    )
      invalid();
  }
}
