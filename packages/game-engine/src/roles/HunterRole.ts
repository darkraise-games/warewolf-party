import { Role, Team, NightActionType } from '@warewolf-party/shared';

import { BaseRole, type RolePlayer } from './BaseRole';

export class HunterRole extends BaseRole {
  readonly role = Role.HUNTER;
  readonly team = Team.VILLAGE;
  readonly nightOrder = 0;

  canAct(player: RolePlayer, _phase: string, _round: number): boolean {
    // Hunter acts on death, not during normal phases
    return !player.isAlive;
  }

  getActionPrompt(_player: RolePlayer): string {
    return 'You have been killed! Choose one player to shoot as your dying act.';
  }

  getAvailableActions(): NightActionType[] {
    return [NightActionType.HUNTER_SHOOT];
  }
}
