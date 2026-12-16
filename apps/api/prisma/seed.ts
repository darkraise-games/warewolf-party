import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const ROLE_DEFINITIONS = [
  {
    name: 'VILLAGER',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'NORMAL',
    description: 'A regular villager with no special abilities. Use your wits and vote wisely.',
    abilities: [],
    nightOrder: 0,
  },
  {
    name: 'SEER',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'NORMAL',
    description: 'Each night, investigate one player to learn their alignment.',
    abilities: [{ name: 'Investigate', actionType: 'SEER_INVESTIGATE', usesPerGame: null, isPassive: false }],
    nightOrder: 40,
  },
  {
    name: 'DOCTOR',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'NORMAL',
    description: 'Each night, protect one player from being killed. Cannot protect the same player on consecutive nights.',
    abilities: [{ name: 'Protect', actionType: 'DOCTOR_PROTECT', usesPerGame: null, isPassive: false }],
    nightOrder: 50,
  },
  {
    name: 'HUNTER',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'NORMAL',
    description: 'When you die, you may immediately shoot and kill one other player.',
    abilities: [{ name: 'Revenge Shot', actionType: 'HUNTER_SHOOT', usesPerGame: 1, isPassive: false }],
    nightOrder: 0,
  },
  {
    name: 'WEREWOLF',
    team: 'WEREWOLF',
    category: 'WEREWOLF',
    edition: 'NORMAL',
    description: 'Each night, vote with other werewolves to kill one villager.',
    abilities: [{ name: 'Kill', actionType: 'WEREWOLF_KILL', usesPerGame: null, isPassive: false }],
    nightOrder: 30,
  },
  {
    name: 'WITCH',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Has one heal potion and one poison potion for the entire game.',
    abilities: [
      { name: 'Heal', actionType: 'WITCH_HEAL', usesPerGame: 1, isPassive: false },
      { name: 'Poison', actionType: 'WITCH_POISON', usesPerGame: 1, isPassive: false },
    ],
    nightOrder: 70,
  },
  {
    name: 'CUPID',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'On Night 0, choose two players to become Lovers. If one dies, the other dies too.',
    abilities: [{ name: 'Link', actionType: 'CUPID_LINK', usesPerGame: 1, isPassive: false }],
    nightOrder: 5,
  },
  {
    name: 'GUARD',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Protect one player each night. Cannot protect the same player consecutively or yourself.',
    abilities: [{ name: 'Guard', actionType: 'GUARD_PROTECT', usesPerGame: null, isPassive: false }],
    nightOrder: 50,
  },
  {
    name: 'LITTLE_GIRL',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Can peek during the werewolf phase but risks being caught (30% chance).',
    abilities: [{ name: 'Peek', actionType: 'LITTLE_GIRL_PEEK', usesPerGame: null, isPassive: false }],
    nightOrder: 100,
  },
  {
    name: 'IDIOT',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Survives the first village vote elimination but loses voting rights.',
    abilities: [],
    nightOrder: 0,
  },
  {
    name: 'ELDER',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Survives the first werewolf attack. If voted out, all village special powers are disabled.',
    abilities: [],
    nightOrder: 0,
  },
  {
    name: 'KNIGHT',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'One-time ability to challenge a player during the day. Both die if the target is not a werewolf.',
    abilities: [{ name: 'Challenge', actionType: 'KNIGHT_CHALLENGE', usesPerGame: 1, isPassive: false }],
    nightOrder: 0,
  },
  {
    name: 'FORTUNE_TELLER',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Investigate two adjacent players each night.',
    abilities: [{ name: 'Investigate', actionType: 'FORTUNE_TELLER_INVESTIGATE', usesPerGame: null, isPassive: false }],
    nightOrder: 40,
  },
  {
    name: 'DEFENDER',
    team: 'VILLAGE',
    category: 'VILLAGE',
    edition: 'EXTENDED',
    description: 'Protect one player per night. Cannot self-protect but has no consecutive restriction.',
    abilities: [{ name: 'Defend', actionType: 'DEFENDER_PROTECT', usesPerGame: null, isPassive: false }],
    nightOrder: 50,
  },
  {
    name: 'ALPHA_WEREWOLF',
    team: 'WEREWOLF',
    category: 'WEREWOLF',
    edition: 'EXTENDED',
    description: 'Can convert one villager to a werewolf once per game.',
    abilities: [
      { name: 'Convert', actionType: 'ALPHA_CONVERT', usesPerGame: 1, isPassive: false },
      { name: 'Kill', actionType: 'WEREWOLF_KILL', usesPerGame: null, isPassive: false },
    ],
    nightOrder: 20,
  },
  {
    name: 'WHITE_WEREWOLF',
    team: 'WHITE_WEREWOLF',
    category: 'WEREWOLF',
    edition: 'EXTENDED',
    description: 'Kills a werewolf every other night. Wins by being the last one standing.',
    abilities: [
      { name: 'Assassinate', actionType: 'WHITE_WEREWOLF_KILL', usesPerGame: null, isPassive: false },
      { name: 'Kill', actionType: 'WEREWOLF_KILL', usesPerGame: null, isPassive: false },
    ],
    nightOrder: 10,
  },
  {
    name: 'BEAUTY_WEREWOLF',
    team: 'WEREWOLF',
    category: 'WEREWOLF',
    edition: 'EXTENDED',
    description: 'Charm one player - if they investigate you, they see "Village".',
    abilities: [
      { name: 'Charm', actionType: 'BEAUTY_CHARM', usesPerGame: null, isPassive: false },
      { name: 'Kill', actionType: 'WEREWOLF_KILL', usesPerGame: null, isPassive: false },
    ],
    nightOrder: 90,
  },
  {
    name: 'WOLF_CUB',
    team: 'WEREWOLF',
    category: 'WEREWOLF',
    edition: 'EXTENDED',
    description: 'On death, werewolves get a double kill next night.',
    abilities: [{ name: 'Kill', actionType: 'WEREWOLF_KILL', usesPerGame: null, isPassive: false }],
    nightOrder: 30,
  },
  {
    name: 'TANNER',
    team: 'TANNER',
    category: 'NEUTRAL',
    edition: 'EXTENDED',
    description: 'Wins if eliminated by village vote. Has no special abilities.',
    abilities: [],
    nightOrder: 0,
  },
];

