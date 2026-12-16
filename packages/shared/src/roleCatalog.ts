import { Role, Team, RoleCategory, Edition, NightActionType } from './enums';
import type { RoleConfig, RoleDefinition } from './types';

export const ROLE_CATALOG: RoleDefinition[] = [
  {
    id: 'diseased-villager',
    name: 'Diseased Villager',
    role: Role.DISEASED_VILLAGER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Help the village eliminate wolves. If effective collective pack damage kills you, the pack skips both collective attacks next night. Healing, protection, conversion, poison-only and linked-only deaths do not trigger it; independent wolf powers remain available. Elder suppression removes this passive.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'cursed-villager',
    name: 'Cursed Villager',
    role: Role.CURSED_VILLAGER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Help the village eliminate wolves. An effective pack hit converts you to Werewolf instead of killing you; investigations see your new faction and you join the pack next night. Protection, healing and Elder suppression prevent this passive. Independent damage can still kill you at the same dawn.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'vigilante',
    name: 'Vigilante',
    role: Role.VIGILANTE,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Help the village eliminate wolves. Once per match, shoot another living player at night. Skip preserves your charge; an accepted shot spends it even when Defender blocks it. Killing a non-wolf after conversion also kills you as recoil. Doctor, Guard and healing do not stop the shot. Elder suppression or conversion removes future shots.',
    abilities: [
      {
        name: 'Shoot',
        description:
          'Confirm one independent nightly shot, or skip to preserve the charge. A non-wolf effective kill causes recoil.',
        actionType: NightActionType.VIGILANTE_SHOOT,
        usesPerGame: 1,
        isPassive: false,
      },
    ],
    nightOrder: 40,
  },
  {
    id: 'fool',
    name: 'Fool',
    role: Role.FOOL,
    team: Team.FOOL,
    category: RoleCategory.NEUTRAL,
    edition: Edition.EXTENDED,
    description:
      'Win alone only by being the primary village vote execution in round two or later. Round-one execution kills you normally. Night attacks, poison, shots, challenges and linked deaths never win. You have no Idiot immunity; Elder village suppression does not change your neutral objective.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'miller',
    name: 'Miller',
    role: Role.MILLER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Help the village eliminate wolves. Seer sees you as Werewolf while your Miller passive is active. Pair comparisons use your true faction; you never gain pack access. Elder suppression removes the deception.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'villager',
    name: 'Villager',
    role: Role.VILLAGER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.NORMAL,
    description: 'A regular villager with no special abilities. Use your wits and vote wisely.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'seer',
    name: 'Seer',
    role: Role.SEER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.NORMAL,
    description: 'Each night, investigate one player to learn their alignment.',
    abilities: [
      {
        name: 'Investigate',
        description: 'Choose a player to learn if they are Village or Werewolf.',
        actionType: NightActionType.SEER_INVESTIGATE,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 40,
  },
  {
    id: 'doctor',
    name: 'Doctor',
    role: Role.DOCTOR,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.NORMAL,
    description:
      'Each night, protect one player from being killed. Cannot protect the same player on consecutive nights.',
    abilities: [
      {
        name: 'Protect',
        description: 'Choose a player to protect from werewolf attacks tonight.',
        actionType: NightActionType.DOCTOR_PROTECT,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 50,
  },
  {
    id: 'hunter',
    name: 'Hunter',
    role: Role.HUNTER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.NORMAL,
    description: 'When you die, you may immediately shoot and kill one other player.',
    abilities: [
      {
        name: 'Revenge Shot',
        description: 'When you die, choose one player to take with you.',
        actionType: NightActionType.HUNTER_SHOOT,
        usesPerGame: 1,
        isPassive: false,
      },
    ],
    nightOrder: 0,
  },
  {
    id: 'werewolf',
    name: 'Werewolf',
    role: Role.WEREWOLF,
    team: Team.WEREWOLF,
    category: RoleCategory.WEREWOLF,
    edition: Edition.NORMAL,
    description: 'Each night, vote with other werewolves to kill one villager.',
    abilities: [
      {
        name: 'Kill',
        description: 'Vote with your pack to choose a victim.',
        actionType: NightActionType.WEREWOLF_KILL,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 30,
  },
  {
    id: 'witch',
    name: 'Witch',
    role: Role.WITCH,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description: 'Has one heal potion and one poison potion for the entire game.',
    abilities: [
      {
        name: 'Heal',
        description: "Save the werewolves' victim tonight.",
        actionType: NightActionType.WITCH_HEAL,
        usesPerGame: 1,
        isPassive: false,
      },
      {
        name: 'Poison',
        description: 'Kill one player tonight.',
        actionType: NightActionType.WITCH_POISON,
        usesPerGame: 1,
        isPassive: false,
      },
    ],
    nightOrder: 70,
  },
  {
    id: 'cupid',
    name: 'Cupid',
    role: Role.CUPID,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'On Night 0, choose two players to become Lovers. If one dies, the other dies too.',
    abilities: [
      {
        name: 'Link',
        description: 'Choose two players to become Lovers.',
        actionType: NightActionType.CUPID_LINK,
        usesPerGame: 1,
        isPassive: false,
      },
    ],
    nightOrder: 5,
  },
  {
    id: 'guard',
    name: 'Guard',
    role: Role.GUARD,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Protect one player each night. Cannot protect the same player consecutively or yourself.',
    abilities: [
      {
        name: 'Guard',
        description: 'Choose a player to protect tonight.',
        actionType: NightActionType.GUARD_PROTECT,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 50,
  },
  {
    id: 'little-girl',
    name: 'Lookout',
    role: Role.LITTLE_GIRL,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description: 'Can peek during the werewolf phase but risks being caught (30% chance).',
    abilities: [
      {
        name: 'Peek',
        description: 'Peek at what the werewolves are doing.',
        actionType: NightActionType.LITTLE_GIRL_PEEK,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 100,
  },
  {
    id: 'idiot',
    name: 'Idiot',
    role: Role.IDIOT,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description: 'Survives the first village vote elimination but loses voting rights.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'elder',
    name: 'Elder',
    role: Role.ELDER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Survives the first werewolf attack. If voted out, all village special powers are disabled.',
    abilities: [],
    nightOrder: 0,
  },
  {
    id: 'knight',
    name: 'Knight',
    role: Role.KNIGHT,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'One-time ability to challenge a player during the day. Both die if the target is not a werewolf.',
    abilities: [
      {
        name: 'Challenge',
        description: 'Challenge a player - if they are not a werewolf, both die.',
        actionType: NightActionType.KNIGHT_CHALLENGE,
        usesPerGame: 1,
        isPassive: false,
      },
    ],
    nightOrder: 0,
  },
  {
    id: 'fortune-teller',
    name: 'Fortune Teller',
    role: Role.FORTUNE_TELLER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Compare the real factions of two distinct other living players at dawn; Defender shielding gives no result.',
    abilities: [
      {
        name: 'Investigate',
        description: 'Choose two distinct other living players, or skip.',
        actionType: NightActionType.FORTUNE_TELLER_INVESTIGATE,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 40,
  },
  {
    id: 'defender',
    name: 'Defender',
    role: Role.DEFENDER,
    team: Team.VILLAGE,
    category: RoleCategory.VILLAGE,
    edition: Edition.EXTENDED,
    description:
      'Shield another living player from hostile night effects and investigations; cannot repeat the previous target. Skip resets the restriction.',
    abilities: [
      {
        name: 'Defend',
        description: 'Choose a player to defend tonight.',
        actionType: NightActionType.DEFENDER_PROTECT,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 50,
  },
  {
    id: 'alpha-werewolf',
    name: 'Alpha Werewolf',
    role: Role.ALPHA_WEREWOLF,
    team: Team.WEREWOLF,
    category: RoleCategory.WEREWOLF,
    edition: Edition.EXTENDED,
    description: 'Can convert one villager to a werewolf once per game.',
    abilities: [
      {
        name: 'Convert',
        description: 'Convert a villager to a werewolf.',
        actionType: NightActionType.ALPHA_CONVERT,
        usesPerGame: 1,
        isPassive: false,
      },
      {
        name: 'Kill',
        description: 'Vote with your pack to choose a victim.',
        actionType: NightActionType.WEREWOLF_KILL,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 20,
  },
  {
    id: 'white-werewolf',
    name: 'White Werewolf',
    role: Role.WHITE_WEREWOLF,
    team: Team.WHITE_WEREWOLF,
    category: RoleCategory.WEREWOLF,
    edition: Edition.EXTENDED,
    description: 'Kills a werewolf every other night. Wins by being the last one standing.',
    abilities: [
      {
        name: 'Assassinate',
        description: 'Kill a fellow werewolf.',
        actionType: NightActionType.WHITE_WEREWOLF_KILL,
        usesPerGame: null,
        isPassive: false,
      },
      {
        name: 'Kill',
        description: 'Vote with your pack to choose a victim.',
        actionType: NightActionType.WEREWOLF_KILL,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 10,
  },
  {
    id: 'beauty-werewolf',
    name: 'Beauty Werewolf',
    role: Role.BEAUTY_WEREWOLF,
    team: Team.WEREWOLF,
    category: RoleCategory.WEREWOLF,
    edition: Edition.EXTENDED,
    description:
      'Once per match, charm another living player. When Beauty dies, the linked player dies; the reverse does not apply. Defender blocks creation.',
    abilities: [
      {
        name: 'Charm',
        description: 'Create one directed death link, or skip without spending the charge.',
        actionType: NightActionType.BEAUTY_CHARM,
        usesPerGame: 1,
        isPassive: false,
      },
      {
        name: 'Kill',
        description: 'Vote with your pack to choose a victim.',
        actionType: NightActionType.WEREWOLF_KILL,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 90,
  },
  {
    id: 'wolf-cub',
    name: 'Wolf Cub',
    role: Role.WOLF_CUB,
    team: Team.WEREWOLF,
    category: RoleCategory.WEREWOLF,
    edition: Edition.EXTENDED,
    description: 'On death, werewolves get a double kill next night.',
    abilities: [
      {
        name: 'Kill',
        description: 'Vote with your pack to choose a victim.',
        actionType: NightActionType.WEREWOLF_KILL,
        usesPerGame: null,
        isPassive: false,
      },
    ],
    nightOrder: 30,
  },
  {
    id: 'tanner',
    name: 'Tanner',
    role: Role.TANNER,
    team: Team.TANNER,
    category: RoleCategory.NEUTRAL,
    edition: Edition.EXTENDED,
    description: 'Wins if eliminated by village vote. Has no special abilities.',
    abilities: [],
    nightOrder: 0,
  },
];

export function roleLabel(role: Role): string {
  return ROLE_CATALOG.find((entry) => entry.role === role)?.name ?? role;
}
export function roleDescription(role: Role): string {
  return ROLE_CATALOG.find((entry) => entry.role === role)?.description ?? 'Unknown role.';
}
export function compositionInstructions(roles: readonly RoleConfig[]): string {
  return [
    'Roles are assigned privately when the host starts. Villagers discuss and vote by day.',
    ...roles
      .filter((entry) => entry.count > 0)
      .map((entry) => {
        const metadata = ROLE_CATALOG.find((value) => value.role === entry.role);
        return metadata ? metadata.name + ': ' + metadata.description : roleLabel(entry.role);
      }),
  ].join(' ');
}
export function victoryPresentation(team: Team): string {
  return {
    [Team.VILLAGE]: 'The village survives.',
    [Team.WEREWOLF]: 'The werewolves prevail.',
    [Team.WHITE_WEREWOLF]: 'The White Werewolf wins alone.',
    [Team.LOVERS]: 'The lovers survive together.',
    [Team.TANNER]: 'The Tanner wins alone.',
    [Team.FOOL]: 'The Fool wins alone.',
  }[team];
}
