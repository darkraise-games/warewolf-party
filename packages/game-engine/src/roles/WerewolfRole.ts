import { Role, Team, NightActionType, GamePhase } from '@warewolf-party/shared';

import { BaseRole, type RolePlayer } from './BaseRole';

export class WerewolfRole extends BaseRole {
  readonly role = Role.WEREWOLF;
  readonly team = Team.WEREWOLF;
  readonly nightOrder = 30;

  canAct(player: RolePlayer, phase: string, _round: number): boolean {
    return player.isAlive && phase === GamePhase.NIGHT;
  }

  getActionPrompt(_player: RolePlayer): string {
    return 'Vote with your pack to choose a victim for tonight.';
  }

  getAvailableActions(): NightActionType[] {
    return [NightActionType.WEREWOLF_KILL];
  }
}
