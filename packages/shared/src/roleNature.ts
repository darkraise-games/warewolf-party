import { Role } from './enums';
export function isPackRole(role: Role | null): boolean {
  return [
    Role.WEREWOLF,
    Role.WOLF_CUB,
    Role.BEAUTY_WEREWOLF,
    Role.ALPHA_WEREWOLF,
    Role.WHITE_WEREWOLF,
  ].some((candidate) => candidate === role);
}
export const isWolfNature = isPackRole;
