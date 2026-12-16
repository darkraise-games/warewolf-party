import { Role, Team, NightActionType } from '@warewolf-party/shared';

export interface RolePlayer {
  id: string;
  role: Role;
  team: Team;
  isAlive: boolean;
  statusEffects: Array<{ type: string; data?: Record<string, unknown> }>;
}

export abstract class BaseRole {
  abstract readonly role: Role;
  abstract readonly team: Team;
  abstract readonly nightOrder: number;

  abstract canAct(player: RolePlayer, phase: string, round: number): boolean;

  abstract getActionPrompt(player: RolePlayer): string;

  abstract getAvailableActions(): NightActionType[];

  hasAction(): boolean {
    return this.getAvailableActions().length > 0;
  }
}
