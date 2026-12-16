import { Role, Team, NightActionType, GamePhase } from '@warewolf-party/shared';

import { BaseRole, type RolePlayer } from './BaseRole';

export class SeerRole extends BaseRole {
  readonly role = Role.SEER;
  readonly team = Team.VILLAGE;
  readonly nightOrder = 40;

  canAct(player: RolePlayer, phase: string, _round: number): boolean {
    return (
      player.isAlive &&
      (phase === GamePhase.NIGHT || phase === GamePhase.NIGHT_0)
    );
  }

  getActionPrompt(_player: RolePlayer): string {
    return 'Choose a player to investigate. You will learn their alignment.';
  }

  getAvailableActions(): NightActionType[] {
    return [NightActionType.SEER_INVESTIGATE];
  }
}
