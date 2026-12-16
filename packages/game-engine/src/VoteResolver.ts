import {
  type Vote,
  type VoteResolution,
  type VoteTally,
  VoteResult,
  TieBreakRule,
  requireValue,
} from '@warewolf-party/shared';

export interface VoteContext {
  votes: Vote[];
  alivePlayers: string[];
  nonVotingPlayers: string[]; // Players who can't vote (e.g., revealed Idiot)
  tieBreakRule: TieBreakRule;
  isRevote: boolean;
}

export class VoteResolver {
  resolve(context: VoteContext): VoteResolution {
    const { votes, alivePlayers, nonVotingPlayers, tieBreakRule, isRevote } = context;

    // Filter valid votes (alive voters who can vote, targeting alive players)
    const eligibleVoters = alivePlayers.filter((id) => !nonVotingPlayers.includes(id));
    const validVotes = votes.filter(
      (v) =>
        eligibleVoters.includes(v.voterId) &&
        (v.targetId === null || alivePlayers.includes(v.targetId)),
    );

    // Tally votes
    const tally = this.tallyVotes(validVotes, alivePlayers);

    // Find max votes
    const maxVotes = Math.max(...tally.map((t) => t.voteCount), 0);
    if (maxVotes === 0) {
      return {
        result: VoteResult.NO_ELIMINATION,
        eliminatedId: null,
        tally,
      };
    }

    const topCandidates = tally.filter((t) => t.voteCount === maxVotes);

    // Clear winner
    if (topCandidates.length === 1) {
      return {
        result: VoteResult.ELIMINATED,
        eliminatedId: requireValue(topCandidates[0]).playerId,
        tally,
      };
    }

    // Tie handling
    const tiedPlayerIds = topCandidates.map((t) => t.playerId);

    if (isRevote) {
      // On revote tie, no elimination
      return {
        result: VoteResult.NO_ELIMINATION,
        eliminatedId: null,
        tally,
        tiedPlayerIds,
      };
    }

    switch (tieBreakRule) {
      case TieBreakRule.REVOTE:
        return {
          result: VoteResult.REVOTE,
          eliminatedId: null,
          tally,
          tiedPlayerIds,
        };

      case TieBreakRule.NO_ELIMINATION:
        return {
          result: VoteResult.NO_ELIMINATION,
          eliminatedId: null,
          tally,
          tiedPlayerIds,
        };

      case TieBreakRule.RANDOM: {
        const randomIndex = Math.floor(Math.random() * tiedPlayerIds.length);
        return {
          result: VoteResult.ELIMINATED,
          eliminatedId: requireValue(tiedPlayerIds[randomIndex]),
          tally,
          tiedPlayerIds,
        };
      }

      default:
        return {
          result: VoteResult.NO_ELIMINATION,
          eliminatedId: null,
          tally,
          tiedPlayerIds,
        };
    }
  }

  private tallyVotes(votes: Vote[], alivePlayers: string[]): VoteTally[] {
    const tallyMap = new Map<string, { voteCount: number; voters: string[] }>();

    // Initialize tally for all alive players
    for (const playerId of alivePlayers) {
      tallyMap.set(playerId, { voteCount: 0, voters: [] });
    }

    // Count votes (skip null/abstain votes)
    for (const vote of votes) {
      if (vote.targetId) {
        const entry = tallyMap.get(vote.targetId);
        if (entry) {
          entry.voteCount += 1;
          entry.voters.push(vote.voterId);
        }
      }
    }

    return Array.from(tallyMap.entries()).map(([playerId, data]) => ({
      playerId,
      voteCount: data.voteCount,
      voters: data.voters,
    }));
  }
}
