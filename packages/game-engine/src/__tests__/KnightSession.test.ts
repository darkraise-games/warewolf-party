import {
  GamePhase,
  GameStatus,
  Role,
  Team,
  buildVillagePublicView,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession } from '../GameSession';

let sequence = 0;
const role = (s: GameSession, value: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === value)).id;
const alive = (s: GameSession, id: string) =>
  requireValue(s.exportState().game.players.find((p) => p.id === id)).isAlive;
function command(s: GameSession, body: object): SessionCommand {
  return {
    commandId: `knight-${sequence++}`,
    matchId: 'match',
    phaseRevision: s.exportState().phaseRevision,
    ...body,
  } as SessionCommand;
}
function act(s: GameSession, id: string, body: object, now = s.exportState().lastNow) {
  return s.dispatch(id, command(s, body), now);
}
function tick(s: GameSession) {
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
}
function start(seats = 6) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host', characterVariant: 'female' },
      now: 0,
      config: { deckPreset: 'knight' },
      settings: { nightDuration: 1, dayDiscussionDuration: 10, dayVotingDuration: 1 },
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
function day(s: GameSession) {
  tick(s);
  tick(s);
}

describe('Knight authority', () => {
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
            config: { deckPreset: 'knight', practice: true },
          },
          random,
        );
        for (let i = 1; i < seats; i++) s.addBot({ id: `bot${i}`, username: `Bot ${i}` }, 0);
        expect(act(s, 'human', { type: 'ready', ready: true }).ok).toBe(true);
        expect(act(s, 'human', { type: 'start' }).ok).toBe(true);
        const initial = s.exportState().game.players;
        expect(initial.filter((p) => p.role === Role.KNIGHT)).toHaveLength(1);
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

  it.each([6, 7, 8, 9, 10, 11, 12])(
    'assigns the %i-seat preset and preserves gender variants',
    (seats) => {
      const s = start(seats),
        players = s.exportState().game.players;
      expect(players.filter((p) => p.role === Role.KNIGHT)).toHaveLength(1);
      for (const special of [Role.SEER, Role.WITCH, Role.HUNTER])
        expect(players.filter((p) => p.role === special)).toHaveLength(1);
      expect(players.filter((p) => p.role === Role.WEREWOLF)).toHaveLength(Math.floor(seats / 4));
      expect(players.filter((p) => p.role === Role.DOCTOR)).toHaveLength(0);
      expect(players.find((p) => p.id === 'p0')?.characterVariant).toBe('female');
      expect(GameSession.restore(s.exportState()).exportState().game.players).toEqual(players);
    },
  );
  it('reveals a committed challenge, kills a wolf and retains exact retry after victory', () => {
    const s = start();
    day(s);
    const knight = role(s, Role.KNIGHT),
      wolf = role(s, Role.WEREWOLF);
    const choice = command(s, { type: 'knight-challenge', targetId: wolf });
    expect(s.snapshotFor(knight, s.exportState().lastNow).legalTargetIds).not.toContain(knight);
    expect(s.dispatch(knight, choice, s.exportState().lastNow).ok).toBe(true);
    expect(alive(s, knight)).toBe(true);
    expect(alive(s, wolf)).toBe(false);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(
      GameSession.restore(s.exportState()).dispatch(knight, choice, s.exportState().lastNow),
    ).toMatchObject({ ok: true, duplicate: true });
    expect(
      s.dispatch(
        knight,
        { ...choice, targetId: knight } as SessionCommand,
        s.exportState().lastNow,
      ),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
  });
  it('applies both nonwolf deaths before a Hunter decision and resumes only remaining discussion time', () => {
    const s = start();
    day(s);
    const knight = role(s, Role.KNIGHT),
      hunter = role(s, Role.HUNTER),
      wolf = role(s, Role.WEREWOLF);
    const originalDeadline = requireValue(s.exportState().deadlineAt);
    const at = s.exportState().lastNow + 2000;
    expect(act(s, knight, { type: 'knight-challenge', targetId: hunter }, at).ok).toBe(true);
    expect(alive(s, knight)).toBe(false);
    expect(alive(s, hunter)).toBe(false);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(s.exportState().winResult).toBeNull();
    expect(s.snapshotFor(hunter, at).legalTargetIds).not.toContain(knight);
    const restored = GameSession.restore(s.exportState());
    tick(restored);
    expect(restored.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(requireValue(restored.exportState().deadlineAt) - restored.exportState().lastNow).toBe(
      originalDeadline - at,
    );
    expect(restored.exportState().game.round).toBe(1);
    expect(alive(restored, wolf)).toBe(true);
    expect(
      restored
        .snapshotFor(wolf, restored.exportState().lastNow)
        .game.players.find((p) => p.id === knight)?.role,
    ).toBe(Role.KNIGHT);
  });
  it('lets the challenged Hunter eliminate the final wolf before declaring victory', () => {
    const s = start();
    day(s);
    expect(
      act(s, role(s, Role.KNIGHT), { type: 'knight-challenge', targetId: role(s, Role.HUNTER) }).ok,
    ).toBe(true);
    expect(
      act(s, role(s, Role.HUNTER), { type: 'hunter-shot', targetId: role(s, Role.WEREWOLF) }).ok,
    ).toBe(true);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
  });
  it('does not reset discussion or leak an unused charge to other players', () => {
    const s = start(8);
    day(s);
    const knight = role(s, Role.KNIGHT),
      wolf = role(s, Role.WEREWOLF),
      before = s.exportState().deadlineAt;
    expect(
      s.snapshotFor(wolf, s.exportState().lastNow).game.players.find((p) => p.id === knight)?.role,
    ).toBeNull();
    expect(
      JSON.stringify(buildVillagePublicView(s.snapshotFor(wolf, s.exportState().lastNow))),
    ).not.toContain('knight');
    expect(act(s, knight, { type: 'knight-challenge', targetId: wolf }).ok).toBe(true);
    expect(s.exportState().deadlineAt).toBe(before);
    expect(s.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
    expect(s.snapshotFor(knight, s.exportState().lastNow).actionRequired).toBe(false);
    expect(
      act(s, knight, { type: 'knight-challenge', targetId: role(s, Role.SEER) }),
    ).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
  });
  it('rejects illegal challenges and expired phases without consuming the charge', () => {
    const s = start(),
      knight = role(s, Role.KNIGHT);
    expect(
      act(s, knight, { type: 'knight-challenge', targetId: role(s, Role.WEREWOLF) }),
    ).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
    day(s);
    expect(
      act(s, role(s, Role.SEER), { type: 'knight-challenge', targetId: knight }),
    ).toMatchObject({ ok: false, code: 'WRONG_ROLE' });
    for (const targetId of [knight, 'foreign'])
      expect(act(s, knight, { type: 'knight-challenge', targetId })).toMatchObject({
        ok: false,
        code: 'INVALID_TARGET',
      });
    expect(
      act(
        s,
        knight,
        { type: 'knight-challenge', targetId: role(s, Role.WEREWOLF) },
        requireValue(s.exportState().deadlineAt),
      ),
    ).toMatchObject({ ok: false, code: 'PHASE_EXPIRED' });
    expect(s.snapshotFor(knight, s.exportState().lastNow).actionRequired).toBe(true);
    tick(s);
    expect(s.exportState().game.players.every((p) => p.isAlive)).toBe(true);
    tick(s);
    day(s);
    expect(s.exportState().game.round).toBe(2);
    expect(s.snapshotFor(knight, s.exportState().lastNow).actionRequired).toBe(true);
  });
  it('rejects contradictory saved charge and day continuation', () => {
    const s = start();
    day(s);
    expect(
      act(s, role(s, Role.KNIGHT), { type: 'knight-challenge', targetId: role(s, Role.HUNTER) }).ok,
    ).toBe(true);
    const invalid = s.exportState();
    Object.assign(requireValue(invalid.pendingHunterShot), { discussionRemainingMs: -1 });
    expect(() => GameSession.restore(invalid)).toThrow('Invalid pending Hunter');
    tick(s);
    const saved = s.exportState();
    saved.knightChallenge = null;
    expect(() => GameSession.restore(saved)).toThrow('Invalid saved Knight');
  });
  it('rejects an extra forged challenge victim even when its private result agrees', () => {
    const s = start(8);
    day(s);
    const knight = role(s, Role.KNIGHT);
    expect(act(s, knight, { type: 'knight-challenge', targetId: role(s, Role.WEREWOLF) }).ok).toBe(
      true,
    );
    const saved = s.exportState();
    requireValue(saved.game.players.find((p) => p.id === knight)).isAlive = false;
    requireValue(saved.knightChallenge).deadPlayerIds.push(knight);
    const result = requireValue(
      requireValue(saved.privateResults.find((entry) => entry.playerId === knight)).results.find(
        (result) => result.type === 'challenge',
      ),
    );
    result.deadPlayerIds.push(knight);
    expect(() => GameSession.restore(saved)).toThrow('Invalid saved Knight');
  });
  it('uses only an eligible recipient snapshot for its optional bot challenge', () => {
    const s = start();
    day(s);
    const view = s.snapshotFor(role(s, Role.KNIGHT), s.exportState().lastNow);
    const choice = chooseBotCommand(
      { ...view, myPlayer: { ...requireValue(view.myPlayer), isBot: true } },
      () => 0.5,
    );
    expect(choice?.type).toBe('knight-challenge');
    expect(
      s.dispatch(requireValue(view.myPlayer).id, requireValue(choice), s.exportState().lastNow).ok,
    ).toBe(true);
    expect(
      chooseBotCommand(
        {
          ...s.snapshotFor(requireValue(view.myPlayer).id, s.exportState().lastNow),
          myPlayer: {
            ...requireValue(
              s.snapshotFor(requireValue(view.myPlayer).id, s.exportState().lastNow).myPlayer,
            ),
            isBot: true,
          },
        },
        () => 0.5,
      ),
    ).toBeNull();
  });
});
