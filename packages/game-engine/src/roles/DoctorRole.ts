import { Role, Team, NightActionType, GamePhase } from '@warewolf-party/shared';

import { BaseRole, type RolePlayer } from './BaseRole';

export class DoctorRole extends BaseRole {
  readonly role = Role.DOCTOR;
  readonly team = Team.VILLAGE;
  readonly nightOrder = 50;

  canAct(player: RolePlayer, phase: string, _round: number): boolean {
    return player.isAlive && phase === GamePhase.NIGHT;
  }

  getActionPrompt(_player: RolePlayer): string {
    return 'Choose a player to protect tonight. They will survive a werewolf attack.';
  }

  getAvailableActions(): NightActionType[] {
    return [NightActionType.DOCTOR_PROTECT];
  }
}
