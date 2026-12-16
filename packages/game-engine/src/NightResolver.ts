import {
  type Death,
  DeathCause,
  type Investigation,
  type NightAction,
  NightActionType,
  type NightResolutionResult,
  type GameAnnouncement,
  type Conversion,
  Role,
  Team,
  NIGHT_ORDER,
} from '@warewolf-party/shared';

export interface NightPlayerState {
  id: string;
  role: Role;
  team: Team;
  isAlive: boolean;
  statusEffects: Array<{ type: string; data?: Record<string, unknown> }>;
}

export interface NightContext {
  round: number;
  players: NightPlayerState[];
  actions: NightAction[];
  previousProtectedId?: string | null;
  witchHealUsed?: boolean;
  witchPoisonUsed?: boolean;
  elderHasExtraLife?: boolean;
  wolfCubDied?: boolean;
}

export class NightResolver {
  resolve(context: NightContext): NightResolutionResult {
    const deaths: Death[] = [];
    const protections: string[] = [];
    const investigations: Investigation[] = [];
    const conversions: Conversion[] = [];
    const announcements: GameAnnouncement[] = [];

    // Sort actions by night order
    const sortedActions = this.sortActions(context.actions);

    // Track state during resolution
    let werewolfTargetId: string | null = null;
    let whiteWWTargetId: string | null = null;
    const protectedIds = new Set<string>();
    let healedId: string | null = null;
    let poisonedId: string | null = null;

    // Step 1: White Werewolf kill (even rounds only)
    if (context.round % 2 === 0) {
      const whiteWWAction = sortedActions.find(
        (a) => a.type === NightActionType.WHITE_WEREWOLF_KILL,
      );
      if (whiteWWAction?.targetId) {
        whiteWWTargetId = whiteWWAction.targetId;
      }
    }

    // Step 2: Alpha Werewolf conversion
    const alphaAction = sortedActions.find(
      (a) => a.type === NightActionType.ALPHA_CONVERT,
    );
    if (alphaAction?.targetId) {
      const target = context.players.find((p) => p.id === alphaAction.targetId);
      if (target && target.team === Team.VILLAGE) {
        conversions.push({
          converterId: alphaAction.actorId,
          targetId: alphaAction.targetId,
          fromRole: target.role,
          toRole: Role.WEREWOLF,
        });
      }
    }

    // Step 3: Werewolf collective kill
    const wwKillAction = sortedActions.find(
      (a) => a.type === NightActionType.WEREWOLF_KILL,
    );
    if (wwKillAction?.targetId) {
      werewolfTargetId = wwKillAction.targetId;
    }

    // Step 4: Seer/Fortune Teller investigation
    const seerAction = sortedActions.find(
      (a) => a.type === NightActionType.SEER_INVESTIGATE,
    );
    if (seerAction?.targetId) {
      const target = context.players.find((p) => p.id === seerAction.targetId);
      if (target) {
        // Beauty Werewolf appears as village
        const isCharmed = target.statusEffects?.some((e) => e.type === 'charmed');
        const result = isCharmed ? Team.VILLAGE : target.team;
        investigations.push({
          investigatorId: seerAction.actorId,
          targetId: seerAction.targetId,
          result: result === Team.WEREWOLF ? Team.WEREWOLF : Team.VILLAGE,
        });
      }
    }

    const ftAction = sortedActions.find(
      (a) => a.type === NightActionType.FORTUNE_TELLER_INVESTIGATE,
    );
    if (ftAction?.targetId) {
      const target = context.players.find((p) => p.id === ftAction.targetId);
      if (target) {
        investigations.push({
          investigatorId: ftAction.actorId,
          targetId: ftAction.targetId,
          result: target.team === Team.WEREWOLF ? Team.WEREWOLF : Team.VILLAGE,
        });
      }
    }

    // Step 5: Guard/Doctor/Defender protection
    const guardAction = sortedActions.find(
      (a) => a.type === NightActionType.GUARD_PROTECT,
    );
    if (guardAction?.targetId) {
      protectedIds.add(guardAction.targetId);
      protections.push(guardAction.targetId);
    }

    const doctorAction = sortedActions.find(
      (a) => a.type === NightActionType.DOCTOR_PROTECT,
    );
    if (doctorAction?.targetId) {
      protectedIds.add(doctorAction.targetId);
      protections.push(doctorAction.targetId);
    }

    const defenderAction = sortedActions.find(
      (a) => a.type === NightActionType.DEFENDER_PROTECT,
    );
    if (defenderAction?.targetId) {
      protectedIds.add(defenderAction.targetId);
      protections.push(defenderAction.targetId);
    }

    // Step 6 & 7: Witch sees deaths and can heal/poison
    const witchHealAction = sortedActions.find(
      (a) => a.type === NightActionType.WITCH_HEAL,
    );
    if (witchHealAction?.targetId && !context.witchHealUsed) {
      healedId = witchHealAction.targetId;
    }

    const witchPoisonAction = sortedActions.find(
      (a) => a.type === NightActionType.WITCH_POISON,
    );
    if (witchPoisonAction?.targetId && !context.witchPoisonUsed) {
      poisonedId = witchPoisonAction.targetId;
    }

    // Step 8: Calculate final deaths

    // White Werewolf kill (always succeeds against werewolves)
    if (whiteWWTargetId) {
      const target = context.players.find((p) => p.id === whiteWWTargetId);
      if (target?.isAlive) {
        deaths.push({
          playerId: whiteWWTargetId,
          cause: DeathCause.WHITE_WEREWOLF_KILL,
          killedBy: sortedActions.find(
            (a) => a.type === NightActionType.WHITE_WEREWOLF_KILL,
          )?.actorId ?? null,
        });
      }
    }

    // Werewolf kill (blocked by protection or witch heal)
    if (werewolfTargetId) {
      const isProtected = protectedIds.has(werewolfTargetId);
      const isHealed = healedId === werewolfTargetId;

      // Elder survives first werewolf attack
      const target = context.players.find((p) => p.id === werewolfTargetId);
      const isElder = target?.role === Role.ELDER && context.elderHasExtraLife !== false;

      if (!isProtected && !isHealed && !isElder) {
        deaths.push({
          playerId: werewolfTargetId,
          cause: DeathCause.WEREWOLF_KILL,
          killedBy: wwKillAction?.actorId ?? null,
        });
      } else if (isElder) {
        // Elder used their extra life
        announcements.push({
          type: 'ELDER_SURVIVED',
          message: 'The Elder survived the attack!',
        });
      }
    }

    // Witch poison
    if (poisonedId) {
      const alreadyDead = deaths.some((d) => d.playerId === poisonedId);
      if (!alreadyDead) {
        deaths.push({
          playerId: poisonedId,
          cause: DeathCause.WITCH_POISON,
          killedBy: witchPoisonAction?.actorId ?? null,
        });
      }
    }

    // Step 9: Process deaths + generate announcements
    if (deaths.length === 0) {
      announcements.push({
        type: 'PEACEFUL_NIGHT',
        message: 'The village wakes up. Nobody died during the night.',
      });
    } else {
      deaths.forEach((death) => {
        const player = context.players.find((p) => p.id === death.playerId);
        announcements.push({
          type: 'DEATH',
          message: `${player?.id ?? 'A player'} was found dead.`,
          data: { playerId: death.playerId, cause: death.cause },
        });
      });
    }

    return {
      deaths,
      protections,
      investigations,
      conversions,
      announcements,
    };
  }

  private sortActions(actions: NightAction[]): NightAction[] {
    const orderMap: Record<string, number> = NIGHT_ORDER;
    return [...actions].sort((a, b) => {
      const orderA = orderMap[a.type] ?? 999;
      const orderB = orderMap[b.type] ?? 999;
      return orderA - orderB;
    });
  }
}
