import { VoteResult } from './enums';
import { requireValue } from './required';
import { roleLabel } from './roleCatalog';
import type { MatchTimelineEntry } from './timeline';
export function describeTimelineEntry(
  entry: MatchTimelineEntry,
  name: (id: string) => string,
): string {
  const actor = entry.actorId ? name(entry.actorId) : 'The party';
  switch (entry.kind) {
    case 'phase':
      return `Phase changed to ${entry.outcome.phase.replaceAll('_', ' ').toLowerCase()}.`;
    case 'announcement':
      return entry.outcome.message;
    case 'pacing':
      if (entry.outcome.operation === 'advance-discussion')
        return `${actor} advanced discussion to voting.`;
      return `${actor} ${entry.outcome.paused ? 'paused' : 'resumed'} the match with ${Math.ceil(entry.outcome.remainingMs / 1000)} seconds remaining.`;
    case 'assignments':
      return entry.outcome.assignments
        .map((assignment) => `${name(assignment.playerId)}: ${roleLabel(assignment.role)}`)
        .join('; ');
    case 'death':
      return `${name(requireValue(requireValue(entry.targetIds)[0]))} died. Primary cause: ${requireValue(entry.outcome.causes[0]).type}${
        entry.outcome.causes.length > 1
          ? `; additional causes: ${entry.outcome.causes
              .slice(1)
              .map((cause) => cause.type)
              .join(', ')}`
          : ''
      }.`;
    case 'suppression':
      return entry.outcome.ability === 'village'
        ? 'Village special abilities were disabled.'
        : 'The collective pack attack was unavailable this night.';
    case 'victory':
      return entry.outcome.reason;
    case 'vote': {
      const outcome = entry.outcome;
      const summary = outcome.result === VoteResult.ELIMINATED && outcome.eliminatedId
        ? `${name(outcome.eliminatedId)} was eliminated`
        : outcome.result === VoteResult.IDIOT_REVEALED && outcome.revealedPlayerId
          ? `${name(outcome.revealedPlayerId)} was revealed as Idiot and survived`
          : outcome.result.replaceAll('_', ' ').toLowerCase().replace(/^./, letter => letter.toUpperCase());
      const tally = outcome.tally.map(vote => `${name(vote.playerId)}: ${vote.voteCount} ${vote.voteCount === 1 ? 'vote' : 'votes'}`).join('; ');
      return `${summary}.${tally ? ` ${tally}` : ''}`;
    }
    case 'decision': {
      const decision = entry.outcome,
        targets =
          decision.targetIds?.filter((id): id is string => id !== null) ??
          (decision.targetId ? [decision.targetId] : []);
      return `${actor} confirmed ${decision.type.replaceAll('-', ' ')}${decision.actionType ? ` (${decision.actionType.replaceAll('_', ' ').toLowerCase()})` : ''}${decision.potion ? `: ${decision.potion}` : ''}${decision.peek !== undefined ? (decision.peek ? ': peek' : ': skip') : ''}${targets.length ? `: ${targets.map(name).join(' and ')}` : decision.peek === undefined && !decision.potion ? ': skip or abstain' : ''}.`;
    }
    case 'finding': {
      const finding = entry.outcome;
      switch (finding.type) {
        case 'investigation':
          return `${actor} checked ${name(finding.targetId)}: ${finding.team ?? 'unavailable'}.`;
        case 'pair-investigation':
          return `${actor} compared ${finding.targetIds?.map(name).join(' and ') ?? 'no pair'}: ${finding.result}.`;
        case 'peek':
          return `${actor} survived a peek: ${finding.playerIds.map(name).join(', ')} were sampled pack members.`;
        case 'lookout-exposure':
          return `${actor} learned ${name(finding.playerId)} was exposed as Lookout.`;
        case 'converted':
          return `${actor} became Werewolf through ${finding.source === 'cursed' ? 'the curse' : 'Alpha conversion'}.`;
        case 'conversion':
        case 'charm':
        case 'betrayal':
          return `${actor}: ${finding.type} ${finding.outcome}${finding.targetId ? ` for ${name(finding.targetId)}` : ''}.`;
        case 'vigilante-shot':
          return `${actor}: shot ${finding.outcome}${finding.targetId ? ` for ${name(finding.targetId)}` : ''}${finding.recoil ? '; recoil killed the shooter' : ''}.`;
        case 'protection':
          return `${actor}: protection ${finding.saved ? 'prevented damage' : 'did not prevent damage'}${finding.targetId ? ` for ${name(finding.targetId)}` : ''}.`;
        case 'attack':
          return `${actor}: collective attack ${finding.killed ? 'caused effective death' : 'caused no effective death'}.`;
        case 'potion':
          return `${actor}: ${finding.potion}${finding.targetId ? ` for ${name(finding.targetId)}` : ''}${finding.saved ? '; healed pack damage' : ''}.`;
        case 'challenge':
          return `${actor} challenged ${name(finding.targetId)}; ${finding.deadPlayerIds.map(name).join(' and ')} died.`;
        case 'disease-triggered':
          return `${actor}'s effective pack death suppressed the next collective attack.`;
        case 'wolf-cub-death':
          return `${actor}'s death scheduled the next night's pack bonus.`;
        case 'elder-survival':
          return `${actor} spent the Elder extra life and survived pack damage.`;
        case 'elder-execution':
          return `${actor}'s execution disabled village abilities.`;
        case 'idiot-reveal':
          return `${actor} survived execution as Idiot and lost voting rights.`;
      }
    }
  }
}
