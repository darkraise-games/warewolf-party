import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession, type SessionSavedState } from '../GameSession';
import { packVictims } from '../SessionPack';

let sequence = 0;
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      commandId: `cub-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
const role = (s: GameSession, role: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === role)).id;
const advance = (s: GameSession) =>
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
function start(seats = 8) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      now: 0,
      host: { id: 'p0', username: 'Host' },
      config: { deckPreset: 'wolf-cub' },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let i = 1; i < seats; i++) s.admit({ id: `p${i}`, username: `Player ${i}` }, 0);
  for (const p of s.exportState().game.players)
    expect(act(s, p.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(s, 'p0', { type: 'start' }).ok).toBe(true);
  return s;
}
function rage(s: GameSession) {
  advance(s);
  advance(s);
  advance(s);
  for (const p of s.exportState().game.players)
    expect(act(s, p.id, { type: 'vote', targetId: role(s, Role.WOLF_CUB) }).ok).toBe(true);
  advance(s);
}
describe('Wolf Cub authority', () => {
  it.each(['missing-cub', 'duplicate-cub', 'extra-wolf'])(
    'rejects corrupted %s assignments on restore',
    (change) => {
      const s = start(),
        saved = s.exportState();
      if (change === 'missing-cub')
        requireValue(saved.game.players.find((p) => p.role === Role.WOLF_CUB)).role = Role.WEREWOLF;
      else {
        const villager = requireValue(saved.game.players.find((p) => p.role === Role.VILLAGER));
        villager.role = change === 'duplicate-cub' ? Role.WOLF_CUB : Role.WEREWOLF;
        villager.team = Team.WEREWOLF;
      }
      expect(() => GameSession.restore(saved)).toThrow();
    },
  );
  it('rejects forged multi-victim history that contradicts deaths', () => {
    const s = start();
    rage(s);
    const wolf = role(s, Role.WEREWOLF),
      seer = role(s, Role.SEER),
      hunter = role(s, Role.HUNTER);
    expect(act(s, wolf, { type: 'pack-attack', targetIds: [seer, hunter] }).ok).toBe(true);
    advance(s);
    expect(
      act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'heal', targetId: seer }).ok,
    ).toBe(true);
    advance(s);
    const saved = s.exportState(),
      result = requireValue(
        requireValue(saved.privateResults.find((entry) => entry.playerId === wolf)).results.find(
          (result) => result.type === 'attack' && result.round === 2,
        ),
      );
    if (result.type === 'attack') result.killedPlayerIds = [seer];
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'completes ten reordered restored bot matches at %i seats',
    (seats) => {
      const reorder = (value: unknown): unknown =>
        Array.isArray(value)
          ? value.map(reorder)
          : value && typeof value === 'object'
            ? Object.fromEntries(
                Object.entries(value)
                  .reverse()
                  .map(([key, entry]) => [key, reorder(entry)]),
              )
            : value;
      for (let seed = 1; seed <= 10; seed++) {
        let value = seed * 991;
        const random = () => {
          value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
          return value / 4294967296;
        };
        let s = new GameSession(
          {
            id: 'match',
            code: 'ABCDEF',
            now: 0,
            host: { id: 'human', username: 'Human' },
            config: { deckPreset: 'wolf-cub', practice: true },
          },
          random,
          () => 0.5,
        );
        for (let i = 1; i < seats; i++) s.addBot({ id: `bot${i}`, username: `Bot ${i}` }, 0);
        expect(act(s, 'human', { type: 'ready', ready: true }).ok).toBe(true);
        expect(act(s, 'human', { type: 'start' }).ok).toBe(true);
        for (
          let phase = 0;
          phase < 500 && s.exportState().game.status !== GameStatus.COMPLETED;
          phase++
        ) {
          const view = s.snapshotFor('human', s.exportState().lastNow),
            command = chooseBotCommand(
              { ...view, myPlayer: { ...requireValue(view.myPlayer), isBot: true } },
              random,
            );
          if (command) expect(s.dispatch('human', command, s.exportState().lastNow).ok).toBe(true);
          expect(s.runBots(s.exportState().lastNow).every((r) => r.ok)).toBe(true);
          s = GameSession.restore(reorder(s.exportState()) as SessionSavedState, random, () => 0.5);
          if (s.exportState().deadlineAt !== null) advance(s);
        }
        expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
      }
    },
  );
  it.each(['vote', 'poison', 'hunter'])('grants next-night rage after %s death', (cause) => {
    let s = start();
    const cub = role(s, Role.WOLF_CUB),
      wolf = role(s, Role.WEREWOLF),
      witch = role(s, Role.WITCH),
      hunter = role(s, Role.HUNTER),
      seer = role(s, Role.SEER);
    if (cause === 'vote') rage(s);
    else {
      expect(
        act(s, cub, {
          type: 'night-action',
          actionType: NightActionType.WEREWOLF_KILL,
          targetId: cause === 'hunter' ? hunter : seer,
        }).ok,
      ).toBe(true);
      advance(s);
      expect(s.snapshotFor(witch, s.exportState().lastNow).witch?.attackedPlayerIds).toEqual([
        cause === 'hunter' ? hunter : seer,
      ]);
      if (cause === 'poison')
        expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: cub }).ok).toBe(
          true,
        );
      advance(s);
      if (cause === 'hunter')
        expect(act(s, hunter, { type: 'hunter-shot', targetId: cub }).ok).toBe(true);
      expect(s.snapshotFor(wolf, s.exportState().lastNow).pack?.attackSlots).toBe(1);
      advance(s);
      advance(s);
    }
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(wolf, s.exportState().lastNow).pack?.attackSlots).toBe(2);
    expect(s.exportState().wolfCubDeath).toMatchObject({ round: 1, usedRound: 2 });
    advance(s);
    advance(s);
    advance(s);
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(wolf, s.exportState().lastNow).pack?.attackSlots).toBe(1);
    expect(act(s, wolf, { type: 'pack-attack', targetIds: [null, null] })).toMatchObject({
      ok: false,
      code: 'ABILITY_UNAVAILABLE',
    });
  });
  it.each([6, 7])('ends lone Cub death at %i seats without another night', (seats) => {
    const s = start(seats);
    rage(s);
    expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
    expect(s.exportState().game.round).toBe(1);
    expect(s.exportState().wolfCubDeath?.usedRound).toBeNull();
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('rejects wrong role, ordinary night, repeated/dead/pack targets and conflicting accepted ballots', () => {
    const s = start(),
      wolf = role(s, Role.WEREWOLF),
      seer = role(s, Role.SEER);
    expect(act(s, wolf, { type: 'pack-attack', targetIds: [seer, null] })).toMatchObject({
      ok: false,
      code: 'ABILITY_UNAVAILABLE',
    });
    rage(s);
    expect(act(s, seer, { type: 'pack-attack', targetIds: [null, null] })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    for (const ids of [
      [wolf, null],
      [role(s, Role.WOLF_CUB), null],
      [seer, seer],
    ])
      expect(act(s, wolf, { type: 'pack-attack', targetIds: ids }).ok).toBe(false);
    const command = {
      commandId: 'ordered',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      type: 'pack-attack',
      targetIds: [null, seer],
    } as SessionCommand;
    expect(s.dispatch(wolf, command, s.exportState().lastNow).ok).toBe(true);
    const restored = GameSession.restore(s.exportState());
    expect(restored.dispatch(wolf, command, restored.exportState().lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    expect(
      restored.dispatch(
        wolf,
        { ...command, targetIds: [seer, null] } as SessionCommand,
        restored.exportState().lastNow,
      ),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
    expect(
      act(restored, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }),
    ).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
  });
  it.each([
    'erase',
    'resurrect',
    'wrong-round',
    'recharge',
    'outcome',
    'ballot',
    'victims',
    'scalar',
  ])('rejects corrupt %s state', (change) => {
    const s = start();
    rage(s);
    const wolf = role(s, Role.WEREWOLF),
      seer = role(s, Role.SEER),
      hunter = role(s, Role.HUNTER);
    expect(act(s, wolf, { type: 'pack-attack', targetIds: [seer, hunter] }).ok).toBe(true);
    advance(s);
    const saved = s.exportState();
    switch (change) {
      case 'erase':
        delete saved.wolfCubDeath;
        break;
      case 'resurrect':
        requireValue(saved.game.players.find((p) => p.role === Role.WOLF_CUB)).isAlive = true;
        break;
      case 'wrong-round':
        requireValue(saved.wolfCubDeath).round = 2;
        break;
      case 'recharge':
        requireValue(saved.wolfCubDeath).usedRound = null;
        break;
      case 'outcome':
        requireValue(
          saved.privateResults.find((p) => p.playerId === role(s, Role.WOLF_CUB)),
        ).results = [];
        break;
      case 'ballot':
        requireValue(requireValue(saved.pendingWitchNight).actions[0]).secondaryTargetId = null;
        break;
      case 'victims':
        requireValue(saved.pendingWitchNight).attackedPlayerIds = [seer, seer];
        break;
      case 'scalar':
        requireValue(saved.pendingWitchNight).attackedPlayerId = seer;
        break;
    }
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it('resolves slot plurality independently and collapses duplicate victims without replacement', () => {
    const ballot = (
      actorId: string,
      targetId: string | null,
      secondaryTargetId: string | null,
    ) => ({ actorId, type: NightActionType.WEREWOLF_KILL, targetId, secondaryTargetId });
    expect(packVictims([ballot('w1', 'a', 'b'), ballot('w2', 'a', 'c')])).toEqual(['a']);
    expect(packVictims([ballot('w1', 'a', 'b'), ballot('w2', 'b', 'a')])).toEqual([]);
    expect(packVictims([ballot('w1', 'a', null), ballot('w2', null, 'a')])).toEqual(['a']);
    expect(packVictims([ballot('w1', null, 'b')])).toEqual(['b']);
  });
  it('retains single-target rage ballots, skip/timeout expiry and cancelled recovery', () => {
    const s = start();
    rage(s);
    const wolf = role(s, Role.WEREWOLF),
      seer = role(s, Role.SEER);
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    advance(s);
    expect(
      s.snapshotFor(role(s, Role.WITCH), s.exportState().lastNow).witch?.attackedPlayerIds,
    ).toEqual([seer]);
    s.cancel(s.exportState().lastNow);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'assigns and restores %i seats with private pack access',
    (seats) => {
      const s = start(seats),
        cub = role(s, Role.WOLF_CUB);
      const view = s.snapshotFor(cub, 0);
      expect(view.myTeam).toBe(Team.WEREWOLF);
      expect(view.werewolfPlayerIds).toHaveLength(Math.floor(seats / 4));
      expect(view.legalTargetIds).not.toContain(cub);
      expect(GameSession.restore(s.exportState()).exportState()).toEqual(s.exportState());
    },
  );
  it('freezes two victims, rejects ambiguous healing and saves only the selected victim', () => {
    let s = start();
    rage(s);
    s = GameSession.restore(s.exportState());
    const wolf = role(s, Role.WEREWOLF),
      witch = role(s, Role.WITCH),
      hunter = role(s, Role.HUNTER),
      seer = role(s, Role.SEER);
    expect(act(s, wolf, { type: 'pack-attack', targetIds: [seer, hunter] }).ok).toBe(true);
    advance(s);
    const view = s.snapshotFor(witch, s.exportState().lastNow);
    expect(view.witch?.attackedPlayerId).toBeNull();
    expect(view.witch?.attackedPlayerIds).toEqual([seer, hunter]);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' })).toMatchObject({
      ok: false,
      code: 'INVALID_TARGET',
    });
    expect(act(s, witch, { type: 'witch-action', potion: 'heal', targetId: seer }).ok).toBe(true);
    s = GameSession.restore(s.exportState());
    advance(s);
    expect(s.exportState().game.players.find((p) => p.id === seer)?.isAlive).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(s.exportState().winResult).toBeNull();
    expect(act(s, hunter, { type: 'hunter-shot', targetId: wolf }).ok).toBe(true);
    expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
  });
  it('keeps ordinary scalar attacks and targetless healing valid', () => {
    const s = start(),
      cub = role(s, Role.WOLF_CUB),
      witch = role(s, Role.WITCH);
    expect(
      act(s, cub, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: witch,
      }).ok,
    ).toBe(true);
    advance(s);
    expect(s.snapshotFor(witch, s.exportState().lastNow).witch?.attackedPlayerId).toBe(witch);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
    advance(s);
    expect(s.exportState().game.players.find((p) => p.id === witch)?.isAlive).toBe(true);
  });
});
