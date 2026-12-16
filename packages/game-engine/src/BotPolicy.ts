import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  isPackRole,
  type SessionCommand,
  type SessionSnapshot,
  requireValue,
} from '@warewolf-party/shared';

export function chooseBotCommand(
  snapshot: SessionSnapshot,
  random: () => number,
): SessionCommand | null {
  const me = snapshot.myPlayer;
  if (!me?.isBot || !snapshot.actionRequired || snapshot.game.status !== GameStatus.IN_PROGRESS)
    return null;
  const envelope = {
    commandId: `bot:${snapshot.phaseRevision}`,
    matchId: snapshot.game.id,
    phaseRevision: snapshot.phaseRevision,
  };
  const investigations = snapshot.privateResults.filter(
    (result) => result.type === 'investigation',
  );
  let candidates = snapshot.legalTargetIds.filter((id) => id !== me.id);
  const choose = (ids: string[]): string | null => {
    if (!ids.length) return null;
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1)
      throw new Error('Random input must be in [0, 1)');
    return requireValue(ids[Math.floor(value * ids.length)]);
  };

  if (
    snapshot.game.phase === GamePhase.HUNTER_SHOT &&
    snapshot.myRole === Role.HUNTER &&
    !me.isAlive
  ) {
    return { ...envelope, type: 'hunter-shot', targetId: choose(candidates) };
  }
  if (!me.isAlive) return null;
  if (snapshot.game.phase === GamePhase.DAY_DISCUSSION && snapshot.myRole === Role.KNIGHT) {
    const targetId = choose(candidates);
    return targetId ? { ...envelope, type: 'knight-challenge', targetId } : null;
  }

  if (snapshot.game.phase === GamePhase.CUPID_LINK && snapshot.myRole === Role.CUPID) {
    const first = choose(snapshot.legalTargetIds);
    const second = choose(snapshot.legalTargetIds.filter((id) => id !== first));
    return { ...envelope, type: 'cupid-link', targetIds: first && second ? [first, second] : null };
  }

  const lethalChoice =
    snapshot.game.phase === GamePhase.DAY_VOTING ||
    snapshot.game.phase === GamePhase.WITCH_ACTION ||
    (snapshot.game.phase === GamePhase.NIGHT && isPackRole(snapshot.myRole));
  if (lethalChoice && snapshot.lover)
    candidates = candidates.filter((id) => id !== requireValue(snapshot.lover).partnerId);

  if (
    snapshot.game.phase === GamePhase.WITCH_ACTION &&
    snapshot.myRole === Role.WITCH &&
    snapshot.witch
  ) {
    const witch = snapshot.witch;
    if (witch.decision) return null;
    if (witch.canHeal) {
      const victims =
        witch.attackedPlayerIds ?? (witch.attackedPlayerId ? [witch.attackedPlayerId] : []);
      const targets = witch.healTargetIds ?? victims;
      const targetId = targets.includes(me.id) ? me.id : choose(targets);
      return victims.length > 1 && targetId
        ? { ...envelope, type: 'witch-action', potion: 'heal', targetId }
        : { ...envelope, type: 'witch-action', potion: 'heal' };
    }
    if (witch.attackVisible)
      candidates = candidates.filter(
        (id) => !(witch.attackedPlayerIds ?? [witch.attackedPlayerId]).includes(id),
      );
    if (witch.poisonAvailable && candidates.length) {
      const value = random();
      if (!Number.isFinite(value) || value < 0 || value >= 1)
        throw new Error('Random input must be in [0, 1)');
      if (value < 0.25)
        return {
          ...envelope,
          type: 'witch-action',
          potion: 'poison',
          targetId: requireValue(choose(candidates)),
        };
    }
    return { ...envelope, type: 'witch-action', potion: 'skip' };
  }

  if (snapshot.game.phase === GamePhase.DAY_VOTING) {
    if (
      snapshot.myRole === Role.TANNER ||
      (snapshot.myRole === Role.FOOL && snapshot.game.round >= 2)
    )
      return {
        ...envelope,
        type: 'vote',
        targetId: snapshot.legalTargetIds.includes(me.id) ? me.id : choose(candidates),
      };
    if (
      isPackRole(snapshot.myRole) &&
      snapshot.myRole !== Role.WHITE_WEREWOLF &&
      snapshot.lover?.objective !== 'last-pair'
    )
      candidates = candidates.filter((id) => !snapshot.werewolfPlayerIds.includes(id));
    if (snapshot.myRole === Role.SEER) {
      const knownWolves = candidates.filter((id) =>
        investigations.some((result) => result.targetId === id && result.team === Team.WEREWOLF),
      );
      const unknown = candidates.filter(
        (id) =>
          !investigations.some((result) => result.targetId === id && result.team === Team.VILLAGE),
      );
      candidates = knownWolves.length ? knownWolves : unknown;
    }
    return { ...envelope, type: 'vote', targetId: choose(candidates) };
  }
  if (snapshot.game.phase !== GamePhase.NIGHT) return null;
  if (isPackRole(snapshot.myRole)) {
    if (snapshot.pack?.attackSlots === 0 || snapshot.pack?.decision || snapshot.submittedAction) {
      if (
        snapshot.myRole === Role.WHITE_WEREWOLF &&
        snapshot.white?.extraKillAvailable &&
        !snapshot.white.decision
      )
        return {
          ...envelope,
          commandId: 'bot:' + snapshot.phaseRevision + ':betrayal',
          type: 'white-kill',
          targetId: choose(snapshot.white.legalTargetIds),
        };
      if (
        snapshot.myRole === Role.ALPHA_WEREWOLF &&
        snapshot.alpha?.conversionAvailable &&
        !snapshot.alpha.decision
      )
        return {
          ...envelope,
          commandId: `bot:${snapshot.phaseRevision}:conversion`,
          type: 'alpha-convert',
          targetId: choose(snapshot.alpha.legalTargetIds),
        };
      if (
        snapshot.myRole === Role.BEAUTY_WEREWOLF &&
        snapshot.beauty?.charmAvailable &&
        !snapshot.beauty.decision
      )
        return {
          ...envelope,
          commandId: `bot:${snapshot.phaseRevision}:charm`,
          type: 'beauty-charm',
          targetId: choose(snapshot.beauty.legalTargetIds),
        };
      return null;
    }
    envelope.commandId = `bot:${snapshot.phaseRevision}:pack`;
    candidates = (snapshot.pack?.legalTargetIds ?? candidates).filter(
      (id) => id !== snapshot.lover?.partnerId,
    );
  }
  if (
    snapshot.myRole === Role.VIGILANTE &&
    snapshot.vigilante?.shotAvailable &&
    !snapshot.vigilante.decision &&
    snapshot.actionRequired
  )
    return {
      ...envelope,
      type: 'vigilante-shot',
      targetId:
        random() < 0.25
          ? choose(
              snapshot.vigilante.legalTargetIds.filter((id) => id !== snapshot.lover?.partnerId),
            )
          : null,
    };
  switch (snapshot.myRole) {
    case Role.LITTLE_GIRL: {
      const value = random();
      if (!Number.isFinite(value) || value < 0 || value >= 1)
        throw new Error('Random input must be in [0, 1)');
      return { ...envelope, type: 'lookout-peek', peek: value < 0.25 };
    }
    case Role.FORTUNE_TELLER: {
      const first = choose(candidates);
      const second = choose(candidates.filter((id) => id !== first));
      return {
        ...envelope,
        type: 'fortune-check',
        targetIds: first && second ? [first, second] : null,
      };
    }
    case Role.WOLF_CUB:
    case Role.BEAUTY_WEREWOLF:
    case Role.ALPHA_WEREWOLF:
    case Role.WHITE_WEREWOLF:
    case Role.WEREWOLF: {
      const first = choose(candidates.filter((id) => !snapshot.werewolfPlayerIds.includes(id)));
      if (snapshot.pack?.attackSlots === 2)
        return {
          ...envelope,
          type: 'pack-attack',
          targetIds: [
            first,
            choose(
              candidates.filter((id) => id !== first && !snapshot.werewolfPlayerIds.includes(id)),
            ),
          ],
        };
      return {
        ...envelope,
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: first,
      };
    }
    case Role.SEER: {
      const unknown = candidates.filter(
        (id) => !investigations.some((result) => result.targetId === id && result.team !== null),
      );
      return {
        ...envelope,
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: choose(unknown.length ? unknown : candidates),
      };
    }
    case Role.GUARD:
      return {
        ...envelope,
        type: 'night-action',
        actionType: NightActionType.GUARD_PROTECT,
        targetId: choose(snapshot.legalTargetIds),
      };
    case Role.DEFENDER:
      return {
        ...envelope,
        type: 'night-action',
        actionType: NightActionType.DEFENDER_PROTECT,
        targetId: choose(snapshot.legalTargetIds),
      };
    case Role.DOCTOR:
      return {
        ...envelope,
        type: 'night-action',
        actionType: NightActionType.DOCTOR_PROTECT,
        targetId: choose(snapshot.legalTargetIds),
      };
    default:
      return null;
  }
}
