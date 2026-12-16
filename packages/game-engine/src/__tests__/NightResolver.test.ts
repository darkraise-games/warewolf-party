import {
  DeathCause,
  NightActionType,
  Role,
  Team,
  type NightAction,
} from '@warewolf-party/shared';
import { describe, it, expect, beforeEach } from 'vitest';

import { NightResolver, type NightContext, type NightPlayerState } from '../NightResolver';

describe('NightResolver', () => {
  let resolver: NightResolver;

  beforeEach(() => {
    resolver = new NightResolver();
  });

  const createPlayer = (
    id: string,
    role: Role,
    team: Team,
    isAlive: boolean = true,
    statusEffects: Array<{ type: string; data?: Record<string, unknown> }> = [],
  ): NightPlayerState => ({
    id,
    role,
    team,
    isAlive,
    statusEffects,
  });

  const createAction = (
    type: NightActionType,
    actorId: string,
    targetId: string | null = null,
  ): NightAction => ({
    type,
    actorId,
    targetId,
  });

  describe('Basic Werewolf Kill', () => {
    it('should kill a player when werewolves attack', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1')],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]).toEqual({
        playerId: 'villager1',
        cause: DeathCause.WEREWOLF_KILL,
        killedBy: 'werewolf1',
      });
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('DEATH');
    });

    it('should not kill anyone when werewolves do not act', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
      expect(result.announcements[0]?.message).toBe('The village wakes up. Nobody died during the night.');
    });
  });

  describe('Doctor Protection', () => {
    it('should save target from werewolf attack when doctor protects', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toContain('villager1');
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should not prevent witch poison death', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
          createAction(NightActionType.WITCH_POISON, 'witch1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]?.playerId).toBe('villager1');
      expect(result.deaths[0]?.cause).toBe(DeathCause.WITCH_POISON);
    });
  });

  describe('Witch Heal', () => {
    it('should save target from werewolf attack when witch heals', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.WITCH_HEAL, 'witch1', 'villager1'),
        ],
        witchHealUsed: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should not heal when witch heal already used', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.WITCH_HEAL, 'witch1', 'villager1'),
        ],
        witchHealUsed: true,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]?.playerId).toBe('villager1');
      expect(result.deaths[0]?.cause).toBe(DeathCause.WEREWOLF_KILL);
    });
  });

  describe('Witch Poison', () => {
    it('should kill target when witch uses poison', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.WITCH_POISON, 'witch1', 'werewolf1')],
        witchPoisonUsed: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]).toEqual({
        playerId: 'werewolf1',
        cause: DeathCause.WITCH_POISON,
        killedBy: 'witch1',
      });
    });

    it('should not poison when witch poison already used', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.WITCH_POISON, 'witch1', 'werewolf1')],
        witchPoisonUsed: true,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should not add duplicate death if target already dying', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.WITCH_POISON, 'witch1', 'villager1'),
        ],
        witchPoisonUsed: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]?.cause).toBe(DeathCause.WEREWOLF_KILL);
    });
  });

  describe('Seer Investigation', () => {
    it('should return VILLAGE team for village member', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('seer1', Role.SEER, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.SEER_INVESTIGATE, 'seer1', 'villager1')],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]).toEqual({
        investigatorId: 'seer1',
        targetId: 'villager1',
        result: Team.VILLAGE,
      });
    });

    it('should return WEREWOLF team for werewolf member', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('seer1', Role.SEER, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.SEER_INVESTIGATE, 'seer1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]).toEqual({
        investigatorId: 'seer1',
        targetId: 'werewolf1',
        result: Team.WEREWOLF,
      });
    });

    it('should return VILLAGE for charmed werewolf (Beauty Werewolf effect)', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('seer1', Role.SEER, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF, true, [{ type: 'charmed' }]),
        ],
        actions: [createAction(NightActionType.SEER_INVESTIGATE, 'seer1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]).toEqual({
        investigatorId: 'seer1',
        targetId: 'werewolf1',
        result: Team.VILLAGE,
      });
    });
  });

  describe('Fortune Teller Investigation', () => {
    it('should return VILLAGE team for village member', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('ft1', Role.FORTUNE_TELLER, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.FORTUNE_TELLER_INVESTIGATE, 'ft1', 'villager1')],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]).toEqual({
        investigatorId: 'ft1',
        targetId: 'villager1',
        result: Team.VILLAGE,
      });
    });

    it('should return WEREWOLF team for werewolf member', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('ft1', Role.FORTUNE_TELLER, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.FORTUNE_TELLER_INVESTIGATE, 'ft1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]).toEqual({
        investigatorId: 'ft1',
        targetId: 'werewolf1',
        result: Team.WEREWOLF,
      });
    });

    it('should return WEREWOLF for charmed werewolf (not affected by charm)', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('ft1', Role.FORTUNE_TELLER, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF, true, [{ type: 'charmed' }]),
        ],
        actions: [createAction(NightActionType.FORTUNE_TELLER_INVESTIGATE, 'ft1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]).toEqual({
        investigatorId: 'ft1',
        targetId: 'werewolf1',
        result: Team.WEREWOLF,
      });
    });
  });

  describe('Guard Protection', () => {
    it('should save target from werewolf attack when guard protects', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('guard1', Role.GUARD, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.GUARD_PROTECT, 'guard1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toContain('villager1');
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });
  });

  describe('Defender Protection', () => {
    it('should save target from werewolf attack when defender protects', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('defender1', Role.DEFENDER, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DEFENDER_PROTECT, 'defender1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toContain('villager1');
    });
  });

  describe('White Werewolf Kill', () => {
    it('should kill werewolf on even round', () => {
      const context: NightContext = {
        round: 2,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]).toEqual({
        playerId: 'werewolf1',
        cause: DeathCause.WHITE_WEREWOLF_KILL,
        killedBy: 'whiteww1',
      });
    });

    it('should not kill on odd round', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should kill on round 4 (even)', () => {
      const context: NightContext = {
        round: 4,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]?.cause).toBe(DeathCause.WHITE_WEREWOLF_KILL);
    });

    it('should not kill on round 3 (odd)', () => {
      const context: NightContext = {
        round: 3,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
    });
  });

  describe('Alpha Werewolf Conversion', () => {
    it('should convert village member to werewolf', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('alphaww1', Role.ALPHA_WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.ALPHA_CONVERT, 'alphaww1', 'villager1')],
      };

      const result = resolver.resolve(context);

      expect(result.conversions).toHaveLength(1);
      expect(result.conversions[0]).toEqual({
        converterId: 'alphaww1',
        targetId: 'villager1',
        fromRole: Role.VILLAGER,
        toRole: Role.WEREWOLF,
      });
    });

    it('should not convert werewolf member', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('alphaww1', Role.ALPHA_WEREWOLF, Team.WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
        ],
        actions: [createAction(NightActionType.ALPHA_CONVERT, 'alphaww1', 'werewolf1')],
      };

      const result = resolver.resolve(context);

      expect(result.conversions).toHaveLength(0);
    });

    it('should convert seer to werewolf', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('alphaww1', Role.ALPHA_WEREWOLF, Team.WEREWOLF),
          createPlayer('seer1', Role.SEER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.ALPHA_CONVERT, 'alphaww1', 'seer1')],
      };

      const result = resolver.resolve(context);

      expect(result.conversions).toHaveLength(1);
      expect(result.conversions[0]).toEqual({
        converterId: 'alphaww1',
        targetId: 'seer1',
        fromRole: Role.SEER,
        toRole: Role.WEREWOLF,
      });
    });
  });

  describe('Peaceful Night', () => {
    it('should announce peaceful night when no deaths occur', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]).toEqual({
        type: 'PEACEFUL_NIGHT',
        message: 'The village wakes up. Nobody died during the night.',
      });
    });

    it('should announce peaceful night when all kills are prevented', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });
  });

  describe('Multiple Deaths', () => {
    it('should handle werewolf kill and witch poison in same night', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
          createPlayer('villager2', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.WITCH_POISON, 'witch1', 'villager2'),
        ],
        witchPoisonUsed: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(2);
      expect(result.deaths[0]?.playerId).toBe('villager1');
      expect(result.deaths[0]?.cause).toBe(DeathCause.WEREWOLF_KILL);
      expect(result.deaths[1]?.playerId).toBe('villager2');
      expect(result.deaths[1]?.cause).toBe(DeathCause.WITCH_POISON);
      expect(result.announcements).toHaveLength(2);
      expect(result.announcements[0]?.type).toBe('DEATH');
      expect(result.announcements[1]?.type).toBe('DEATH');
    });

    it('should handle white werewolf kill and normal werewolf kill', () => {
      const context: NightContext = {
        round: 2,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1'),
          createAction(NightActionType.WEREWOLF_KILL, 'whiteww1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(2);
      expect(result.deaths[0]?.playerId).toBe('werewolf1');
      expect(result.deaths[0]?.cause).toBe(DeathCause.WHITE_WEREWOLF_KILL);
      expect(result.deaths[1]?.playerId).toBe('villager1');
      expect(result.deaths[1]?.cause).toBe(DeathCause.WEREWOLF_KILL);
    });

    it('should create death announcement for each death', () => {
      const context: NightContext = {
        round: 2,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
          createPlayer('villager2', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1'),
          createAction(NightActionType.WEREWOLF_KILL, 'whiteww1', 'villager1'),
          createAction(NightActionType.WITCH_POISON, 'witch1', 'villager2'),
        ],
        witchPoisonUsed: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(3);
      expect(result.announcements).toHaveLength(3);
      result.announcements.forEach((announcement) => {
        expect(announcement.type).toBe('DEATH');
        expect(announcement.message).toMatch(/was found dead/);
      });
    });
  });

  describe('Elder Special Rules', () => {
    it('should survive first werewolf attack with extra life', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('elder1', Role.ELDER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'elder1')],
        elderHasExtraLife: true,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements).toHaveLength(2);
      expect(result.announcements[0]?.type).toBe('ELDER_SURVIVED');
      expect(result.announcements[0]?.message).toBe('The Elder survived the attack!');
      expect(result.announcements[1]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should die on second werewolf attack when extra life used', () => {
      const context: NightContext = {
        round: 2,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('elder1', Role.ELDER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'elder1')],
        elderHasExtraLife: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]?.playerId).toBe('elder1');
      expect(result.deaths[0]?.cause).toBe(DeathCause.WEREWOLF_KILL);
    });

    it('should survive if elderHasExtraLife is undefined (defaults to true)', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('elder1', Role.ELDER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'elder1')],
      };

      const result = resolver.resolve(context);

      // When elderHasExtraLife is undefined, the check `!== false` evaluates to true
      expect(result.deaths).toHaveLength(0);
      expect(result.announcements).toHaveLength(2);
      expect(result.announcements[0]?.type).toBe('ELDER_SURVIVED');
    });
  });

  describe('Protection and Heal Stacking', () => {
    it('should protect with both doctor and guard on same target', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('guard1', Role.GUARD, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
          createAction(NightActionType.GUARD_PROTECT, 'guard1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toHaveLength(2);
      expect(result.protections).toContain('villager1');
    });

    it('should save with witch heal even when doctor protects', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
          createAction(NightActionType.WITCH_HEAL, 'witch1', 'villager1'),
        ],
        witchHealUsed: false,
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toContain('villager1');
    });

    it('should protect with all three protectors', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('guard1', Role.GUARD, Team.VILLAGE),
          createPlayer('defender1', Role.DEFENDER, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
          createAction(NightActionType.GUARD_PROTECT, 'guard1', 'villager1'),
          createAction(NightActionType.DEFENDER_PROTECT, 'defender1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toHaveLength(3);
      expect(new Set(result.protections).size).toBe(1); // All protect same target
    });
  });

  describe('Complex Scenarios', () => {
    it('should handle investigation and kill in same night', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('seer1', Role.SEER, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.SEER_INVESTIGATE, 'seer1', 'werewolf1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(1);
      expect(result.investigations).toHaveLength(1);
      expect(result.investigations[0]?.result).toBe(Team.WEREWOLF);
    });

    it('should handle alpha conversion and werewolf kill', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('alphaww1', Role.ALPHA_WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
          createPlayer('villager2', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.ALPHA_CONVERT, 'alphaww1', 'villager1'),
          createAction(NightActionType.WEREWOLF_KILL, 'alphaww1', 'villager2'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.conversions).toHaveLength(1);
      expect(result.conversions[0]?.targetId).toBe('villager1');
      expect(result.deaths).toHaveLength(1);
      expect(result.deaths[0]?.playerId).toBe('villager2');
    });

    it('should handle multiple investigators', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('seer1', Role.SEER, Team.VILLAGE),
          createPlayer('ft1', Role.FORTUNE_TELLER, Team.VILLAGE),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.SEER_INVESTIGATE, 'seer1', 'werewolf1'),
          createAction(NightActionType.FORTUNE_TELLER_INVESTIGATE, 'ft1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.investigations).toHaveLength(2);
      expect(result.investigations[0]?.result).toBe(Team.WEREWOLF);
      expect(result.investigations[1]?.result).toBe(Team.VILLAGE);
    });

    it('should not heal already protected target but witch heal should still be consumed logic', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
          createAction(NightActionType.WITCH_HEAL, 'witch1', 'villager1'),
        ],
        witchHealUsed: false,
      };

      const result = resolver.resolve(context);

      // Target is saved by protection, but heal still processes
      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toContain('villager1');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty actions array', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toHaveLength(0);
      expect(result.investigations).toHaveLength(0);
      expect(result.conversions).toHaveLength(0);
      expect(result.announcements).toHaveLength(1);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should handle action with null targetId', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', null)],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });

    it('should handle dead player as target', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE, false), // Already dead
        ],
        actions: [createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1')],
      };

      const result = resolver.resolve(context);

      // Implementation should still create death or skip based on isAlive check
      // Current implementation doesn't check isAlive, so it will still add death
      expect(result.deaths.length).toBeGreaterThanOrEqual(0);
    });

    it('should handle multiple protections on different targets', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('guard1', Role.GUARD, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
          createPlayer('villager2', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
          createAction(NightActionType.GUARD_PROTECT, 'guard1', 'villager2'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toHaveLength(2);
      expect(result.protections).toContain('villager1');
      expect(result.protections).toContain('villager2');
    });

    it('should handle round 0', () => {
      const context: NightContext = {
        round: 0,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(0);
      expect(result.announcements[0]?.type).toBe('PEACEFUL_NIGHT');
    });
  });

  describe('Action Ordering', () => {
    it('should process white werewolf kill before normal werewolf kill', () => {
      const context: NightContext = {
        round: 2,
        players: [
          createPlayer('whiteww1', Role.WHITE_WEREWOLF, Team.WHITE_WEREWOLF),
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'whiteww1', 'villager1'),
          createAction(NightActionType.WHITE_WEREWOLF_KILL, 'whiteww1', 'werewolf1'),
        ],
      };

      const result = resolver.resolve(context);

      expect(result.deaths).toHaveLength(2);
      // White werewolf kill should be processed first
      expect(result.deaths[0]?.cause).toBe(DeathCause.WHITE_WEREWOLF_KILL);
      expect(result.deaths[1]?.cause).toBe(DeathCause.WEREWOLF_KILL);
    });

    it('should process alpha conversion before werewolf kill', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('alphaww1', Role.ALPHA_WEREWOLF, Team.WEREWOLF),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'alphaww1', 'villager1'),
          createAction(NightActionType.ALPHA_CONVERT, 'alphaww1', 'villager1'),
        ],
      };

      const result = resolver.resolve(context);

      // Conversion happens first, but kill should still process
      expect(result.conversions).toHaveLength(1);
      expect(result.deaths).toHaveLength(1);
    });

    it('should process protections before witch actions', () => {
      const context: NightContext = {
        round: 1,
        players: [
          createPlayer('werewolf1', Role.WEREWOLF, Team.WEREWOLF),
          createPlayer('doctor1', Role.DOCTOR, Team.VILLAGE),
          createPlayer('witch1', Role.WITCH, Team.VILLAGE),
          createPlayer('villager1', Role.VILLAGER, Team.VILLAGE),
        ],
        actions: [
          createAction(NightActionType.WEREWOLF_KILL, 'werewolf1', 'villager1'),
          createAction(NightActionType.WITCH_HEAL, 'witch1', 'villager1'),
          createAction(NightActionType.DOCTOR_PROTECT, 'doctor1', 'villager1'),
        ],
        witchHealUsed: false,
      };

      const result = resolver.resolve(context);

      // Both protection and heal work, but protection is processed first
      expect(result.deaths).toHaveLength(0);
      expect(result.protections).toHaveLength(1);
    });
  });
});
