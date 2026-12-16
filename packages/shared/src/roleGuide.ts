import { DeckPresetSchema, getDeckRoleCounts } from './decks';
import { Role, Team } from './enums';
import { requireValue } from './required';
import { ROLE_CATALOG } from './roleCatalog';
const examples: Record<Role, [string, string, string]> = {
  [Role.VILLAGER]: [
    'Vote or abstain by day.',
    'Vote for a suspected wolf.',
    'A resolved execution removes that player.',
  ],
  [Role.WEREWOLF]: [
    'Choose a collective victim or skip.',
    'The pack agrees on an unprotected village target.',
    'The effective pack victim dies at dawn.',
  ],
  [Role.SEER]: [
    'Investigate another living player or skip.',
    'Check an ordinary wolf.',
    'The private dawn finding says Werewolf.',
  ],
  [Role.DOCTOR]: [
    'Protect another living player or skip.',
    'Protect the pack victim.',
    'That collective attack is prevented.',
  ],
  [Role.HUNTER]: [
    'Choose one final shot or skip after eligible death.',
    'Shoot an ordinary wolf in the final decision window.',
    'The target dies before the faction result.',
  ],
  [Role.WITCH]: [
    'Use one permitted potion or skip.',
    'Heal the visible collective victim.',
    'The pack damage is prevented; the healing charge is spent.',
  ],
  [Role.CUPID]: [
    'Link two distinct opening players or skip.',
    'Link one village player and one wolf.',
    'The pair privately receives the last-pair objective and permanent death link.',
  ],
  [Role.TANNER]: [
    'Vote or abstain; seek your own execution.',
    'Become the primary resolved execution in round one.',
    'Tanner wins alone immediately.',
  ],
  [Role.GUARD]: [
    'Protect another living player or skip; no consecutive repeat.',
    'Protect the pack victim on a legal night.',
    'Pack damage is prevented; a different target is required next night.',
  ],
  [Role.KNIGHT]: [
    'Challenge another living player once during discussion.',
    'Challenge a non-wolf.',
    'Both players die, then links and Hunter decisions resolve.',
  ],
  [Role.IDIOT]: [
    'Vote or abstain before being revealed.',
    'Become the first resolved execution while unsuppressed.',
    'You survive, reveal Idiot and permanently lose your vote.',
  ],
  [Role.FORTUNE_TELLER]: [
    'Compare two other distinct living players or skip.',
    'Compare an ordinary wolf and a village player.',
    'The private finding says different; it does not reveal either role.',
  ],
  [Role.DEFENDER]: [
    'Shield another living player or skip; no consecutive repeat.',
    'Shield the Seer investigation target.',
    'The Seer receives an unavailable finding.',
  ],
  [Role.ELDER]: [
    'Vote or abstain; passive protection needs no choice.',
    'Receive the first unprevented collective pack hit.',
    'The extra life is spent and you survive that pack damage.',
  ],
  [Role.WOLF_CUB]: [
    'Vote with the pack or skip.',
    'Die while the Cub passive is active.',
    'The next night grants two collective slots; disease suppression consumes both.',
  ],
  [Role.BEAUTY_WEREWOLF]: [
    'Confirm pack ballot and one-use charm separately.',
    'Charm a living unshielded player.',
    'A directed permanent bond makes that player die if Beauty dies.',
  ],
  [Role.ALPHA_WEREWOLF]: [
    'Confirm pack ballot and one-use conversion separately.',
    'Convert an unshielded village player.',
    'Their current role becomes Werewolf; accepted original effects still finish that dawn.',
  ],
  [Role.WHITE_WEREWOLF]: [
    'Confirm pack ballot and independent even-night betrayal separately.',
    'Kill the other living wolf on night two.',
    'The independent kill resolves; only White surviving alone grants solo victory.',
  ],
  [Role.LITTLE_GIRL]: [
    'Peek with a sealed 30% exposure risk or skip.',
    'Peek without exposure and survive.',
    'A private dawn finding reveals the sampled actual pack identities.',
  ],
  [Role.MILLER]: [
    'Vote or abstain; deception is passive.',
    'An unsuppressed Miller is checked by Seer.',
    'Seer sees Werewolf, but Pair comparisons keep the true Village faction.',
  ],
  [Role.DISEASED_VILLAGER]: [
    'Vote or abstain; disease is passive.',
    'Die from effective collective pack damage.',
    'The next collective attack is unavailable; independent powers remain.',
  ],
  [Role.CURSED_VILLAGER]: [
    'Vote or abstain; conversion is passive.',
    'Receive an effective pack hit without protection or healing.',
    'Become an ordinary wolf instead of dying; join the pack next night.',
  ],
  [Role.VIGILANTE]: [
    'Shoot another living player once or skip.',
    'Shoot an unshielded non-wolf.',
    'The target dies and you die from recoil; the charge is spent.',
  ],
  [Role.FOOL]: [
    'Vote or abstain; seek execution from round two.',
    'Become the primary resolved execution in round two.',
    'Fool wins alone. Round-one or linked death gives no Fool win.',
  ],
};
export const ROLE_LESSONS = ROLE_CATALOG.map((entry) => ({
  role: entry.role,
  name: entry.name,
  objective:
    entry.team === Team.VILLAGE
      ? 'Help the village eliminate all wolves.'
      : entry.team === Team.WEREWOLF
        ? 'Help the pack reach its winning condition.'
        : entry.team === Team.WHITE_WEREWOLF
          ? 'Be the only living survivor.'
          : entry.team === Team.TANNER
            ? 'Become the primary village execution in any round.'
            : 'Become the primary village execution in round two or later.',
  choices: examples[entry.role][0],
  restrictions: entry.description,
  example: {
    label: 'Authored practice example',
    choice: examples[entry.role][1],
    consequence: examples[entry.role][2],
  },
  preset: requireValue(
    DeckPresetSchema.options.find((preset) =>
      getDeckRoleCounts(preset, 8).some((config) => config.role === entry.role && config.count > 0),
    ),
  ),
  seats: 8,
}));
