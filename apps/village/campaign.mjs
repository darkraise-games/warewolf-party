import { isPackRole } from '@warewolf-party/shared';
import { publicRecord } from './evidence.mjs';

export const guestStages = 10;

const goals = {
  expose: 'Use Saw wolf to name a real wolf.',
  two: 'Search two different landmarks.',
  vote: 'Vote for a wolf at least once.',
  mill: 'Search the mill for tracks.',
  pledge: 'Keep a voting pledge and break none.',
  lovers: 'Keep both Lovers alive.',
  compare: 'Compare three different people in total.',
  inn: 'Search the inn for tracks.',
  chapel: 'Search the chapel for tracks.',
  pack: 'Finish with another wolf alive.',
  three: 'Search all three landmarks.',
};

// A continuous itinerary. The village ID is independent of the page number.
export const chapters = [
  {
    village: 0,
    title: 'The silent bell',
    story:
      'I woke beside a dying fire with thirty blank pages and no name. Heat drew a warning from the paper. “Find the first lie. Before the last fire dies.”',
    ending:
      'The bell keeper rang for dawn. Only the fire answered, in a little girl’s voice. “My father had hands yesterday.” A wet paw print stained my book.',
    deck: 'classic',
    seats: 6,
    role: 'SEER',
    goal: 'expose',
    difficulty: 0,
    explore: false,
  },
  {
    village: 1,
    title: 'Upstream',
    story:
      'Upstream I found the girl, Nell, nursing a feverish wolf. He held out a paw for me to bandage. A wedding ring cut into it.',
    ending:
      'Nell told me the council had called her father a beast. He still had hands when they voted. He lost them when the clerk read the verdict by the fire.',
    deck: 'classic',
    seats: 8,
    role: 'DOCTOR',
    goal: 'two',
    difficulty: 0,
    explore: true,
  },
  {
    village: 3,
    title: 'The empty berth',
    story:
      'A boat arrived with thirty clay pots and no crew. A live coal glowed in each pot. Nell knew the stamp on the lids.',
    ending:
      'Her father had carried the first coals from Briarwatch. Thirty villages had sworn to try the accused by the light of one fire.',
    deck: 'hunter',
    seats: 8,
    role: 'HUNTER',
    goal: 'vote',
    difficulty: 0,
    explore: false,
  },
  {
    village: 25,
    title: 'Midnight flour',
    story:
      'The miller spread flour around the hearth before council. “Watch the floor,” she whispered. “Nobody watches the floor.”',
    ending:
      'A line of boot prints led to the clerk’s chair. Paw prints led away. In the flour I found a brass button still warm from a coat.',
    deck: 'witch',
    seats: 8,
    role: 'WITCH',
    goal: 'mill',
    difficulty: 0,
    explore: true,
  },
  {
    village: 4,
    title: 'Borrowed guilt',
    story:
      'Flour on my sleeves. A missing button on my coat. By supper a dozen neighbors swore they had seen me change shape.',
    ending:
      'Nell stepped into the circle. “I saw a frightened person.” The fire spat out my button. For the first time I heard it choke on a verdict.',
    deck: 'miller',
    seats: 8,
    role: 'MILLER',
    goal: 'pledge',
    difficulty: 1,
    explore: false,
  },
  {
    village: 5,
    title: 'The last tree',
    story:
      'Only one apple tree survived the frost. The orchard keeper tied a ribbon to it each time the village forgot a name.',
    ending:
      'I held a ribbon over the flame. A name surfaced in the silk. Two cider makers reached for it at once. “Our mother.”',
    deck: 'guard',
    seats: 8,
    role: 'GUARD',
    goal: 'vote',
    difficulty: 1,
    explore: false,
  },
  {
    village: 7,
    title: 'A shared heartbeat',
    story:
      'Two lovers hid in the cider cellar. One had been accused. The other begged me to tie their wrists together before the hearing.',
    ending:
      'Their thread pulsed like a vein. Across the cellar wall a second heartbeat answered from a wax tablet full of names.',
    deck: 'cupid',
    seats: 8,
    role: 'CUPID',
    goal: 'lovers',
    difficulty: 1,
    explore: false,
  },
  {
    village: 6,
    title: 'Wax witnesses',
    story:
      'Two seals lay in the wax. One stamped a name beside a verdict. The other pressed the witness’s name flat.',
    ending:
      'I warmed the tablet. Under every erased name lay the same instruction. “Read only the charge.” The letters slanted just like mine.',
    deck: 'investigation',
    seats: 8,
    role: 'FORTUNE_TELLER',
    goal: 'compare',
    difficulty: 1,
    explore: false,
  },
  {
    village: 13,
    title: 'Between chimes',
    story:
      'With every chime another face vanished from a family portrait. The last two sisters took turns saying each other’s names.',
    ending:
      'I muffled the bell with my coat. In the silence the younger sister pointed at me. “You used to sit beside the fire with a pen.”',
    deck: 'twilight',
    seats: 9,
    role: 'BELLKEEPER',
    goal: 'two',
    difficulty: 1,
    explore: true,
  },
  {
    village: 12,
    title: 'The tenth page',
    story:
      'The tenth coal burned blue. I traced the route of the boats. Every line ran back to the same seat at the council in Briarwatch.',
    ending:
      'A note rose through the map in my own hand. “I kept the votes. You must keep the voices.” Beneath it was a drawing of a girl sharpening two pens.',
    deck: 'crossroads',
    seats: 9,
    role: 'CARTOGRAPHER',
    goal: 'pledge',
    difficulty: 1,
    explore: false,
  },
  {
    village: 15,
    title: 'Paper voices',
    story:
      'Silk lanterns whispered the names of the dead. One voice knew the scratching sound my pen made when I was afraid.',
    ending:
      '“You were the clerk,” she said. “I sharpened your pens. You promised me we would always write both sides.”',
    deck: 'twilight',
    seats: 10,
    role: 'MEDIUM',
    goal: 'inn',
    difficulty: 1,
    explore: true,
  },
  {
    village: 27,
    title: 'The missing column',
    story:
      'Under the bridge I found my old ledger. The fish had eaten one column clean through. What had I left out?',
    ending:
      'The missing column held the defense of every accused villager. I had recorded only the verdicts.',
    deck: 'crossroads',
    seats: 10,
    role: 'ARCHIVIST',
    goal: 'vote',
    difficulty: 1,
    explore: true,
  },
  {
    village: 14,
    title: 'A floating court',
    story:
      'The island court met in boats. Whenever a witness tried to speak, the council passed a burning bowl across the water to drown out the words.',
    ending:
      'An old boatman called Ivo caught the bowl. His palms were scarred with the shape of a ring. I knew those hands from Nell’s story.',
    deck: 'elder',
    seats: 10,
    role: 'ELDER',
    goal: 'two',
    difficulty: 1,
    explore: true,
  },
  {
    village: 17,
    title: 'A father’s eyes',
    story:
      'I woke on four paws. I knew the pack by scent, and the little girl at the well by the way she whistled through a gap in her teeth.',
    ending:
      'Through Ivo’s eyes I saw Nell offer me a bandage. All that night the pack guarded her door. The village called it a siege.',
    deck: 'pack-intrigue',
    seats: 10,
    role: 'ALPHA_WEREWOLF',
    goal: 'pack',
    difficulty: 1,
    explore: true,
  },
  {
    village: 16,
    title: 'The noon shadow',
    story:
      'At noon Ivo’s shadow still had a tail. He could borrow his hands for an hour each day. He spent it learning to write again.',
    ending:
      'His first words were for the children hiding under the bridge. “I brought the coals. I thought they would keep you warm.”',
    deck: 'protection',
    seats: 10,
    role: 'DEFENDER',
    goal: 'pledge',
    difficulty: 1,
    explore: true,
  },
  {
    village: 18,
    title: 'The price of ink',
    story:
      'A merchant sold ink by the memory. I recognized the blue stains on his scales and asked what I had paid.',
    ending: 'He returned my receipt. I had traded my name to forget the first verdict.',
    deck: 'knight',
    seats: 11,
    role: 'KNIGHT',
    goal: 'chapel',
    difficulty: 1,
    explore: true,
  },
  {
    village: 19,
    title: 'Echo trial',
    story:
      'The cliffs repeated every vote twice. The second voice always belonged to someone who had died before the trial.',
    ending: 'I crossed out the echoes. Without them the first vote was tied.',
    deck: 'investigation',
    seats: 11,
    role: 'SEER',
    goal: 'expose',
    difficulty: 2,
    explore: true,
  },
  {
    village: 28,
    title: 'The casting vote',
    story:
      'The caravan carried a stone ballot heavier than its wagons. My thumbprint was still pressed into the clay.',
    ending:
      'I had broken the tie to save myself. The stone split. Inside lay the nib of a pen sharpened for a left hand.',
    deck: 'vigilante',
    seats: 11,
    role: 'VIGILANTE',
    goal: 'two',
    difficulty: 2,
    explore: true,
  },
  {
    village: 22,
    title: 'Fallen letters',
    story:
      'Under a falling star I dipped the nib in ash. It wrote every lost name except the first. A ferryman lent me a lens.',
    ending: 'In the glass, the missing letters climbed a tower of mist.',
    deck: 'custom',
    seats: 12,
    role: 'CARTOGRAPHER',
    goal: 'vote',
    difficulty: 2,
    explore: true,
    roles: [
      'CARTOGRAPHER',
      'WEREWOLF',
      'WEREWOLF',
      'WOLF_CUB',
      'SEER',
      'GUARD',
      'WITCH',
      'HUNTER',
      'ARCHIVIST',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 23,
    title: 'The witness above',
    story:
      'At the top of the tower a wolf sat reading my book aloud. She turned the pages with her left paw. I knew her voice from the lanterns.',
    ending:
      '“Mara,” I said. The name hurt my mouth. She came close enough to touch. “Do you remember what you told them about me?”',
    deck: 'custom',
    seats: 12,
    role: 'MEDIUM',
    goal: 'inn',
    difficulty: 2,
    explore: true,
    roles: [
      'MEDIUM',
      'WEREWOLF',
      'WEREWOLF',
      'ALPHA_WEREWOLF',
      'BELLKEEPER',
      'CARTOGRAPHER',
      'HUNTER',
      'DOCTOR',
      'ELDER',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 21,
    title: 'Iris ink',
    story:
      'Mara crushed iris petals for ink, as she had on her first day as my apprentice. We held her handwriting over the red flame.',
    ending:
      'A warning surfaced. “The fire makes a sworn lie true.” Below it the elders had written my name as the next accused.',
    deck: 'custom',
    seats: 12,
    role: 'FORTUNE_TELLER',
    goal: 'compare',
    difficulty: 2,
    explore: true,
    roles: [
      'FORTUNE_TELLER',
      'WEREWOLF',
      'WEREWOLF',
      'BEAUTY_WEREWOLF',
      'SEER',
      'WITCH',
      'MILLER',
      'KNIGHT',
      'MEDIUM',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 20,
    title: 'A broken moon',
    story:
      'Under a crimson moon I saw my old shadow fold Mara’s warning into my coat. The elders wanted a wolf by dawn. They offered me a choice.',
    ending:
      'Her name or mine. I felt the weight of the casting vote again. Someone put a pen in my hand.',
    deck: 'custom',
    seats: 13,
    role: 'GUARD',
    goal: 'two',
    difficulty: 2,
    explore: true,
    roles: [
      'GUARD',
      'WEREWOLF',
      'WEREWOLF',
      'WOLF_CUB',
      'CARTOGRAPHER',
      'ARCHIVIST',
      'HUNTER',
      'WITCH',
      'CUPID',
      'MILLER',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 29,
    title: 'The dark hour',
    story:
      'I saw the trial through Mara’s eyes. She spoke until her throat bled. Then I heard my own voice read the record to the fire.',
    ending:
      '“The accused offered no defense.” Five words. Her fingers curled into claws around the pen. I had made the first wolf.',
    deck: 'custom',
    seats: 13,
    role: 'ALPHA_WEREWOLF',
    goal: 'pack',
    difficulty: 2,
    explore: true,
    roles: [
      'ALPHA_WEREWOLF',
      'WEREWOLF',
      'WOLF_CUB',
      'SEER',
      'DOCTOR',
      'KNIGHT',
      'ARCHIVIST',
      'MEDIUM',
      'BELLKEEPER',
      'VIGILANTE',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 11,
    title: 'Names in ice',
    story:
      'Names frozen in the gate began to howl. The ice would open only for the clerk who had sworn the first lie.',
    ending: 'I admitted stealing the testimony. The gate thawed around a tiny brass clapper.',
    deck: 'custom',
    seats: 13,
    role: 'MILLER',
    goal: 'pledge',
    difficulty: 2,
    explore: true,
    roles: [
      'MILLER',
      'WEREWOLF',
      'WEREWOLF',
      'BEAUTY_WEREWOLF',
      'FORTUNE_TELLER',
      'SEER',
      'CUPID',
      'ELDER',
      'DOCTOR',
      'CARTOGRAPHER',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 10,
    title: 'The answering bell',
    story:
      'I fitted the clapper to the winter bell. Each toll brought an answer from a house standing empty for years.',
    ending:
      'Thirty voices asked for a hearing. One belonged to the bell keeper. He had heard Mara speak. I had paid him to ring the bell over her words.',
    deck: 'custom',
    seats: 14,
    role: 'BELLKEEPER',
    goal: 'chapel',
    difficulty: 2,
    explore: true,
    roles: [
      'BELLKEEPER',
      'WEREWOLF',
      'WEREWOLF',
      'WEREWOLF',
      'WOLF_CUB',
      'MEDIUM',
      'CARTOGRAPHER',
      'GUARD',
      'WITCH',
      'HUNTER',
      'ARCHIVIST',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 9,
    title: 'The second shore',
    story:
      'Across the water the dead held council. Some wanted me punished. Others wanted to forget. Their ghostly hands reached for my book.',
    ending:
      'I copied both accounts. For the first time the ink stayed still when someone disagreed.',
    deck: 'custom',
    seats: 14,
    role: 'ARCHIVIST',
    goal: 'vote',
    difficulty: 2,
    explore: true,
    roles: [
      'ARCHIVIST',
      'WEREWOLF',
      'WEREWOLF',
      'WOLF_CUB',
      'ALPHA_WEREWOLF',
      'MEDIUM',
      'HUNTER',
      'MILLER',
      'SEER',
      'GUARD',
      'FORTUNE_TELLER',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 26,
    title: 'The frozen watch',
    story:
      'A sentry had guarded a sealed letter through seven winters. He would surrender it only to a living witness.',
    ending: 'Mara’s letter held my missing name. Below it she had written one word. “Return.”',
    deck: 'custom',
    seats: 15,
    role: 'DEFENDER',
    goal: 'three',
    difficulty: 2,
    explore: true,
    roles: [
      'DEFENDER',
      'WEREWOLF',
      'WEREWOLF',
      'WEREWOLF',
      'BEAUTY_WEREWOLF',
      'CARTOGRAPHER',
      'BELLKEEPER',
      'WITCH',
      'ELDER',
      'HUNTER',
      'SEER',
      'MEDIUM',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 8,
    title: 'The last coal',
    story:
      'Black roots strangled the road. Every fire we passed went dark. Nell carried the last coal against her heart in a clay pot.',
    ending:
      'Through the clay I heard the voices we had carried so far. A trail of sparks led us through the cedars.',
    deck: 'custom',
    seats: 15,
    role: 'WITCH',
    goal: 'two',
    difficulty: 2,
    explore: true,
    roles: [
      'WITCH',
      'WEREWOLF',
      'WEREWOLF',
      'ALPHA_WEREWOLF',
      'WOLF_CUB',
      'MILLER',
      'CUPID',
      'HUNTER',
      'DOCTOR',
      'SEER',
      'FORTUNE_TELLER',
      'ARCHIVIST',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 24,
    title: 'The last mile',
    story:
      'At the edge of Briarwatch a familiar coat hung from a branch. In the pocket lay a clerk’s badge and a blank confession.',
    ending:
      'I put the coat on. The missing button fitted perfectly. In the dark I heard Mara sharpening two pens.',
    deck: 'custom',
    seats: 16,
    role: 'KNIGHT',
    goal: 'pledge',
    difficulty: 2,
    explore: true,
    roles: [
      'KNIGHT',
      'WEREWOLF',
      'WEREWOLF',
      'BEAUTY_WEREWOLF',
      'WOLF_CUB',
      'SEER',
      'GUARD',
      'HUNTER',
      'MILLER',
      'MEDIUM',
      'CARTOGRAPHER',
      'BELLKEEPER',
      'ARCHIVIST',
      'VILLAGER',
      'VILLAGER',
      'VILLAGER',
    ],
  },
  {
    village: 2,
    title: 'The open book',
    story:
      'Nell tipped the last coal into the cold hearth. Sixteen faces appeared in the dark. To earn a hearing I must see the pack clearly one last time.',
    ending:
      'The council fell silent. Mara set down both pens. One page remained blank. “Who gets to write it this time?”',
    deck: 'custom',
    seats: 16,
    role: 'SEER',
    goal: 'three',
    difficulty: 2,
    explore: true,
    roles: [
      'SEER',
      'WEREWOLF',
      'WEREWOLF',
      'WOLF_CUB',
      'ALPHA_WEREWOLF',
      'DOCTOR',
      'WITCH',
      'HUNTER',
      'ARCHIVIST',
      'BELLKEEPER',
      'MEDIUM',
      'CARTOGRAPHER',
      'MILLER',
      'FORTUNE_TELLER',
      'CUPID',
      'VILLAGER',
    ],
  },
].map((stage) => ({ ...stage, bonus: goals[stage.goal] }));

// Check the full history at the reveal, even if older actions have scrolled away.
export function earnedSeal(goal, view, timeline, history, trails) {
  if (!view.winResult?.winnerIds.includes('p0')) return false;
  const choices = (type) =>
    timeline
      .filter((e) => e.kind === 'decision' && e.actorId === 'p0' && e.outcome.type === type)
      .flatMap((e) => e.outcome.targetIds ?? []);
  switch (goal) {
    case 'expose':
    case 'vote':
      return history.some(
        (line) =>
          line.speaker === 'p0' && line.kind === goal && isPackRole(view.publicRoles[line.target]),
      );
    case 'two':
    case 'three':
      return new Set(trails.map((t) => t.place)).size >= (goal === 'two' ? 2 : 3);
    case 'inn':
    case 'chapel':
    case 'mill':
      return trails.some((t) => t.place === ['inn', 'chapel', 'mill'].indexOf(goal));
    case 'lovers': {
      const lovers = choices('cupid-link');
      return lovers.length === 2 && lovers.every((id) => view.alive.includes(id));
    }
    case 'pledge': {
      const notes = publicRecord(history, view.name).notes.filter((note) => note.speaker === 'p0');
      return (
        notes.some((note) => note.kind === 'kept') && !notes.some((note) => note.kind === 'broken')
      );
    }
    case 'compare':
      return new Set(choices('fortune-check')).size >= 3;
    case 'pack':
      return view.alive.some((id) => id !== 'p0' && isPackRole(view.publicRoles[id]));
    default:
      return false;
  }
}
