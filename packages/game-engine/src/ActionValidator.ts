import { type NightAction, NightActionType, Role, GamePhase } from '@warewolf-party/shared';

export interface ValidationContext {
  phase: GamePhase;
  round: number;
  actor: {
    id: string;
    role: Role;
    team: string;
    isAlive: boolean;
    statusEffects: Array<{ type: string; data?: Record<string, unknown> }>;
  };
  target: {
    id: string;
    role: Role;
    team: string;
    isAlive: boolean;
  } | null;
  previousActions: NightAction[];
  previousProtectedId?: string | null;
  witchHealUsed?: boolean;
  witchPoisonUsed?: boolean;
  knightChallengeUsed?: boolean;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

const ROLE_ACTION_MAP: Record<Role, NightActionType[]> = {
  [Role.CURSED_VILLAGER]: [],
  [Role.VIGILANTE]: [],
  [Role.FOOL]: [],
  [Role.MILLER]: [],
  [Role.DISEASED_VILLAGER]: [],
  [Role.SEER]: [NightActionType.SEER_INVESTIGATE],
  [Role.DOCTOR]: [NightActionType.DOCTOR_PROTECT],
  [Role.HUNTER]: [NightActionType.HUNTER_SHOOT],
  [Role.WEREWOLF]: [NightActionType.WEREWOLF_KILL],
  [Role.WITCH]: [NightActionType.WITCH_HEAL, NightActionType.WITCH_POISON],
  [Role.CUPID]: [NightActionType.CUPID_LINK],
  [Role.GUARD]: [NightActionType.GUARD_PROTECT],
  [Role.LITTLE_GIRL]: [NightActionType.LITTLE_GIRL_PEEK],
  [Role.FORTUNE_TELLER]: [NightActionType.FORTUNE_TELLER_INVESTIGATE],
  [Role.DEFENDER]: [NightActionType.DEFENDER_PROTECT],
  [Role.ALPHA_WEREWOLF]: [NightActionType.ALPHA_CONVERT, NightActionType.WEREWOLF_KILL],
  [Role.WHITE_WEREWOLF]: [NightActionType.WHITE_WEREWOLF_KILL, NightActionType.WEREWOLF_KILL],
  [Role.BEAUTY_WEREWOLF]: [NightActionType.BEAUTY_CHARM, NightActionType.WEREWOLF_KILL],
  [Role.WOLF_CUB]: [NightActionType.WEREWOLF_KILL],
  [Role.KNIGHT]: [NightActionType.KNIGHT_CHALLENGE],
  [Role.VILLAGER]: [],
  [Role.IDIOT]: [],
  [Role.ELDER]: [],
  [Role.TANNER]: [],
};

export class ActionValidator {
  validate(action: NightAction, context: ValidationContext): ValidationResult {
    // Check if actor is alive
    if (!context.actor.isAlive) {
      return { valid: false, error: 'Dead players cannot perform actions' };
    }

    // Check if action is valid for the phase
    if (!this.isValidPhase(action.type, context.phase)) {
      return {
        valid: false,
        error: `Action ${action.type} cannot be performed during ${context.phase}`,
      };
    }

    // Check if actor has the ability for this action
    const allowedActions = ROLE_ACTION_MAP[context.actor.role] ?? [];
    if (!allowedActions.includes(action.type)) {
      return {
        valid: false,
        error: `Role ${context.actor.role} cannot perform action ${action.type}`,
      };
    }

    // Check if actor already submitted this action type this round
    const alreadyActed = context.previousActions.some(
      (a) => a.actorId === context.actor.id && a.type === action.type,
    );
    if (alreadyActed) {
      return { valid: false, error: 'You have already performed this action this round' };
    }

    // Check target validity
    if (action.targetId) {
      if (!context.target) {
        return { valid: false, error: 'Target player not found' };
      }
      if (!context.target.isAlive) {
        return { valid: false, error: 'Cannot target a dead player' };
      }
    }

    // Role-specific validations
    return this.validateRoleSpecific(action, context);
  }

