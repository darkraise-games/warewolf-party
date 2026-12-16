import { isPackRole } from '@warewolf-party/shared';

// Generate both the controls and their command factories from the same private view.
export function actions(v) {
  const result = [];
  const add = (label, ids, count, command) => result.push({ label, ids, count, command });
  const single = (label, type, ids = v.legalTargetIds, extra = {}) =>
    add(label, ids, 1, ([targetId]) => ({ type, targetId, ...extra }));
  const pair = (label, type) =>
    add(label, v.legalTargetIds, 2, (targetIds) => ({ type, targetIds }));
  if (!v.actionRequired) return result;
  switch (v.phase) {
    case 'DAY_VOTING':
      single('Vote', 'vote');
      break;
    case 'DAY_DISCUSSION':
      single('Challenge', 'knight-challenge');
      break;
    case 'CUPID_LINK':
      pair('Link lovers', 'cupid-link');
      break;
    case 'HUNTER_SHOT':
      single('Final shot', 'hunter-shot');
      break;
    case 'WITCH_ACTION': {
      const w = v.witch;
      if (w.canHeal) {
        const targets = w.healTargetIds ?? [w.attackedPlayerId];
        if ((w.attackedPlayerIds?.length ?? 1) > 1)
          single('Heal', 'witch-action', targets, { potion: 'heal' });
        else
          add('Heal ' + v.name(w.attackedPlayerId ?? targets[0]), [], 0, () => ({
            type: 'witch-action',
            potion: 'heal',
          }));
      }
      if (w.poisonAvailable)
        single('Poison', 'witch-action', v.legalTargetIds, { potion: 'poison' });
      break;
    }
    case 'NIGHT':
      if (v.quick) single('Scout', 'scout');
      else if (isPackRole(v.role)) {
        if (!v.packState.decision && !v.submittedAction && v.packState.attackSlots) {
          if (v.packState.attackSlots === 2) pair('Two attacks', 'pack-attack');
          else single('Hunt', 'night-action', v.legalTargetIds, { actionType: 'WEREWOLF_KILL' });
          if (
            v.alpha?.conversionAvailable ||
            v.beauty?.charmAvailable ||
            v.white?.extraKillAvailable
          )
            add('Pass hunt', [], 0, () =>
              v.packState.attackSlots === 2
                ? { type: 'pack-attack', targetIds: [null, null] }
                : { type: 'night-action', actionType: 'WEREWOLF_KILL', targetId: null },
            );
          if (v.packState.attackSlots === 2)
            add('One attack', v.legalTargetIds, 1, ([target]) => ({
              type: 'pack-attack',
              targetIds: [target, null],
            }));
        } else {
          if (v.alpha?.conversionAvailable && !v.alpha.decision)
            single('Convert', 'alpha-convert', v.alpha.legalTargetIds);
          if (v.beauty?.charmAvailable && !v.beauty.decision)
            single('Charm', 'beauty-charm', v.beauty.legalTargetIds);
          if (v.white?.extraKillAvailable && !v.white.decision)
            single('Betray', 'white-kill', v.white.legalTargetIds);
        }
      } else if (v.role === 'LITTLE_GIRL')
        add('Peek', [], 0, () => ({ type: 'lookout-peek', peek: true }));
      else if (v.role === 'VIGILANTE')
        single('Shoot', 'vigilante-shot', v.vigilante.legalTargetIds);
      else if (v.role === 'FORTUNE_TELLER') pair('Compare', 'fortune-check');
      else
        single(v.role === 'SEER' ? 'Investigate' : 'Protect', 'night-action', v.legalTargetIds, {
          actionType: v.role === 'SEER' ? 'SEER_INVESTIGATE' : v.role + '_PROTECT',
        });
  }
  return result;
}

export function describe(f, name) {
  const ids = f.targetIds ?? f.playerIds ?? [f.targetId ?? f.playerId];
  const targets = ids.filter(Boolean).map(name).join(' & ');
  const fact =
    f.team ??
    f.result ??
    f.outcome ??
    f.potion ??
    (f.saved != null
      ? f.saved
        ? 'saved'
        : 'no save'
      : f.killed != null
        ? f.killed
          ? 'successful'
          : 'no death'
        : '');
  return ['Night ' + f.round, f.type.replaceAll('-', ' '), targets, fact]
    .filter(Boolean)
    .join('  ·  ');
}
