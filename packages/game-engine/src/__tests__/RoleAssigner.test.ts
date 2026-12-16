import { Role, Team, Edition, PLAYER_LIMITS, BALANCE, type RoleConfig } from '@warewolf-party/shared';
import { describe, it, expect, beforeEach } from 'vitest';

import { RoleAssigner } from '../RoleAssigner';

describe('RoleAssigner', () => {
  let assigner: RoleAssigner;

  beforeEach(() => {
    assigner = new RoleAssigner();
  });

  describe('Player Count Validation', () => {
    it('should throw error when too few players', () => {
      const playerIds = ['p1', 'p2', 'p3', 'p4', 'p5']; // 5 players, less than MIN_PLAYERS (6)

      expect(() => assigner.assign(playerIds, Edition.NORMAL)).toThrow(
        `Need at least ${PLAYER_LIMITS.MIN_PLAYERS} players`,
      );
    });

    it('should throw error when too many players', () => {
      const playerIds = Array.from({ length: PLAYER_LIMITS.MAX_PLAYERS + 1 }, (_, i) => `p${i + 1}`);

      expect(() => assigner.assign(playerIds, Edition.NORMAL)).toThrow(
        `Maximum ${PLAYER_LIMITS.MAX_PLAYERS} players allowed`,
      );
    });

    it('should accept exactly MIN_PLAYERS players', () => {
      const playerIds = Array.from({ length: PLAYER_LIMITS.MIN_PLAYERS }, (_, i) => `p${i + 1}`);

      expect(() => assigner.assign(playerIds, Edition.NORMAL)).not.toThrow();
    });

    it('should accept exactly MAX_PLAYERS players', () => {
      const playerIds = Array.from({ length: PLAYER_LIMITS.MAX_PLAYERS }, (_, i) => `p${i + 1}`);

      expect(() => assigner.assign(playerIds, Edition.NORMAL)).not.toThrow();
    });
  });

  describe('Normal Edition', () => {
    it('should assign Seer, Doctor, and at least 1 Werewolf with 6 players', () => {
      const playerIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.SEER);
      expect(roles).toContain(Role.DOCTOR);

      const werewolfCount = roles.filter((r) => r === Role.WEREWOLF).length;
      expect(werewolfCount).toBeGreaterThanOrEqual(PLAYER_LIMITS.MIN_WEREWOLVES);
    });

    it('should include Hunter when there are 8 or more players', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.HUNTER);
    });

    it('should not include Hunter below 8 players', () => {
      const playerIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']; // 7 players

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      const roles = assignments.map((a) => a.role);
      expect(roles).not.toContain(Role.HUNTER);
    });

    it('should only assign roles from normal edition set', () => {
      const playerIds = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);
      const normalRoles = [Role.VILLAGER, Role.SEER, Role.DOCTOR, Role.HUNTER, Role.WEREWOLF];

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      const roles = assignments.map((a) => a.role);
      roles.forEach((role) => {
        expect(normalRoles).toContain(role);
      });
    });

    it('should maintain werewolf ratio within bounds', () => {
      const playerCounts = [6, 7, 8, 9, 10, 11, 12];

      playerCounts.forEach((count) => {
        const playerIds = Array.from({ length: count }, (_, i) => `p${i + 1}`);
        const assignments = assigner.assign(playerIds, Edition.NORMAL);

        const werewolfCount = assignments.filter((a) => a.role === Role.WEREWOLF).length;
        const ratio = werewolfCount / count;

        expect(werewolfCount).toBeGreaterThanOrEqual(PLAYER_LIMITS.MIN_WEREWOLVES);
        expect(ratio).toBeGreaterThanOrEqual(BALANCE.WEREWOLF_RATIO_MIN - 0.1); // Allow some tolerance
        expect(ratio).toBeLessThanOrEqual(BALANCE.WEREWOLF_RATIO_MAX + 0.1);
      });
    });
  });

  describe('Extended Edition', () => {
    it('should include Witch with 8 or more players', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.WITCH);
    });

    it('should not include Witch below 8 players', () => {
      const playerIds = Array.from({ length: 6 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      expect(roles).not.toContain(Role.WITCH);
    });

    it('should include Guard with 10 or more players', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.GUARD);
    });

    it('should include Cupid and Tanner with 12 or more players', () => {
      const playerIds = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.CUPID);
      expect(roles).toContain(Role.TANNER);
    });

    it('rejects the unsupported fourteen-player Elder deck', () => {
      const playerIds = Array.from({ length: 14 }, (_, i) => `p${i + 1}`);

      expect(() => assigner.assign(playerIds, Edition.EXTENDED)).toThrow('Maximum 12 players');
    });

    it('rejects the unsupported sixteen-player Knight deck', () => {
      const playerIds = Array.from({ length: 16 }, (_, i) => `p${i + 1}`);

      expect(() => assigner.assign(playerIds, Edition.EXTENDED)).toThrow('Maximum 12 players');
    });

    it('should include Alpha Werewolf when there are 2 or more werewolves', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      const werewolfCount = roles.filter((r) => r === Role.WEREWOLF || r === Role.ALPHA_WEREWOLF).length;

      if (werewolfCount >= 2) {
        expect(roles).toContain(Role.ALPHA_WEREWOLF);
      }
    });

    it('should always include core roles (Seer, Doctor, Hunter)', () => {
      const playerIds = Array.from({ length: 6 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.SEER);
      expect(roles).toContain(Role.DOCTOR);
      expect(roles).toContain(Role.HUNTER);
    });
  });

  describe('Custom Roles', () => {
    it('should respect custom role configuration', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.WEREWOLF, count: 2 },
        { role: Role.SEER, count: 1 },
        { role: Role.WITCH, count: 1 },
      ];

      const assignments = assigner.assign(playerIds, Edition.CUSTOM, customRoles);

      const roles = assignments.map((a) => a.role);
      expect(roles.filter((r) => r === Role.WEREWOLF).length).toBe(2);
      expect(roles.filter((r) => r === Role.SEER).length).toBe(1);
      expect(roles.filter((r) => r === Role.WITCH).length).toBe(1);
    });

    it('should fill remaining slots with Villagers when using custom roles', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.WEREWOLF, count: 2 },
        { role: Role.SEER, count: 1 },
      ];

      const assignments = assigner.assign(playerIds, Edition.CUSTOM, customRoles);

      const roles = assignments.map((a) => a.role);
      const villagerCount = roles.filter((r) => r === Role.VILLAGER).length;
      expect(villagerCount).toBe(7); // 10 - 2 - 1 = 7
    });

    it('should throw error when custom roles have no werewolf', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.SEER, count: 1 },
        { role: Role.DOCTOR, count: 1 },
        { role: Role.HUNTER, count: 1 },
      ];

      expect(() => assigner.assign(playerIds, Edition.CUSTOM, customRoles)).toThrow(
        'Must have at least one werewolf',
      );
    });

    it('should throw error when custom roles exceed player count', () => {
      const playerIds = Array.from({ length: 6 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.WEREWOLF, count: 3 },
        { role: Role.SEER, count: 2 },
        { role: Role.DOCTOR, count: 2 },
        { role: Role.HUNTER, count: 1 },
      ];

      expect(() => assigner.assign(playerIds, Edition.CUSTOM, customRoles)).toThrow(
        'Too many roles configured',
      );
    });

    it('should accept werewolf variants in custom roles', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.ALPHA_WEREWOLF, count: 1 },
        { role: Role.BEAUTY_WEREWOLF, count: 1 },
        { role: Role.SEER, count: 1 },
      ];

      expect(() => assigner.assign(playerIds, Edition.CUSTOM, customRoles)).not.toThrow();
    });

    it('should throw error when only White Werewolf is present without regular werewolves', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.WHITE_WEREWOLF, count: 1 },
        { role: Role.SEER, count: 1 },
      ];

      // White Werewolf is Team.WHITE_WEREWOLF, not Team.WEREWOLF
      // The validation requires at least one Team.WEREWOLF member
      expect(() => assigner.assign(playerIds, Edition.CUSTOM, customRoles)).toThrow(
        'Must have at least one werewolf',
      );
    });

    it('should accept White Werewolf when combined with regular werewolves', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [
        { role: Role.WEREWOLF, count: 1 },
        { role: Role.WHITE_WEREWOLF, count: 1 },
        { role: Role.SEER, count: 1 },
      ];

      expect(() => assigner.assign(playerIds, Edition.CUSTOM, customRoles)).not.toThrow();
    });
  });

  describe('Assignment Properties', () => {
    it('should assign a role to every player', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      expect(assignments.length).toBe(playerIds.length);
      assignments.forEach((assignment) => {
        expect(assignment.playerId).toBeTruthy();
        expect(assignment.role).toBeTruthy();
        expect(assignment.team).toBeTruthy();
      });
    });

    it('should assign unique player IDs (no duplicates)', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      const assignedPlayerIds = assignments.map((a) => a.playerId);
      const uniquePlayerIds = new Set(assignedPlayerIds);
      expect(uniquePlayerIds.size).toBe(playerIds.length);
    });

    it('should assign all original player IDs', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      const assignedPlayerIds = assignments.map((a) => a.playerId).sort();
      const originalPlayerIds = [...playerIds].sort();
      expect(assignedPlayerIds).toEqual(originalPlayerIds);
    });

    it('should assign correct team based on role', () => {
      const playerIds = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      assignments.forEach((assignment) => {
        switch (assignment.role) {
          case Role.WEREWOLF:
          case Role.ALPHA_WEREWOLF:
          case Role.BEAUTY_WEREWOLF:
          case Role.WOLF_CUB:
            expect(assignment.team).toBe(Team.WEREWOLF);
            break;
          case Role.WHITE_WEREWOLF:
            expect(assignment.team).toBe(Team.WHITE_WEREWOLF);
            break;
          case Role.TANNER:
            expect(assignment.team).toBe(Team.TANNER);
            break;
          default:
            // Village roles
            expect(assignment.team).toBe(Team.VILLAGE);
        }
      });
    });

    it('should verify all village roles map to VILLAGE team', () => {
      const villageRoles = [
        Role.VILLAGER,
        Role.SEER,
        Role.DOCTOR,
        Role.HUNTER,
        Role.WITCH,
        Role.CUPID,
        Role.GUARD,
        Role.LITTLE_GIRL,
        Role.IDIOT,
        Role.ELDER,
        Role.KNIGHT,
        Role.FORTUNE_TELLER,
        Role.DEFENDER,
      ];

      villageRoles.forEach((villageRole) => {
        const playerIds = Array.from({ length: 6 }, (_, i) => `p${i + 1}`);
        const customRoles: RoleConfig[] = [
          { role: Role.WEREWOLF, count: 1 }, { role: villageRole, count: 1 }, { role: Role.VILLAGER, count: 4 },
        ];
        const assignments = assigner.assign(playerIds, Edition.CUSTOM, customRoles);
        const assignment = assignments.find((a) => a.role === villageRole);
        expect(assignment?.team).toBe(Team.VILLAGE);
      });
    });

    it('should shuffle player assignments (not in same order as input)', () => {
      // Set up a test with many iterations to statistically verify shuffling
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);
      let matchCount = 0;
      const iterations = 20;

      for (let i = 0; i < iterations; i++) {
        const assignments = assigner.assign(playerIds, Edition.NORMAL);
        const assignedPlayerIds = assignments.map((a) => a.playerId);

        // Check if order matches exactly
        const isExactMatch = playerIds.every((id, idx) => id === assignedPlayerIds[idx]);
        if (isExactMatch) {
          matchCount++;
        }
      }

      // With proper shuffling, the probability of getting the exact same order
      // multiple times is extremely low. Allow at most 2 matches out of 20 iterations.
      expect(matchCount).toBeLessThan(3);
    });

    it('should shuffle roles within role assignment', () => {
      // Test that roles are shuffled, not assigned in a fixed pattern
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);
      const assignments1 = assigner.assign(playerIds, Edition.NORMAL);
      const assignments2 = assigner.assign(playerIds, Edition.NORMAL);

      const roles1 = assignments1.map((a) => a.role);
      const roles2 = assignments2.map((a) => a.role);

      // The role sequences should be different (with high probability)
      // This test may occasionally fail due to random chance, but it's extremely unlikely
      const isIdentical = roles1.every((role, idx) => role === roles2[idx]);
      expect(isIdentical).toBe(false);
    });
  });

  describe('Werewolf Balance', () => {
    it('should maintain minimum werewolf count across all valid player counts', () => {
      for (let count = PLAYER_LIMITS.MIN_PLAYERS; count <= PLAYER_LIMITS.MAX_PLAYERS; count++) {
        const playerIds = Array.from({ length: count }, (_, i) => `p${i + 1}`);
        const assignments = assigner.assign(playerIds, Edition.NORMAL);

        const werewolfCount = assignments.filter(
          (a) =>
            a.team === Team.WEREWOLF ||
            a.team === Team.WHITE_WEREWOLF ||
            a.role === Role.WEREWOLF ||
            a.role === Role.ALPHA_WEREWOLF,
        ).length;

        expect(werewolfCount).toBeGreaterThanOrEqual(PLAYER_LIMITS.MIN_WEREWOLVES);
      }
    });

    it('should scale werewolf count appropriately with player count', () => {
      const testCases = [
        { playerCount: 6, expectedMinWerewolves: 1 },
        { playerCount: 10, expectedMinWerewolves: 2 },
        { playerCount: 12, expectedMinWerewolves: 2 },
      ];

      testCases.forEach(({ playerCount, expectedMinWerewolves }) => {
        const playerIds = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
        const assignments = assigner.assign(playerIds, Edition.EXTENDED);

        const werewolfTeamCount = assignments.filter(
          (a) => a.team === Team.WEREWOLF || a.team === Team.WHITE_WEREWOLF,
        ).length;

        expect(werewolfTeamCount).toBeGreaterThanOrEqual(expectedMinWerewolves);
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty custom roles array by falling back to edition rules', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
      const customRoles: RoleConfig[] = [];

      const assignments = assigner.assign(playerIds, Edition.NORMAL, customRoles);

      // Should behave like normal edition
      const roles = assignments.map((a) => a.role);
      expect(roles).toContain(Role.SEER);
      expect(roles).toContain(Role.DOCTOR);
      expect(roles).toContain(Role.HUNTER);
    });

    it('should handle undefined custom roles', () => {
      const playerIds = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.NORMAL, undefined);

      expect(assignments.length).toBe(8);
    });

    it('should handle player IDs with special characters', () => {
      const playerIds = ['p-1', 'p_2', 'p.3', 'p@4', 'p#5', 'p$6'];

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      expect(assignments.length).toBe(6);
      playerIds.forEach((id) => {
        expect(assignments.some((a) => a.playerId === id)).toBe(true);
      });
    });

    it('should handle very long player IDs', () => {
      const longId = 'p' + 'x'.repeat(100);
      const playerIds = Array.from({ length: 6 }, (_, i) => (i === 0 ? longId : `p${i}`));

      const assignments = assigner.assign(playerIds, Edition.NORMAL);

      expect(assignments.some((a) => a.playerId === longId)).toBe(true);
    });

    it('should produce consistent role counts across multiple assignments', () => {
      const playerIds = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);

      const assignments1 = assigner.assign(playerIds, Edition.NORMAL);
      const assignments2 = assigner.assign(playerIds, Edition.NORMAL);

      const getRoleCounts = (assignments: typeof assignments1) => {
        const counts: Record<string, number> = {};
        assignments.forEach((a) => {
          counts[a.role] = (counts[a.role] || 0) + 1;
        });
        return counts;
      };

      const counts1 = getRoleCounts(assignments1);
      const counts2 = getRoleCounts(assignments2);

      // Role counts should be identical even if order is different
      expect(counts1).toEqual(counts2);
    });
  });

  describe('Integration Tests', () => {
    it('should handle the supported range with Normal edition', () => {
      for (let count = PLAYER_LIMITS.MIN_PLAYERS; count <= PLAYER_LIMITS.MAX_PLAYERS; count++) {
        const playerIds = Array.from({ length: count }, (_, i) => `p${i + 1}`);

        expect(() => {
          const assignments = assigner.assign(playerIds, Edition.NORMAL);
          expect(assignments.length).toBe(count);
        }).not.toThrow();
      }
    });

    it('should handle the supported range with Extended edition', () => {
      for (let count = PLAYER_LIMITS.MIN_PLAYERS; count <= PLAYER_LIMITS.MAX_PLAYERS; count++) {
        const playerIds = Array.from({ length: count }, (_, i) => `p${i + 1}`);

        expect(() => {
          const assignments = assigner.assign(playerIds, Edition.EXTENDED);
          expect(assignments.length).toBe(count);
        }).not.toThrow();
      }
    });

    it('should create balanced game with mixed special roles in Extended edition', () => {
      const playerIds = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);

      const assignments = assigner.assign(playerIds, Edition.EXTENDED);

      const roles = assignments.map((a) => a.role);
      const villageCount = assignments.filter((a) => a.team === Team.VILLAGE).length;
      const werewolfCount = assignments.filter(
        (a) => a.team === Team.WEREWOLF || a.role === Role.WHITE_WEREWOLF,
      ).length;

      // Verify game balance
      expect(villageCount).toBeGreaterThan(werewolfCount);
      expect(werewolfCount).toBeGreaterThanOrEqual(PLAYER_LIMITS.MIN_WEREWOLVES);

      // Verify special roles are present
      expect(roles).toContain(Role.CUPID);
      expect(roles).toContain(Role.TANNER);
    });
  });
});
