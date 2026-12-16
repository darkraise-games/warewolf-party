import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession } from '../GameSession';

let sequence = 0;
const role = (s: GameSession, value: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === value)).id;
const command = (s: GameSession, body: object): SessionCommand =>
  ({
    commandId: `fortune-${sequence++}`,
    matchId: 'match',
    phaseRevision: s.exportState().phaseRevision,
    ...body,
  }) as SessionCommand;
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(id, command(s, body), s.exportState().lastNow);
const tick = (s: GameSession) =>
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
function start(seats = 6) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host', characterVariant: 'female' },
      now: 0,
      config: { deckPreset: 'fortune-teller' },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let i = 1; i < seats; i++)
    s.admit({ id: `p${i}`, username: `Player ${i}`, characterVariant: 'male' }, 0);
  for (const p of s.exportState().game.players)
    expect(act(s, p.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(s, 'p0', { type: 'start' }).ok).toBe(true);
  return s;
}
const findings = (s: GameSession) =>
  s
    .snapshotFor(role(s, Role.FORTUNE_TELLER), s.exportState().lastNow)
    .privateResults.filter((r) => r.type === 'pair-investigation');

describe('Fortune Teller authority', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'completes seeded %i-seat practice matches through repeated reordered restores',
    (seats) => {
      const reverseKeys = (value: unknown): unknown =>
        Array.isArray(value)
          ? value.map(reverseKeys)
          : value && typeof value === 'object'
            ? Object.fromEntries(
                Object.entries(value)
                  .reverse()
                  .map(([key, entry]) => [key, reverseKeys(entry)]),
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
            host: { id: 'human', username: 'Human' },
            now: 0,
            config: { deckPreset: 'fortune-teller', practice: true },
          },
          random,
        );
        for (let i = 1; i < seats; i++) s.addBot({ id: `bot${i}`, username: `Bot ${i}` }, 0);
        expect(act(s, 'human', { type: 'ready', ready: true }).ok).toBe(true);
        expect(act(s, 'human', { type: 'start' }).ok).toBe(true);
        const initial = s.exportState().game.players;
        expect(initial.filter((p) => p.role === Role.FORTUNE_TELLER)).toHaveLength(1);
        expect(initial.filter((p) => p.role === Role.DOCTOR)).toHaveLength(0);
        for (
          let phase = 0;
          phase < 500 && s.exportState().game.status !== GameStatus.COMPLETED;
          phase++
        ) {
          const view = s.snapshotFor('human', s.exportState().lastNow);
          const command = chooseBotCommand(
            { ...view, myPlayer: { ...requireValue(view.myPlayer), isBot: true } },
            random,
          );
          if (command) expect(s.dispatch('human', command, s.exportState().lastNow).ok).toBe(true);
          expect(s.runBots(s.exportState().lastNow).every((result) => result.ok)).toBe(true);
          s = GameSession.restore(
            reverseKeys(s.exportState()) as ReturnType<GameSession['exportState']>,
            random,
          );
          if (s.exportState().deadlineAt !== null) tick(s);
        }
        expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
      }
    },
  );

  it.each([6, 7, 8, 9, 10, 11, 12])('uses Witch-base composition at %i seats', (seats) => {
    const players = start(seats).exportState().game.players;
    for (const value of [Role.FORTUNE_TELLER, Role.SEER, Role.WITCH, Role.HUNTER])
      expect(players.filter((p) => p.role === value)).toHaveLength(1);
    expect(players.filter((p) => p.role === Role.WEREWOLF)).toHaveLength(Math.floor(seats / 4));
    expect(players.filter((p) => p.role === Role.DOCTOR)).toHaveLength(0);
    expect(players.find((p) => p.id === 'p0')?.characterVariant).toBe('female');
  });
  it.each(['same', 'different'] as const)(
    'keeps a %s finding private until dawn and retains exact retries',
    (result) => {
      let s = start();
      const actor = role(s, Role.FORTUNE_TELLER);
      const targetIds = [
        role(s, Role.SEER),
        role(s, result === 'same' ? Role.WITCH : Role.WEREWOLF),
      ];
      const input = command(s, { type: 'fortune-check', targetIds });
      expect(s.dispatch(actor, input, 0).ok).toBe(true);
      expect(s.snapshotFor(actor, 0)).toMatchObject({
        actionRequired: false,
        fortune: { decision: { targetIds } },
      });
      expect(findings(s)).toEqual([]);
      for (const p of s.exportState().game.players.filter((p) => p.id !== actor))
        expect(s.snapshotFor(p.id, 0)).toMatchObject({ fortune: null, privateResults: [] });
      expect(act(s, actor, { type: 'fortune-check', targetIds: null })).toMatchObject({
        ok: false,
        code: 'ALREADY_SUBMITTED',
      });
      s = GameSession.restore(s.exportState());
      tick(s);
      expect(findings(s)).toEqual([]);
      s = GameSession.restore(s.exportState());
      tick(s);
      expect(findings(s)).toEqual([{ type: 'pair-investigation', round: 1, targetIds, result }]);
      expect(s.dispatch(actor, input, s.exportState().lastNow)).toMatchObject({
        ok: true,
        duplicate: true,
      });
      expect(
        s.dispatch(actor, { ...input, targetIds: null } as SessionCommand, s.exportState().lastNow),
      ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
      for (const p of s.exportState().game.players.filter((p) => p.id !== actor))
        expect(
          s
            .snapshotFor(p.id, s.exportState().lastNow)
            .privateResults.some((r) => r.type === 'pair-investigation'),
        ).toBe(false);
    },
  );
  it.each([[], ['p1'], ['p1', 'p1'], ['p1', 'p2', 'p3']].map((targetIds) => ({ targetIds })))(
    'rejects malformed pairs $targetIds',
    ({ targetIds }) => {
      const s = start();
      expect(
        act(s, role(s, Role.FORTUNE_TELLER), { type: 'fortune-check', targetIds }),
      ).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    },
  );
  it('rejects self, foreign targets, wrong roles and scalar investigations', () => {
    const s = start(),
      actor = role(s, Role.FORTUNE_TELLER),
      seer = role(s, Role.SEER);
    for (const targetIds of [
      [actor, seer],
      [seer, 'foreign'],
    ])
      expect(act(s, actor, { type: 'fortune-check', targetIds })).toMatchObject({
        ok: false,
        code: 'INVALID_TARGET',
      });
    expect(act(s, seer, { type: 'fortune-check', targetIds: null })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    expect(
      act(s, actor, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: seer,
      }),
    ).toMatchObject({ ok: false, code: 'WRONG_ROLE' });
  });
  it('records explicit skip but leaves timeout without a fabricated finding', () => {
    const s = start();
    expect(
      act(s, role(s, Role.FORTUNE_TELLER), { type: 'fortune-check', targetIds: null }).ok,
    ).toBe(true);
    tick(s);
    tick(s);
    expect(findings(s)).toEqual([
      { type: 'pair-investigation', round: 1, targetIds: null, result: 'unavailable' },
    ]);
    const timed = start();
    tick(timed);
    tick(timed);
    expect(findings(timed)).toEqual([]);
    expect(() => GameSession.restore(timed.exportState())).not.toThrow();
  });
  it('resolves an accepted pair despite simultaneous actor and target deaths', () => {
    const s = start(),
      actor = role(s, Role.FORTUNE_TELLER),
      seer = role(s, Role.SEER),
      witch = role(s, Role.WITCH);
    expect(act(s, actor, { type: 'fortune-check', targetIds: [seer, witch] }).ok).toBe(true);
    expect(
      act(s, role(s, Role.WEREWOLF), {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    tick(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: actor }).ok).toBe(
      true,
    );
    tick(s);
    expect(s.snapshotFor(actor, s.exportState().lastNow).myPlayer?.isAlive).toBe(false);
    expect(findings(s)).toEqual([
      { type: 'pair-investigation', round: 1, targetIds: [seer, witch], result: 'same' },
    ]);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('opens a fresh pair next night while preserving history and rejects dead targets', () => {
    const s = start(),
      actor = role(s, Role.FORTUNE_TELLER),
      seer = role(s, Role.SEER),
      witch = role(s, Role.WITCH);
    expect(act(s, actor, { type: 'fortune-check', targetIds: [seer, witch] }).ok).toBe(true);
    tick(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: seer }).ok).toBe(true);
    tick(s);
    tick(s);
    tick(s);
    expect(s.exportState().game.phase).toBe(GamePhase.NIGHT);
    expect(s.snapshotFor(actor, s.exportState().lastNow)).toMatchObject({
      actionRequired: true,
      fortune: { decision: null },
    });
    expect(act(s, actor, { type: 'fortune-check', targetIds: [seer, witch] })).toMatchObject({
      ok: false,
      code: 'INVALID_TARGET',
    });
    expect(
      act(s, actor, { type: 'fortune-check', targetIds: [witch, role(s, Role.WEREWOLF)] }).ok,
    ).toBe(true);
    tick(s);
    tick(s);
    expect(findings(s)).toHaveLength(2);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it.each(['row', 'receipt', 'finding', 'duplicate', 'refund', 'forged'] as const)(
    'rejects saved %s contradictions',
    (corruption) => {
      const s = start(),
        actor = role(s, Role.FORTUNE_TELLER);
      expect(
        act(s, actor, {
          type: 'fortune-check',
          targetIds: [role(s, Role.SEER), role(s, Role.WITCH)],
        }).ok,
      ).toBe(true);
      tick(s);
      tick(s);
      const saved = s.exportState();
      if (corruption === 'row')
        requireValue(requireValue(requireValue(saved.fortuneChoices)[0]).targetIds)[0] = actor;
      if (corruption === 'receipt')
        requireValue(saved.receipts.find((r) => r.command.type === 'fortune-check')).command = {
          ...requireValue(saved.receipts.find((r) => r.command.type === 'fortune-check')).command,
          targetIds: null,
        } as SessionCommand;
      if (corruption === 'finding')
        (
          requireValue(saved.privateResults.find((r) => r.playerId === actor))
            .results[0] as Extract<
            import('@warewolf-party/shared').SessionPrivateResult,
            { type: 'pair-investigation' }
          >
        ).targetIds = null;
      if (corruption === 'duplicate')
        requireValue(saved.fortuneChoices).push(
          requireValue(requireValue(saved.fortuneChoices)[0]),
        );
      if (corruption === 'refund') saved.fortuneChoices = [];
      if (corruption === 'forged')
        (
          requireValue(saved.privateResults.find((r) => r.playerId === actor))
            .results[0] as Extract<
            import('@warewolf-party/shared').SessionPrivateResult,
            { type: 'pair-investigation' }
          >
        ).result = 'WEREWOLF' as never;
      expect(() => GameSession.restore(saved)).toThrow(/Fortune/);
    },
  );
  it('chooses two legal distinct players without role knowledge', () => {
    const s = start(),
      actor = role(s, Role.FORTUNE_TELLER),
      view = s.snapshotFor(actor, 0);
    const bot = chooseBotCommand(
      { ...view, myPlayer: { ...requireValue(view.myPlayer), isBot: true } },
      () => 0,
    );
    expect(bot).toMatchObject({
      type: 'fortune-check',
      targetIds: [view.legalTargetIds[0], view.legalTargetIds[1]],
    });
    expect(
      chooseBotCommand(
        {
          ...view,
          legalTargetIds: [requireValue(view.legalTargetIds[0])],
          myPlayer: { ...requireValue(view.myPlayer), isBot: true },
        },
        () => 0,
      ),
    ).toMatchObject({ type: 'fortune-check', targetIds: null });
  });
  it('publishes a private finding before a checked Hunter resolves its final shot', () => {
    const s = start(),
      actor = role(s, Role.FORTUNE_TELLER),
      hunter = role(s, Role.HUNTER),
      wolf = role(s, Role.WEREWOLF);
    expect(act(s, actor, { type: 'fortune-check', targetIds: [hunter, wolf] }).ok).toBe(true);
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: hunter,
      }).ok,
    ).toBe(true);
    tick(s);
    tick(s);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(findings(s)).toEqual([
      { type: 'pair-investigation', round: 1, targetIds: [hunter, wolf], result: 'different' },
    ]);
    const restored = GameSession.restore(s.exportState());
    expect(act(restored, hunter, { type: 'hunter-shot', targetId: wolf }).ok).toBe(true);
    expect(restored.exportState().game.status).toBe(GameStatus.COMPLETED);
    expect(findings(restored)).toEqual(findings(s));
  });
  it('preserves accepted decisions in abandoned sessions and rejects expired or dead actors', () => {
    const s = start(),
      actor = role(s, Role.FORTUNE_TELLER);
    expect(
      s.dispatch(
        actor,
        command(s, { type: 'fortune-check', targetIds: null }),
        requireValue(s.exportState().deadlineAt),
      ),
    ).toMatchObject({ ok: false, code: 'PHASE_EXPIRED' });
    expect(act(s, actor, { type: 'fortune-check', targetIds: null }).ok).toBe(true);
    s.cancel(0);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
    expect(findings(s)).toEqual([]);
    const dead = start(),
      victim = role(dead, Role.FORTUNE_TELLER);
    expect(
      act(dead, role(dead, Role.WEREWOLF), {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: victim,
      }).ok,
    ).toBe(true);
    tick(dead);
    tick(dead);
    tick(dead);
    tick(dead);
    expect(act(dead, victim, { type: 'fortune-check', targetIds: null })).toMatchObject({
      ok: false,
      code: 'DEAD_PLAYER',
    });
  });
});