async function main() {
  console.warn('Seeding database...');

  // Seed role references
  for (const role of ROLE_DEFINITIONS) {
    await prisma.roleReference.upsert({
      where: { name: role.name },
      update: role,
      create: role,
    });
  }

  console.warn(`Seeded ${ROLE_DEFINITIONS.length} roles`);

  // Create test users (development only)
  if (process.env.NODE_ENV !== 'production') {
    const bcrypt = await import('bcrypt');

    const testUsers = [
      { username: 'player1', email: 'player1@test.com', displayName: 'Player One' },
      { username: 'player2', email: 'player2@test.com', displayName: 'Player Two' },
      { username: 'player3', email: 'player3@test.com', displayName: 'Player Three' },
      { username: 'player4', email: 'player4@test.com', displayName: 'Player Four' },
      { username: 'player5', email: 'player5@test.com', displayName: 'Player Five' },
      { username: 'player6', email: 'player6@test.com', displayName: 'Player Six' },
      { username: 'player7', email: 'player7@test.com', displayName: 'Player Seven' },
      { username: 'player8', email: 'player8@test.com', displayName: 'Player Eight' },
    ];

    const passwordHash = await bcrypt.hash('Password123', 12);

    for (const user of testUsers) {
      await prisma.user.upsert({
        where: { username: user.username },
        update: {},
        create: {
          ...user,
          passwordHash,
          stats: {
            gamesPlayed: 0,
            gamesWon: 0,
            winRate: 0,
            favoriteRole: null,
            totalKills: 0,
            totalSaves: 0,
            longestStreak: 0,
          },
          settings: {
            language: 'en',
            volume: 80,
            textSize: 'medium',
            colorblindMode: false,
            notifications: true,
            soundEnabled: true,
          },
        },
      });
    }

    console.warn(`Seeded ${testUsers.length} test users`);
  }

  console.warn('Seeding complete!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
