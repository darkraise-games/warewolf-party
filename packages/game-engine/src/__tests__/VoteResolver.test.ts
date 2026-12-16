import { VoteResult, TieBreakRule } from '@warewolf-party/shared';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { VoteResolver, type VoteContext } from '../VoteResolver';

describe('VoteResolver', () => {
  let resolver: VoteResolver;

  beforeEach(() => {
    resolver = new VoteResolver();
  });

  describe('clear majority vote', () => {
    it('should eliminate player with most votes', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player3');
      expect(result.tally).toEqual(
        expect.arrayContaining([
          { playerId: 'player3', voteCount: 2, voters: ['player1', 'player2'] },
          { playerId: 'player1', voteCount: 1, voters: ['player3'] },
          { playerId: 'player2', voteCount: 0, voters: [] },
        ]),
      );
    });

    it('should handle clear winner with multiple candidates', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player4', round: 1 },
          { voterId: 'player2', targetId: 'player4', round: 1 },
          { voterId: 'player3', targetId: 'player4', round: 1 },
          { voterId: 'player4', targetId: 'player1', round: 1 },
          { voterId: 'player5', targetId: 'player2', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3', 'player4', 'player5'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player4');
      expect(result.tally.find((t) => t.playerId === 'player4')?.voteCount).toBe(3);
    });
  });

  describe('no votes scenario', () => {
    it('should return NO_ELIMINATION when no votes are cast', () => {
      const context: VoteContext = {
        votes: [],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tally).toEqual([
        { playerId: 'player1', voteCount: 0, voters: [] },
        { playerId: 'player2', voteCount: 0, voters: [] },
        { playerId: 'player3', voteCount: 0, voters: [] },
      ]);
    });
  });

  describe('abstain votes scenario', () => {
    it('should return NO_ELIMINATION when all votes are abstentions (null targets)', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: null, round: 1 },
          { voterId: 'player2', targetId: null, round: 1 },
          { voterId: 'player3', targetId: null, round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tally).toEqual([
        { playerId: 'player1', voteCount: 0, voters: [] },
        { playerId: 'player2', voteCount: 0, voters: [] },
        { playerId: 'player3', voteCount: 0, voters: [] },
      ]);
    });

    it('should count only non-null votes when some abstain', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: null, round: 1 },
          { voterId: 'player3', targetId: 'player3', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player3');
      expect(result.tally.find((t) => t.playerId === 'player3')?.voteCount).toBe(2);
    });
  });

  describe('tie with REVOTE rule', () => {
    it('should return REVOTE result with tied player IDs', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.REVOTE);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(
        expect.arrayContaining(['player1', 'player2', 'player3']),
      );
      expect(result.tiedPlayerIds).toHaveLength(3);
    });

    it('should handle two-way tie with REVOTE', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: 'player4', round: 1 },
          { voterId: 'player3', targetId: 'player3', round: 1 },
          { voterId: 'player4', targetId: 'player4', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3', 'player4'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.REVOTE);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player3', 'player4']));
      expect(result.tiedPlayerIds).toHaveLength(2);
    });
  });

  describe('tie with NO_ELIMINATION rule', () => {
    it('should return NO_ELIMINATION with tied player IDs', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.NO_ELIMINATION,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(
        expect.arrayContaining(['player1', 'player2', 'player3']),
      );
      expect(result.tiedPlayerIds).toHaveLength(3);
    });
  });

  describe('tie with RANDOM rule', () => {
    it('should eliminate one of the tied players randomly', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.RANDOM,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).not.toBeNull();
      expect(result.tiedPlayerIds).toEqual(
        expect.arrayContaining(['player1', 'player2', 'player3']),
      );
      expect(result.tiedPlayerIds).toContain(result.eliminatedId);
    });

    it('should randomly select from only tied players', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99);

      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: 'player4', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3', 'player4'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.RANDOM,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(['player3', 'player4']).toContain(result.eliminatedId);
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player3', 'player4']));

      vi.restoreAllMocks();
    });

    it('should verify random selection works for different mock values', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.01);

      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.RANDOM,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(['player2', 'player3']).toContain(result.eliminatedId);

      vi.restoreAllMocks();
    });
  });

  describe('revote tie scenario', () => {
    it('should return NO_ELIMINATION on revote tie regardless of REVOTE rule', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 2 },
          { voterId: 'player2', targetId: 'player3', round: 2 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: true,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player2', 'player3']));
    });

    it('should return NO_ELIMINATION on revote tie regardless of RANDOM rule', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 2 },
          { voterId: 'player2', targetId: 'player3', round: 2 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.RANDOM,
        isRevote: true,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player2', 'player3']));
    });

    it('should return NO_ELIMINATION on revote tie regardless of NO_ELIMINATION rule', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 2 },
          { voterId: 'player2', targetId: 'player3', round: 2 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.NO_ELIMINATION,
        isRevote: true,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player2', 'player3']));
    });

    it('should still eliminate on revote with clear winner', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 2 },
          { voterId: 'player2', targetId: 'player3', round: 2 },
          { voterId: 'player3', targetId: 'player2', round: 2 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: true,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player2');
    });
  });

  describe('non-voting players', () => {
    it('should exclude non-voting players from eligible voters', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: ['player2'],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.REVOTE);
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player1', 'player3']));
      const player3Tally = result.tally.find((t) => t.playerId === 'player3');
      expect(player3Tally?.voteCount).toBe(1);
      expect(player3Tally?.voters).toEqual(['player1']);
    });

    it('should filter out votes from non-voting players completely', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player2', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: ['player3'],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.REVOTE);
      const player2Tally = result.tally.find((t) => t.playerId === 'player2');
      expect(player2Tally?.voteCount).toBe(1);
      expect(player2Tally?.voters).toEqual(['player1']);
      const player3Tally = result.tally.find((t) => t.playerId === 'player3');
      expect(player3Tally?.voteCount).toBe(1);
      expect(player3Tally?.voters).toEqual(['player2']);
    });

    it('should handle all players being non-voting', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: ['player1', 'player2', 'player3'],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tally).toEqual([
        { playerId: 'player1', voteCount: 0, voters: [] },
        { playerId: 'player2', voteCount: 0, voters: [] },
        { playerId: 'player3', voteCount: 0, voters: [] },
      ]);
    });
  });

  describe('dead voter filtering', () => {
    it('should filter out votes from dead players', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player4', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player3');
      const player3Tally = result.tally.find((t) => t.playerId === 'player3');
      expect(player3Tally?.voteCount).toBe(2);
      expect(player3Tally?.voters).toEqual(['player1', 'player2']);
      const player1Tally = result.tally.find((t) => t.playerId === 'player1');
      expect(player1Tally?.voteCount).toBe(0);
    });

    it('should handle multiple dead voters', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player4', targetId: 'player3', round: 1 },
          { voterId: 'player5', targetId: 'player3', round: 1 },
          { voterId: 'player6', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player3');
      const player3Tally = result.tally.find((t) => t.playerId === 'player3');
      expect(player3Tally?.voteCount).toBe(1);
      expect(player3Tally?.voters).toEqual(['player1']);
    });
  });

  describe('vote targeting dead player', () => {
    it('should filter out votes targeting dead players', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player4', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: 'player5', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player3');
      const player3Tally = result.tally.find((t) => t.playerId === 'player3');
      expect(player3Tally?.voteCount).toBe(1);
      expect(player3Tally?.voters).toEqual(['player2']);
    });

    it('should handle all votes targeting dead players', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player4', round: 1 },
          { voterId: 'player2', targetId: 'player5', round: 1 },
          { voterId: 'player3', targetId: 'player6', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tally).toEqual([
        { playerId: 'player1', voteCount: 0, voters: [] },
        { playerId: 'player2', voteCount: 0, voters: [] },
        { playerId: 'player3', voteCount: 0, voters: [] },
      ]);
    });
  });

  describe('tally includes all alive players', () => {
    it('should include all alive players with zero counts if not voted for', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player5', round: 1 },
          { voterId: 'player2', targetId: 'player5', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3', 'player4', 'player5'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player5');
      expect(result.tally).toHaveLength(5);
      expect(result.tally.find((t) => t.playerId === 'player1')).toEqual({
        playerId: 'player1',
        voteCount: 0,
        voters: [],
      });
      expect(result.tally.find((t) => t.playerId === 'player2')).toEqual({
        playerId: 'player2',
        voteCount: 0,
        voters: [],
      });
      expect(result.tally.find((t) => t.playerId === 'player3')).toEqual({
        playerId: 'player3',
        voteCount: 0,
        voters: [],
      });
      expect(result.tally.find((t) => t.playerId === 'player4')).toEqual({
        playerId: 'player4',
        voteCount: 0,
        voters: [],
      });
    });

    it('should maintain tally structure even with no votes', () => {
      const context: VoteContext = {
        votes: [],
        alivePlayers: ['player1', 'player2', 'player3', 'player4'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.tally).toHaveLength(4);
      result.tally.forEach((entry) => {
        expect(entry.voteCount).toBe(0);
        expect(entry.voters).toEqual([]);
      });
    });
  });

  describe('edge cases', () => {
    it('should handle single alive player', () => {
      const context: VoteContext = {
        votes: [{ voterId: 'player1', targetId: 'player1', round: 1 }],
        alivePlayers: ['player1'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player1');
      expect(result.tally).toEqual([
        { playerId: 'player1', voteCount: 1, voters: ['player1'] },
      ]);
    });

    it('should handle complex scenario with mixed valid and invalid votes', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player3', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
          { voterId: 'player3', targetId: null, round: 1 },
          { voterId: 'player4', targetId: 'player5', round: 1 },
          { voterId: 'player5', targetId: 'player3', round: 1 },
          { voterId: 'player6', targetId: 'player1', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: ['player2'],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player3');
      const player3Tally = result.tally.find((t) => t.playerId === 'player3');
      expect(player3Tally?.voteCount).toBe(1);
      expect(player3Tally?.voters).toEqual(['player1']);
    });

    it('should handle empty alive players array', () => {
      const context: VoteContext = {
        votes: [{ voterId: 'player1', targetId: 'player2', round: 1 }],
        alivePlayers: [],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tally).toEqual([]);
    });

    it('should handle unanimous vote', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player4', round: 1 },
          { voterId: 'player2', targetId: 'player4', round: 1 },
          { voterId: 'player3', targetId: 'player4', round: 1 },
          { voterId: 'player4', targetId: 'player4', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3', 'player4'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.ELIMINATED);
      expect(result.eliminatedId).toBe('player4');
      const player4Tally = result.tally.find((t) => t.playerId === 'player4');
      expect(player4Tally?.voteCount).toBe(4);
      expect(player4Tally?.voters).toEqual(['player1', 'player2', 'player3', 'player4']);
    });

    it('should handle voters list correctly for multiple votes on same target', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player5', round: 1 },
          { voterId: 'player2', targetId: 'player5', round: 1 },
          { voterId: 'player3', targetId: 'player5', round: 1 },
          { voterId: 'player4', targetId: 'player5', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3', 'player4', 'player5'],
        nonVotingPlayers: [],
        tieBreakRule: TieBreakRule.REVOTE,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      const player5Tally = result.tally.find((t) => t.playerId === 'player5');
      expect(player5Tally?.voters).toHaveLength(4);
      expect(player5Tally?.voters).toEqual(
        expect.arrayContaining(['player1', 'player2', 'player3', 'player4']),
      );
    });

    it('should handle invalid tie break rule with default fallback', () => {
      const context: VoteContext = {
        votes: [
          { voterId: 'player1', targetId: 'player2', round: 1 },
          { voterId: 'player2', targetId: 'player3', round: 1 },
        ],
        alivePlayers: ['player1', 'player2', 'player3'],
        nonVotingPlayers: [],
        tieBreakRule: 'INVALID_RULE' as TieBreakRule,
        isRevote: false,
      };

      const result = resolver.resolve(context);

      expect(result.result).toBe(VoteResult.NO_ELIMINATION);
      expect(result.eliminatedId).toBeNull();
      expect(result.tiedPlayerIds).toEqual(expect.arrayContaining(['player2', 'player3']));
    });
  });
});
