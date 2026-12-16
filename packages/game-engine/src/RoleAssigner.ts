import {
  type RoleConfig,
  Role,
  Team,
  Edition,
  BALANCE,
  PLAYER_LIMITS,
  requireValue,
} from '@warewolf-party/shared';

export interface RoleAssignment {
  playerId: string;
  role: Role;
  team: Team;
}

const ROLE_TEAM_MAP: Record<Role, Team> = {
  [Role.VILLAGER]: Team.VILLAGE,
  [Role.CURSED_VILLAGER]: Team.VILLAGE,
  [Role.VIGILANTE]: Team.VILLAGE,
  [Role.FOOL]: Team.FOOL,
  [Role.MILLER]: Team.VILLAGE,
  [Role.DISEASED_VILLAGER]: Team.VILLAGE,
  [Role.SEER]: Team.VILLAGE,
  [Role.DOCTOR]: Team.VILLAGE,
  [Role.HUNTER]: Team.VILLAGE,
  [Role.WITCH]: Team.VILLAGE,
  [Role.CUPID]: Team.VILLAGE,
  [Role.GUARD]: Team.VILLAGE,
  [Role.LITTLE_GIRL]: Team.VILLAGE,
  [Role.IDIOT]: Team.VILLAGE,
  [Role.ELDER]: Team.VILLAGE,
  [Role.KNIGHT]: Team.VILLAGE,
  [Role.FORTUNE_TELLER]: Team.VILLAGE,
  [Role.DEFENDER]: Team.VILLAGE,
  [Role.WEREWOLF]: Team.WEREWOLF,
  [Role.ALPHA_WEREWOLF]: Team.WEREWOLF,
  [Role.WHITE_WEREWOLF]: Team.WHITE_WEREWOLF,
  [Role.BEAUTY_WEREWOLF]: Team.WEREWOLF,
  [Role.WOLF_CUB]: Team.WEREWOLF,
  [Role.TANNER]: Team.TANNER,
};

export class RoleAssigner {
  assign(playerIds: string[], edition: Edition, customRoles?: RoleConfig[]): RoleAssignment[] {
    const playerCount = playerIds.length;

    if (playerCount < PLAYER_LIMITS.MIN_PLAYERS) {
      throw new Error(`Need at least ${PLAYER_LIMITS.MIN_PLAYERS} players`);
    }
    if (playerCount > PLAYER_LIMITS.MAX_PLAYERS) {
      throw new Error(`Maximum ${PLAYER_LIMITS.MAX_PLAYERS} players allowed`);
    }

    let roles: Role[];

    if (customRoles && customRoles.length > 0) {
      roles = this.fromCustomConfig(customRoles, playerCount);
    } else if (edition === Edition.NORMAL) {
      roles = this.generateNormalRoles(playerCount);
    } else {
      roles = this.generateExtendedRoles(playerCount);
    }

    // Shuffle players
    const shuffledPlayerIds = this.shuffle([...playerIds]);

    return shuffledPlayerIds.map((playerId, index) => ({
      playerId,
      role: requireValue(roles[index]),
      team: ROLE_TEAM_MAP[requireValue(roles[index])] ?? Team.VILLAGE,
    }));
  }

  private generateNormalRoles(playerCount: number): Role[] {
    const roles: Role[] = [];

    // Calculate werewolf count (1 per 3-4 players)
    const werewolfCount = Math.max(
      PLAYER_LIMITS.MIN_WEREWOLVES,
      Math.floor(playerCount * BALANCE.WEREWOLF_RATIO_MIN + 0.5),
    );

    // Always include Seer + Doctor
    roles.push(Role.SEER);
    roles.push(Role.DOCTOR);

    // Add Hunter if 8+ players
    if (playerCount >= 8) {
      roles.push(Role.HUNTER);
    }

    // Add werewolves
    for (let i = 0; i < werewolfCount; i++) {
      roles.push(Role.WEREWOLF);
    }

    // Fill remaining with Villagers
    while (roles.length < playerCount) {
      roles.push(Role.VILLAGER);
    }

    return this.shuffle(roles);
  }

  private generateExtendedRoles(playerCount: number): Role[] {
    const roles: Role[] = [];

    const werewolfCount = Math.max(
      PLAYER_LIMITS.MIN_WEREWOLVES,
      Math.floor(playerCount * BALANCE.WEREWOLF_RATIO_MIN + 0.5),
    );

    // Core village roles
    roles.push(Role.SEER);
    roles.push(Role.DOCTOR);
    roles.push(Role.HUNTER);

    // Extended village roles based on player count
    if (playerCount >= 8) roles.push(Role.WITCH);
    if (playerCount >= 10) roles.push(Role.GUARD);
    if (playerCount >= 12) roles.push(Role.CUPID);
    if (playerCount >= 14) roles.push(Role.ELDER);
    if (playerCount >= 16) roles.push(Role.KNIGHT);

    // Werewolf roles
    roles.push(Role.WEREWOLF); // At least one basic werewolf
    if (werewolfCount >= 2) roles.push(Role.ALPHA_WEREWOLF);
    for (
      let i = roles.filter((r) => ROLE_TEAM_MAP[r] === Team.WEREWOLF).length;
      i < werewolfCount;
      i++
    ) {
      roles.push(Role.WEREWOLF);
    }

    // Neutral roles for larger games
    if (playerCount >= 12) roles.push(Role.TANNER);

    // Fill remaining with Villagers
    while (roles.length < playerCount) {
      roles.push(Role.VILLAGER);
    }

    return this.shuffle(roles);
  }

  private fromCustomConfig(customRoles: RoleConfig[], playerCount: number): Role[] {
    const roles: Role[] = [];

    for (const config of customRoles) {
      for (let i = 0; i < config.count; i++) {
        roles.push(config.role);
      }
    }

    if (roles.length > playerCount) {
      throw new Error(`Too many roles configured (${roles.length}) for ${playerCount} players`);
    }

    // Fill remaining with Villagers
    while (roles.length < playerCount) {
      roles.push(Role.VILLAGER);
    }

    // Validate balance
    const wwCount = roles.filter((r) => ROLE_TEAM_MAP[r] === Team.WEREWOLF).length;
    if (wwCount === 0) {
      throw new Error('Must have at least one werewolf');
    }

    return this.shuffle(roles);
  }

  private shuffle<T>(array: T[]): T[] {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [requireValue(shuffled[j]), requireValue(shuffled[i])];
    }
    return shuffled;
  }
}