  private isValidPhase(actionType: NightActionType, phase: GamePhase): boolean {
    const nightActions = [
      NightActionType.WEREWOLF_KILL,
      NightActionType.SEER_INVESTIGATE,
      NightActionType.DOCTOR_PROTECT,
      NightActionType.WITCH_HEAL,
      NightActionType.WITCH_POISON,
      NightActionType.GUARD_PROTECT,
      NightActionType.FORTUNE_TELLER_INVESTIGATE,
      NightActionType.DEFENDER_PROTECT,
      NightActionType.ALPHA_CONVERT,
      NightActionType.WHITE_WEREWOLF_KILL,
      NightActionType.BEAUTY_CHARM,
      NightActionType.LITTLE_GIRL_PEEK,
    ];

    const night0Actions = [NightActionType.CUPID_LINK, NightActionType.SEER_INVESTIGATE];
    const dayActions = [NightActionType.KNIGHT_CHALLENGE];
    const deathTriggerActions = [NightActionType.HUNTER_SHOOT];

    if (phase === GamePhase.NIGHT_0) {
      return night0Actions.includes(actionType) || nightActions.includes(actionType);
    }
    if (phase === GamePhase.NIGHT) {
      return nightActions.includes(actionType);
    }
    if (phase === GamePhase.DAY_DISCUSSION || phase === GamePhase.DAY_VOTING) {
      return dayActions.includes(actionType);
    }
    if (deathTriggerActions.includes(actionType)) {
      return true; // Hunter can shoot whenever they die
    }

    return false;
  }

  private validateRoleSpecific(action: NightAction, context: ValidationContext): ValidationResult {
    switch (action.type) {
      case NightActionType.DOCTOR_PROTECT:
        // Doctor can't protect the same player on consecutive nights
        if (action.targetId && context.previousProtectedId === action.targetId) {
          return {
            valid: false,
            error: 'Doctor cannot protect the same player on consecutive nights',
          };
        }
        return { valid: true };

      case NightActionType.GUARD_PROTECT:
        // Guard can't protect the same player consecutively and can't self-protect
        if (action.targetId === context.actor.id) {
          return { valid: false, error: 'Guard cannot protect themselves' };
        }
        if (action.targetId && context.previousProtectedId === action.targetId) {
          return {
            valid: false,
            error: 'Guard cannot protect the same player on consecutive nights',
          };
        }
        return { valid: true };

      case NightActionType.WITCH_HEAL:
        if (context.witchHealUsed) {
          return { valid: false, error: 'Witch has already used their heal potion' };
        }
        return { valid: true };

      case NightActionType.WITCH_POISON:
        if (context.witchPoisonUsed) {
          return { valid: false, error: 'Witch has already used their poison potion' };
        }
        return { valid: true };

      case NightActionType.KNIGHT_CHALLENGE:
        if (context.knightChallengeUsed) {
          return { valid: false, error: 'Knight has already used their challenge' };
        }
        return { valid: true };

      case NightActionType.WEREWOLF_KILL:
        // Werewolves can't target other werewolves (except White WW)
        if (
          context.target &&
          context.target.team === 'WEREWOLF' &&
          context.target.role !== Role.WHITE_WEREWOLF
        ) {
          return { valid: false, error: 'Werewolves cannot target other werewolves' };
        }
        return { valid: true };

      case NightActionType.ALPHA_CONVERT:
        // Can only convert village team
        if (context.target && context.target.team !== 'VILLAGE') {
          return { valid: false, error: 'Alpha can only convert village members' };
        }
        return { valid: true };

      case NightActionType.WHITE_WEREWOLF_KILL:
        // Can only target werewolves, only on even rounds
        if (context.round % 2 !== 0) {
          return {
            valid: false,
            error: 'White Werewolf can only kill on even-numbered rounds',
          };
        }
        if (context.target && context.target.team !== 'WEREWOLF') {
          return {
            valid: false,
            error: 'White Werewolf can only target werewolves',
          };
        }
        return { valid: true };

      default:
        return { valid: true };
    }
  }
}
