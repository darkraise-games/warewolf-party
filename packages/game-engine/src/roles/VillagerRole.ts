import { Role, Team, NightActionType } from '@warewolf-party/shared';

import { BaseRole, type RolePlayer } from './BaseRole';

export class VillagerRole extends BaseRole {
  readonly role = Role.VILLAGER;
  readonly team = Team.VILLAGE;
  readonly nightOrder = 0;

  canAct(_player: RolePlayer, _phase: string, _round: number): boolean {
    return false;
  }

  getActionPrompt(_player: RolePlayer): string {
    return 'You are a Villager. You have no special abilities. Wait for day to vote.';
  }

  getAvailableActions(): NightActionType[] {
    return [];
  }
}
