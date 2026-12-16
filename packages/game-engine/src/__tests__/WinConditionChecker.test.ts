import { WinCondition, Team, Role, DeathCause } from '@warewolf-party/shared';
import { describe, it, expect, beforeEach } from 'vitest';

import { WinConditionChecker, type WinCheckContext } from '../WinConditionChecker';

describe('WinConditionChecker', () => {
  let checker: WinConditionChecker;

  beforeEach(() => {
    checker = new WinConditionChecker();
  });

  describe('Village Win Conditions', () => {
    it('should return village win when all werewolves are eliminated', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p5',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.VILLAGE_WIN);
      expect(result?.winningTeam).toBe(Team.VILLAGE);
      expect(result?.winnerIds).toEqual(['p1', 'p2', 'p3']);
      expect(result?.reason).toContain('werewolves have been eliminated');
    });

    it('should return village win when White Werewolf is eliminated', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WHITE_WEREWOLF,
            team: Team.WHITE_WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.VILLAGE_WIN);
      expect(result?.winningTeam).toBe(Team.VILLAGE);
      expect(result?.winnerIds).toEqual(['p1', 'p2']);
    });

    it('should not return village win if werewolves are still alive', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });
  });

  describe('Werewolf Win Conditions', () => {
    it('should return werewolf win when werewolves equal villagers', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p5',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.WEREWOLF_WIN);
      expect(result?.winningTeam).toBe(Team.WEREWOLF);
      expect(result?.winnerIds).toEqual(['p3', 'p4']);
      expect(result?.reason).toContain('equal or outnumber');
    });

    it('should return werewolf win when werewolves outnumber villagers', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.ALPHA_WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.WEREWOLF_WIN);
      expect(result?.winningTeam).toBe(Team.WEREWOLF);
      expect(result?.winnerIds).toEqual(['p2', 'p3', 'p4']);
    });

    it('should not return werewolf win when villagers outnumber werewolves', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should not count White Werewolf in werewolf win calculation', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WHITE_WEREWOLF,
            team: Team.WHITE_WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      // Should not be werewolf win since there's only 1 werewolf vs 2 villagers (+ 1 white WW)
      expect(result).toBeNull();
    });
  });

  describe('Tanner Win Conditions', () => {
    it('should return tanner win when tanner is vote eliminated', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.TANNER,
            team: Team.TANNER,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.VOTE_ELIMINATION,
        lastEliminatedId: 'p2',
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.TANNER_WIN);
      expect(result?.winningTeam).toBe(Team.TANNER);
      expect(result?.winnerIds).toEqual(['p2']);
      expect(result?.reason).toContain('Tanner was eliminated');
    });

    it('should not return tanner win if tanner dies by werewolf kill', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.TANNER,
            team: Team.TANNER,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.WEREWOLF_KILL,
        lastEliminatedId: 'p2',
      };

      const result = checker.check(context);

      // Game continues - no tanner win
      expect(result).toBeNull();
    });

    it('should not return tanner win if tanner dies by other means', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.TANNER,
            team: Team.TANNER,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.WITCH_POISON,
        lastEliminatedId: 'p2',
      };

      const result = checker.check(context);

      // Game continues - no tanner win
      expect(result).toBeNull();
    });

    it('should not return tanner win if someone else was vote eliminated', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.TANNER,
            team: Team.TANNER,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.VOTE_ELIMINATION,
        lastEliminatedId: 'p1',
      };

      const result = checker.check(context);

      // Game continues - no tanner win
      expect(result).toBeNull();
    });
  });

  describe('Idiot ordinary victory conditions', () => {
    it('uses ordinary pack victory after an Idiot execution', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.IDIOT,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.VOTE_ELIMINATION,
        lastEliminatedId: 'p2',
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.WEREWOLF_WIN);
      expect(result?.winningTeam).toBe(Team.WEREWOLF);
      expect(result?.winnerIds).toEqual(['p3']);
    });

    it('should not return fool win if idiot dies by werewolf kill', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.IDIOT,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.WEREWOLF_KILL,
        lastEliminatedId: 'p2',
      };

      const result = checker.check(context);

      // Game continues - no fool win
      expect(result).toBeNull();
    });
  });

  describe('Lovers Win Conditions', () => {
    it('should return lovers win when lovers are the last 2 alive', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
        ],
        loversIds: ['p1', 'p2'],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.LOVERS_WIN);
      expect(result?.winningTeam).toBe(Team.LOVERS);
      expect(result?.winnerIds).toEqual(['p1', 'p2']);
      expect(result?.reason).toContain('Lovers are the last ones standing');
    });

    it('should not return lovers win if lovers are not the last 2 alive', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
        ],
        loversIds: ['p1', 'p2'],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should not return lovers win if one lover is dead', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
        ],
        loversIds: ['p1', 'p2'],
      };

      const result = checker.check(context);

      // Not lovers win - should check village or werewolf win
      expect(result).not.toBeNull();
      expect(result?.condition).not.toBe(WinCondition.LOVERS_WIN);
    });

    it('should not return lovers win if no lovers exist', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      // Game continues - no lovers and game still in progress
      expect(result).toBeNull();
    });

    it('should not return lovers win if more than 2 players are alive', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
        ],
        loversIds: ['p1', 'p2'],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });
  });

  describe('White Werewolf Win Conditions', () => {
    it('should return white werewolf win when white werewolf is last player standing', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.WHITE_WEREWOLF,
            team: Team.WHITE_WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.WHITE_WEREWOLF_WIN);
      expect(result?.winningTeam).toBe(Team.WHITE_WEREWOLF);
      expect(result?.winnerIds).toEqual(['p1']);
      expect(result?.reason).toContain('White Werewolf is the last one standing');
    });

    it('should not return white werewolf win if white werewolf is not the only survivor', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.WHITE_WEREWOLF,
            team: Team.WHITE_WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should not return white werewolf win if another player is the sole survivor', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WHITE_WEREWOLF,
            team: Team.WHITE_WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      // Should return village win instead
      expect(result).not.toBeNull();
      expect(result?.condition).not.toBe(WinCondition.WHITE_WEREWOLF_WIN);
    });
  });

  describe('Priority Order', () => {
    it('should prioritize tanner win over village win', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.TANNER,
            team: Team.TANNER,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.VOTE_ELIMINATION,
        lastEliminatedId: 'p3',
      };

      const result = checker.check(context);

      // Tanner should win even though all werewolves are dead
      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.TANNER_WIN);
      expect(result?.winningTeam).toBe(Team.TANNER);
    });

    it('uses village victory after an Idiot execution', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.IDIOT,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
        lastDeathCause: DeathCause.VOTE_ELIMINATION,
        lastEliminatedId: 'p3',
      };

      const result = checker.check(context);

      // Idiot follows the ordinary village objective.
      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.VILLAGE_WIN);
      expect(result?.winningTeam).toBe(Team.VILLAGE);
    });

    it('uses village victory for same-faction lovers', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
        loversIds: ['p1', 'p2'],
      };

      const result = checker.check(context);

      // Same-faction lovers retain their ordinary objective.
      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.VILLAGE_WIN);
      expect(result?.winningTeam).toBe(Team.VILLAGE);
    });
  });

  describe('No Win Condition', () => {
    it('should return null when game is still in progress', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.DOCTOR,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p5',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should return null with mixed alive players and no special conditions', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.HUNTER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should return null when no villagers are alive but werewolves exist', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      // No winners if everyone is dead
      expect(result).toBeNull();
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty players array', () => {
      const context: WinCheckContext = {
        players: [],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should handle only dead players', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).toBeNull();
    });

    it('should handle lover IDs that do not exist in players', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.SEER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
        loversIds: ['p99', 'p100'],
      };

      const result = checker.check(context);

      // Lovers don't exist, game continues normally
      expect(result).toBeNull();
    });

    it('should handle werewolf win with exactly equal numbers', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: true,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.WEREWOLF_WIN);
    });

    it('should not return village win if no village team members are alive', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.TANNER,
            team: Team.TANNER,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      // No village win since no village members are alive
      expect(result).toBeNull();
    });

    it('should handle multiple werewolf types correctly', () => {
      const context: WinCheckContext = {
        players: [
          {
            id: 'p1',
            role: Role.VILLAGER,
            team: Team.VILLAGE,
            isAlive: true,
            statusEffects: [],
          },
          {
            id: 'p2',
            role: Role.WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p3',
            role: Role.ALPHA_WEREWOLF,
            team: Team.WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
          {
            id: 'p4',
            role: Role.WHITE_WEREWOLF,
            team: Team.WHITE_WEREWOLF,
            isAlive: false,
            statusEffects: [],
          },
        ],
      };

      const result = checker.check(context);

      expect(result).not.toBeNull();
      expect(result?.condition).toBe(WinCondition.VILLAGE_WIN);
    });
  });
});
