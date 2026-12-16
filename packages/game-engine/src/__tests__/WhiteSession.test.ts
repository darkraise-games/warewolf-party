import {
  GameStatus,
  GamePhase,
  WinCondition,
  Role,
  Team,
  NightActionType,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession, type SessionSavedState } from '../GameSession';
import { resolveWhiteKill } from '../SessionWhite';

let sequence = 0;
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      commandId: `white-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
function start(seats = 8) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'white-werewolf' },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
    () => 0.5,
  );
  for (let i = 1; i < seats; i++) s.admit({ id: `p${i}`, username: `Player ${i}` }, 0);
  for (const p of s.exportState().game.players)
    expect(act(s, p.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(s, 'p0', { type: 'start' }).ok).toBe(true);
  return s;
}
const id = (s: GameSession, role: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === role)).id;
const tick = (s: GameSession) =>
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
const round2 = (s: GameSession) => {
  tick(s);
  tick(s);
  tick(s);
  tick(s);
};
describe('White Werewolf authority', () => {
  it('keeps lone White alive past parity and reaches a private solo victory', () => {
    const s = start(6),
      white = id(s, Role.WHITE_WEREWOLF),
      saved = s.exportState();
    const villager = id(s, Role.VILLAGER);
    for (const p of saved.game.players) p.isAlive = p.id === white || p.id === villager;
    const r = GameSession.restore(saved);
    tick(r);
    tick(r);
    expect(r.exportState().winResult).toBeNull();
    expect(r.snapshotFor(white, 0).myTeam).toBe(Team.WHITE_WEREWOLF);
    tick(r);
    tick(r);
    expect(
      act(r, white, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: id(r, Role.VILLAGER),
      }).ok,
    ).toBe(true);
    tick(r);
    tick(r);
    expect(r.exportState().winResult).toMatchObject({
      winningTeam: Team.WHITE_WEREWOLF,
      winnerIds: [white],
    });
  });
  it('permits only even-night other-wolf betrayal without locking pack', () => {
    const s = start(),
      white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF),
      seer = id(s, Role.SEER);
    expect(act(s, white, { type: 'white-kill', targetId: wolf })).toMatchObject({
      ok: false,
      code: 'ABILITY_UNAVAILABLE',
    });
    expect(s.snapshotFor(white, 0).white).toMatchObject({
      objective: 'last-survivor',
      extraKillAvailable: false,
      decision: null,
    });
    round2(s);
    for (const targetId of [white, seer, 'missing'])
      expect(act(s, white, { type: 'white-kill', targetId })).toMatchObject({
        ok: false,
        code: 'INVALID_TARGET',
      });
    const envelope = {
      commandId: 'immutable',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      type: 'white-kill',
      targetId: wolf,
    } as SessionCommand;
    expect(s.dispatch(white, envelope, s.exportState().lastNow).ok).toBe(true);
    expect(s.dispatch(white, envelope, s.exportState().lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    expect(act(s, white, { type: 'white-kill', targetId: null })).toMatchObject({
      ok: false,
      code: 'ALREADY_SUBMITTED',
    });
    expect(s.snapshotFor(white, 0).actionRequired).toBe(true);
    expect(
      act(s, white, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    expect(s.snapshotFor(white, 0).actionRequired).toBe(false);
    tick(s);
    tick(s);
    expect(s.exportState().game.players.find((p) => p.id === wolf)?.isAlive).toBe(false);
    expect(s.exportState().game.players.find((p) => p.id === seer)?.isAlive).toBe(false);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('keeps White hidden from its pack while investigations see wolf nature', () => {
    const s = start(),
      white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF),
      seer = id(s, Role.SEER);
    expect(s.snapshotFor(wolf, 0).white).toBeUndefined();
    expect(s.snapshotFor(wolf, 0).werewolfPlayerIds).toContain(white);
    expect(s.snapshotFor(wolf, 0).game.players.find((p) => p.id === white)).toMatchObject({
      role: null,
      team: null,
    });
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: white,
      }),
    ).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: white,
      }).ok,
    ).toBe(true);
    tick(s);
    tick(s);
    expect(s.snapshotFor(seer, 0).privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: white,
      team: Team.WEREWOLF,
    });
  });
  it('defers the final two wolves and resumes loyal parity after White dies', () => {
    const s = start(),
      white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF),
      saved = s.exportState();
    for (const p of saved.game.players) p.isAlive = p.id === white || p.id === wolf;
    const r = GameSession.restore(saved);
    tick(r);
    tick(r);
    expect(r.exportState().winResult).toBeNull();
    tick(r);
    tick(r);
    expect(act(r, white, { type: 'white-kill', targetId: wolf }).ok).toBe(true);
    tick(r);
    tick(r);
    expect(r.exportState().winResult).toMatchObject({
      winningTeam: Team.WHITE_WEREWOLF,
      winnerIds: [white],
    });
    const second = start(),
      record = second.exportState();
    const remainingVillager = id(second, Role.VILLAGER);
    for (const p of record.game.players)
      p.isAlive = p.role === Role.WEREWOLF || p.id === remainingVillager;
    const revived = GameSession.restore(record);
    tick(revived);
    tick(revived);
    expect(revived.exportState().winResult?.winningTeam).toBe(Team.WEREWOLF);
  });
  it('no other wolf means no special decision and ordinary voting can target the pack', () => {
    const s = start(6),
      white = id(s, Role.WHITE_WEREWOLF);
    round2(s);
    expect(s.snapshotFor(white, 0).white).toMatchObject({
      extraKillAvailable: false,
      legalTargetIds: [],
    });
    expect(act(s, white, { type: 'white-kill', targetId: null })).toMatchObject({
      ok: false,
      code: 'ABILITY_UNAVAILABLE',
    });
  });
});

describe('White persistence and simultaneous effects', () => {
  it('betrayal and the dying loyal wolf’s accepted pack attack both finish after White is poisoned', () => {
    const s = start(),
      white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF),
      seer = id(s, Role.SEER),
      witch = id(s, Role.WITCH);
    round2(s);
    expect(act(s, white, { type: 'white-kill', targetId: wolf }).ok).toBe(true);
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    tick(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: white }).ok).toBe(
      true,
    );
    tick(s);
    for (const target of [white, wolf, seer])
      expect(s.exportState().game.players.find((p) => p.id === target)?.isAlive).toBe(false);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('healing cancels the raw pack victim but never the independent wolf betrayal', () => {
    const s = start(),
      white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF),
      seer = id(s, Role.SEER),
      witch = id(s, Role.WITCH);
    round2(s);
    expect(act(s, white, { type: 'white-kill', targetId: wolf }).ok).toBe(true);
    expect(
      act(s, white, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    tick(s);
    expect(s.snapshotFor(witch, s.exportState().lastNow).witch?.attackedPlayerId).toBe(seer);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    tick(s);
    expect(s.exportState().game.players.find((p) => p.id === seer)?.isAlive).toBe(true);
    expect(s.exportState().game.players.find((p) => p.id === wolf)?.isAlive).toBe(false);
    expect(s.exportState().witchPotions?.healAvailable).toBe(false);
    expect(s.snapshotFor(wolf, 0).privateResults.some((r) => r.type === 'betrayal')).toBe(false);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it.each(['NIGHT', 'WITCH_ACTION'])(
    'restores unresolved immutable betrayal in cancelled %s',
    (phase) => {
      const s = start();
      round2(s);
      const white = id(s, Role.WHITE_WEREWOLF);
      expect(act(s, white, { type: 'white-kill', targetId: id(s, Role.WEREWOLF) }).ok).toBe(true);
      if (phase === 'WITCH_ACTION') tick(s);
      s.cancel(s.exportState().lastNow);
      expect(GameSession.restore(s.exportState()).exportState().whiteChoices).toEqual(
        s.exportState().whiteChoices,
      );
    },
  );
  it.each([
    'missing-objective',
    'owner',
    'objective',
    'missing-choices',
    'odd-night',
    'target',
    'receipt',
    'outcome',
    'result',
    'revived-target',
    'duplicate-use',
  ])('rejects corrupted White %s', (change) => {
    const s = start();
    round2(s);
    const white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF);
    expect(act(s, white, { type: 'white-kill', targetId: wolf }).ok).toBe(true);
    tick(s);
    tick(s);
    const saved = s.exportState(),
      choice = requireValue(requireValue(saved.whiteChoices)[0]);
    if (change === 'missing-objective') delete saved.whiteObjective;
    if (change === 'owner') requireValue(saved.whiteObjective).playerId = wolf;
    if (change === 'objective')
      (requireValue(saved.whiteObjective) as { objective: string }).objective = 'pack';
    if (change === 'missing-choices') delete saved.whiteChoices;
    if (change === 'odd-night') choice.round = 1;
    if (change === 'target') choice.targetId = id(s, Role.SEER);
    if (change === 'receipt')
      saved.receipts = saved.receipts.filter((r) => r.command.type !== 'white-kill');
    if (change === 'outcome') choice.outcome = 'blocked';
    if (change === 'result')
      requireValue(saved.privateResults.find((r) => r.playerId === white)).results = requireValue(
        saved.privateResults.find((r) => r.playerId === white),
      ).results.filter((r) => r.type !== 'betrayal');
    if (change === 'revived-target')
      requireValue(saved.game.players.find((p) => p.id === wolf)).isAlive = true;
    if (change === 'duplicate-use') requireValue(saved.whiteChoices).push({ ...choice });
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it('accepts skips without forcing targets and expires the even-night slot', () => {
    const s = start();
    round2(s);
    const white = id(s, Role.WHITE_WEREWOLF);
    expect(act(s, white, { type: 'white-kill', targetId: null }).ok).toBe(true);
    round2(s);
    const r = GameSession.restore(s.exportState());
    expect(r.exportState().game.round).toBe(3);
    expect(r.snapshotFor(white, r.exportState().lastNow).white).toMatchObject({
      decision: null,
      extraKillAvailable: false,
    });
    expect(r.snapshotFor(white, 0).privateResults).toContainEqual({
      type: 'betrayal',
      round: 2,
      targetId: null,
      outcome: 'skipped',
    });
  });
});

describe('White bot restored matches', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'completes ten reordered restored White bot matches at %i seats',
    (seats) => {
      const reorder = (value: unknown): unknown =>
        Array.isArray(value)
          ? value.map(reorder)
          : value && typeof value === 'object'
            ? Object.fromEntries(
                Object.entries(value)
                  .reverse()
                  .map(([k, v]) => [k, reorder(v)]),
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
            config: { deckPreset: 'white-werewolf', practice: true },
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
          for (let slot = 0; slot < 2; slot++) {
            const view = s.snapshotFor('human', s.exportState().lastNow),
              cmd = chooseBotCommand(
                { ...view, myPlayer: { ...requireValue(view.myPlayer), isBot: true } },
                random,
              );
            if (!cmd) break;
            expect(s.dispatch('human', cmd, s.exportState().lastNow).ok).toBe(true);
          }
          expect(s.runBots(s.exportState().lastNow).every((r) => r.ok)).toBe(true);
          s = GameSession.restore(reorder(s.exportState()) as SessionSavedState, random, () => 0.5);
          if (s.exportState().deadlineAt !== null) tick(s);
        }
        expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
      }
    },
  );
});

describe('White effect and victory proof review', () => {
  it('routes only Defender shields to the independent betrayal resolver', () => {
    expect(resolveWhiteKill('wolf', new Set(['wolf']))).toBe('blocked');
    expect(resolveWhiteKill('wolf', new Set(['other']))).toBe('killed');
    expect(resolveWhiteKill(null, new Set(['wolf']))).toBe('skipped');
  });
  it('deduplicates betrayal and poison and resolves Hunter before checking victory', () => {
    const s = start();
    round2(s);
    const white = id(s, Role.WHITE_WEREWOLF),
      wolf = id(s, Role.WEREWOLF),
      hunter = id(s, Role.HUNTER),
      witch = id(s, Role.WITCH);
    expect(act(s, white, { type: 'white-kill', targetId: wolf }).ok).toBe(true);
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: hunter,
      }).ok,
    ).toBe(true);
    tick(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: wolf }).ok).toBe(true);
    tick(s);
    expect(s.exportState().announcements[0]?.data?.deadPlayerIds).toEqual([wolf, hunter]);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(s.exportState().winResult).toBeNull();
    expect(act(s, hunter, { type: 'hunter-shot', targetId: white }).ok).toBe(true);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('rejects a contradictory condition attached to a saved White solo victory', () => {
    const s = start(6),
      white = id(s, Role.WHITE_WEREWOLF),
      saved = s.exportState();
    for (const p of saved.game.players) p.isAlive = p.id === white;
    const r = GameSession.restore(saved);
    tick(r);
    tick(r);
    const completed = r.exportState();
    expect(completed.winResult?.condition).toBe(WinCondition.WHITE_WEREWOLF_WIN);
    requireValue(completed.winResult).condition = WinCondition.WEREWOLF_WIN;
    expect(() => GameSession.restore(completed)).toThrow();
  });
});
