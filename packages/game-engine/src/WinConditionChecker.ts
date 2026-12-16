import {
  type WinResult,
  WinCondition,
  Team,
  Role,
  WIN_PRIORITY,
  DeathCause,
  requireValue,
} from '@warewolf-party/shared';

export interface WinCheckContext {
  players: Array<{
    id: string;
    role: Role;
    team: Team;
    isAlive: boolean;
    statusEffects: Array<{ type: string; data?: Record<string, unknown> }>;
  }>;
  round?: number;
  lastDeathCause?: DeathCause;
  lastEliminatedId?: string;
  loversIds?: [string, string];
  loversObjective?: 'team' | 'last-pair';
  votingPlayerIds?: string[];
}

interface WinCheck {
  priority: number;
  check: (context: WinCheckContext) => WinResult | null;
}

export class WinConditionChecker {
  private checks: WinCheck[];

  constructor() {
    this.checks = [
      { priority: WIN_PRIORITY.FOOL, check: this.checkFoolWin.bind(this) },
      { priority: WIN_PRIORITY.TANNER, check: this.checkTannerWin.bind(this) },
      { priority: WIN_PRIORITY.LOVERS, check: this.checkLoversWin.bind(this) },
      { priority: WIN_PRIORITY.VILLAGE, check: this.checkVillageWin.bind(this) },
      { priority: WIN_PRIORITY.WEREWOLF, check: this.checkWerewolfWin.bind(this) },
      { priority: WIN_PRIORITY.WHITE_WEREWOLF, check: this.checkWhiteWerewolfWin.bind(this) },
    ].sort((a, b) => a.priority - b.priority);
  }

  check(context: WinCheckContext): WinResult | null {
    for (const { check } of this.checks) {
      const result = check(context);
      if (result) return result;
    }
    return null;
  }

  private checkFoolWin(context: WinCheckContext): WinResult | null {
    const player = context.players.find((p) => p.id === context.lastEliminatedId);
    return context.lastDeathCause === DeathCause.VOTE_ELIMINATION &&
      context.round !== undefined &&
      context.round >= 2 &&
      player?.role === Role.FOOL &&
      !player.isAlive
      ? {
          condition: WinCondition.FOOL_WIN,
          winningTeam: Team.FOOL,
          winnerIds: [player.id],
          reason: 'The primary village execution eliminated the Fool in round two or later.',
        }
      : null;
  }
  private checkTannerWin(context: WinCheckContext): WinResult | null {
    if (context.lastDeathCause === DeathCause.VOTE_ELIMINATION && context.lastEliminatedId) {
      const eliminated = context.players.find((p) => p.id === context.lastEliminatedId);
      if (eliminated?.role === Role.TANNER) {
        return {
          condition: WinCondition.TANNER_WIN,
          winningTeam: Team.TANNER,
          winnerIds: [eliminated.id],
          reason: 'The Tanner was eliminated by the village and wins!',
        };
      }
    }
    return null;
  }

  private checkLoversWin(context: WinCheckContext): WinResult | null {
    if (!context.loversIds) return null;

    const [lover1Id, lover2Id] = context.loversIds;
    const lover1 = context.players.find((p) => p.id === lover1Id);
    const lover2 = context.players.find((p) => p.id === lover2Id);

    if (!lover1 || !lover2) return null;
    if (
      (context.loversObjective ?? (lover1.team === lover2.team ? 'team' : 'last-pair')) === 'team'
    )
      return null;

    // Lovers win if they are the last two alive
    const alivePlayers = context.players.filter((p) => p.isAlive);
    if (alivePlayers.length === 2 && lover1.isAlive && lover2.isAlive) {
      return {
        condition: WinCondition.LOVERS_WIN,
        winningTeam: Team.LOVERS,
        winnerIds: [lover1Id, lover2Id],
        reason: 'The Lovers are the last ones standing and win together!',
      };
    }

    return null;
  }

  private checkVillageWin(context: WinCheckContext): WinResult | null {
    const aliveWerewolves = context.players.filter(
      (p) => p.isAlive && (p.team === Team.WEREWOLF || p.role === Role.WHITE_WEREWOLF),
    );

    if (aliveWerewolves.length === 0) {
      const villageWinners = context.players.filter(
        (p) => p.team === Team.VILLAGE && !this.mixedLovers(context).includes(p.id),
      );
      if (
        villageWinners.length > 0 &&
        context.players.some((p) => p.isAlive && p.team === Team.VILLAGE)
      ) {
        return {
          condition: WinCondition.VILLAGE_WIN,
          winningTeam: Team.VILLAGE,
          winnerIds: villageWinners.map((p) => p.id),
          reason: 'All werewolves have been eliminated. The village wins!',
        };
      }
    }

    return null;
  }

  private checkWerewolfWin(context: WinCheckContext): WinResult | null {
    if (context.players.some((p) => p.isAlive && p.role === Role.WHITE_WEREWOLF)) return null;
    const mixed = this.mixedLovers(context);
    const alivePlayers = context.players.filter((p) => p.isAlive);
    const aliveWerewolves = alivePlayers.filter(
      (p) => p.team === Team.WEREWOLF && !mixed.includes(p.id),
    );
    const aliveNonWerewolves = alivePlayers.filter(
      (p) =>
        (p.team !== Team.WEREWOLF || mixed.includes(p.id)) &&
        (context.votingPlayerIds === undefined || context.votingPlayerIds.includes(p.id)),
    );

    // Werewolves win when they equal or outnumber non-werewolves
    if (aliveWerewolves.length >= aliveNonWerewolves.length && aliveWerewolves.length > 0) {
      return {
        condition: WinCondition.WEREWOLF_WIN,
        winningTeam: Team.WEREWOLF,
        winnerIds: context.players
          .filter((p) => p.team === Team.WEREWOLF && !mixed.includes(p.id))
          .map((p) => p.id),
        reason: 'The werewolves equal or outnumber the remaining opponents. The werewolves win!',
      };
    }

    return null;
  }

  private mixedLovers(context: WinCheckContext): string[] {
    const pair = context.loversIds?.map((id) => context.players.find((p) => p.id === id));
    return pair?.every(Boolean) &&
      (context.loversObjective ??
        (requireValue(pair[0]).team === requireValue(pair[1]).team ? 'team' : 'last-pair')) ===
        'last-pair'
      ? requireValue(context.loversIds)
      : [];
  }

  private checkWhiteWerewolfWin(context: WinCheckContext): WinResult | null {
    const alivePlayers = context.players.filter((p) => p.isAlive);

    if (alivePlayers.length === 1 && requireValue(alivePlayers[0]).role === Role.WHITE_WEREWOLF) {
      return {
        condition: WinCondition.WHITE_WEREWOLF_WIN,
        winningTeam: Team.WHITE_WEREWOLF,
        winnerIds: [requireValue(alivePlayers[0]).id],
        reason: 'The White Werewolf is the last one standing!',
      };
    }

    return null;
  }
}
