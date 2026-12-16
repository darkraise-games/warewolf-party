import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  TieBreakRule,
  VoteResult,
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
function choice(s: GameSession, body: object): SessionCommand {
  return {
    commandId: `idiot-${sequence++}`,
    matchId: 'match',
    phaseRevision: s.exportState().phaseRevision,
    ...body,
  } as SessionCommand;
}
function act(s: GameSession, id: string, body: object) {
  return s.dispatch(id, choice(s, body), s.exportState().lastNow);
}
function tick(s: GameSession) {
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
}
function start(seats = 6, tieBreakRule = TieBreakRule.REVOTE) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host', characterVariant: 'female' },
      now: 0,
      config: { deckPreset: 'idiot', tieBreakRule, revealRoleOnDeath: false },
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
function voting(s: GameSession) {
  tick(s);
  tick(s);
  tick(s);
}
function votes(s: GameSession, targetId: string | null, exclude: string[] = []) {
  for (const p of s.exportState().game.players.filter((p) => p.isAlive && !exclude.includes(p.id)))
    expect(act(s, p.id, { type: 'vote', targetId }).ok).toBe(true);
}
function reveal(s: GameSession) {
  voting(s);
  votes(s, role(s, Role.IDIOT));
  tick(s);
}

describe('Idiot authority', () => {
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
            config: { deckPreset: 'idiot', practice: true },
          },
          random,
        );
        for (let i = 1; i < seats; i++) s.addBot({ id: `bot${i}`, username: `Bot ${i}` }, 0);
        expect(act(s, 'human', { type: 'ready', ready: true }).ok).toBe(true);
        expect(act(s, 'human', { type: 'start' }).ok).toBe(true);
        const initial = s.exportState().game.players;
        expect(initial.filter((p) => p.role === Role.IDIOT)).toHaveLength(1);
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
    'assigns one Idiot with exact Witch-base composition at %i seats',
    (seats) => {
      const s = start(seats),
        players = s.exportState().game.players;
      for (const value of [Role.IDIOT, Role.SEER, Role.WITCH, Role.HUNTER])
        expect(players.filter((p) => p.role === value)).toHaveLength(1);
      expect(players.filter((p) => p.role === Role.WEREWOLF)).toHaveLength(Math.floor(seats / 4));
      expect(players.filter((p) => p.role === Role.DOCTOR)).toHaveLength(0);
      expect(players.find((p) => p.id === 'p0')?.characterVariant).toBe('female');
    },
  );
  it('reveals only after vote resolution, preserves life and original vote retries, then removes voting rights', () => {
    const s = start(),
      idiot = role(s, Role.IDIOT),
      wolf = role(s, Role.WEREWOLF);
    expect(s.snapshotFor(wolf, 0).game.players.find((p) => p.id === idiot)?.role).toBeNull();
    voting(s);
    const original = choice(s, { type: 'vote', targetId: idiot });
    expect(s.dispatch(idiot, original, s.exportState().lastNow).ok).toBe(true);
    votes(s, idiot, [idiot]);
    expect(
      s.snapshotFor(wolf, s.exportState().lastNow).game.players.find((p) => p.id === idiot)?.role,
    ).toBeNull();
    tick(s);
    expect(alive(s, idiot)).toBe(true);
    expect(s.exportState().lastVote).toMatchObject({
      result: VoteResult.IDIOT_REVEALED,
      eliminatedId: null,
    });
    const view = s.snapshotFor(wolf, s.exportState().lastNow);
    expect(view.game.players.find((p) => p.id === idiot)?.role).toBe(Role.IDIOT);
    expect(view.announcements[0]?.message).toContain('lost their vote');
    expect(
      GameSession.restore(s.exportState()).dispatch(idiot, original, s.exportState().lastNow),
    ).toMatchObject({ ok: true, duplicate: true });
    voting(s);
    expect(s.snapshotFor(idiot, s.exportState().lastNow).actionRequired).toBe(false);
    expect(act(s, idiot, { type: 'vote', targetId: wolf })).toMatchObject({
      ok: false,
      code: 'VOTE_UNAVAILABLE',
    });
    const votesState = s.snapshotFor(wolf, s.exportState().lastNow).votes as typeof view.votes & {
      eligibleVoterIds: string[];
    };
    expect(votesState.eligibleVoterIds).not.toContain(idiot);
    expect(votesState.eligibleVoterIds).toHaveLength(5);
    expect(s.snapshotFor(wolf, s.exportState().lastNow).legalTargetIds).not.toContain(idiot);
    expect(act(s, wolf, { type: 'vote', targetId: idiot })).toMatchObject({
      ok: false,
      code: 'INVALID_TARGET',
    });
    const botView = s.snapshotFor(idiot, s.exportState().lastNow);
    expect(
      chooseBotCommand(
        { ...botView, myPlayer: { ...requireValue(botView.myPlayer), isBot: true } },
        () => 0.5,
      ),
    ).toBeNull();
  });
  it.each([TieBreakRule.REVOTE, TieBreakRule.NO_ELIMINATION])(
    'does not reveal on an unresolved %s tie',
    (rule) => {
      const s = start(6, rule);
      voting(s);
      const players = s.exportState().game.players,
        idiot = role(s, Role.IDIOT),
        other = role(s, Role.SEER);
      for (let i = 0; i < players.length; i++)
        expect(
          act(s, requireValue(players[i]).id, {
            type: 'vote',
            targetId: i < 4 ? (i % 2 ? other : idiot) : null,
          }).ok,
        ).toBe(true);
      tick(s);
      expect(
        s.snapshotFor(idiot, s.exportState().lastNow).game.players.find((p) => p.id === idiot)
          ?.isAlive,
      ).toBe(true);
      expect(
        s.snapshotFor(other, s.exportState().lastNow).game.players.find((p) => p.id === idiot)
          ?.role,
      ).toBeNull();
      if (rule === TieBreakRule.REVOTE) {
        votes(s, idiot);
        tick(s);
        expect(s.exportState().lastVote?.result).toBe(VoteResult.IDIOT_REVEALED);
      } else expect(s.exportState().lastVote?.result).toBe(VoteResult.NO_ELIMINATION);
    },
  );
  it('reveals when a resolved random tie selects Idiot', () => {
    const s = start(6, TieBreakRule.RANDOM);
    voting(s);
    const players = s.exportState().game.players;
    for (let i = 0; i < players.length; i++)
      expect(
        act(s, requireValue(players[i]).id, {
          type: 'vote',
          targetId: i < 4 ? (i % 2 ? role(s, Role.SEER) : role(s, Role.IDIOT)) : null,
        }).ok,
      ).toBe(true);
    tick(s);
    expect(s.exportState().lastVote?.result).toBe(VoteResult.IDIOT_REVEALED);
    expect(GameSession.restore(s.exportState()).exportState().game.players).toEqual(
      s.exportState().game.players,
    );
  });
  it('permits poison after reveal without another survival or neutral victory', () => {
    const s = start(),
      idiot = role(s, Role.IDIOT);
    reveal(s);
    tick(s);
    expect(
      act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: idiot }).ok,
    ).toBe(true);
    tick(s);
    expect(alive(s, idiot)).toBe(false);
    expect(s.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
    expect(
      GameSession.restore(s.exportState()).snapshotFor(idiot, s.exportState().lastNow).myPlayer
        ?.isAlive,
    ).toBe(false);
  });
  it('permits a normal wolf attack before reveal', () => {
    const s = start(),
      idiot = role(s, Role.IDIOT);
    expect(
      act(s, role(s, Role.WEREWOLF), {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: idiot,
      }).ok,
    ).toBe(true);
    tick(s);
    tick(s);
    expect(alive(s, idiot)).toBe(false);
    expect(
      s
        .exportState()
        .privateResults.flatMap((entry) => entry.results)
        .some((result) => result.type === 'idiot-reveal'),
    ).toBe(false);
  });
  it('allows the revealed Idiot to be shot by a dying Hunter', () => {
    const s = start(),
      idiot = role(s, Role.IDIOT);
    reveal(s);
    voting(s);
    votes(s, role(s, Role.HUNTER), [idiot]);
    tick(s);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(act(s, role(s, Role.HUNTER), { type: 'hunter-shot', targetId: idiot }).ok).toBe(true);
    expect(alive(s, idiot)).toBe(false);
  });
  it('excludes nonvoting Idiot from opposition without removing village winner eligibility', () => {
    const s = start(),
      idiot = role(s, Role.IDIOT);
    reveal(s);
    expect(
      act(s, role(s, Role.WEREWOLF), {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: role(s, Role.SEER),
      }).ok,
    ).toBe(true);
    tick(s);
    expect(
      act(s, role(s, Role.WITCH), {
        type: 'witch-action',
        potion: 'poison',
        targetId: role(s, Role.VILLAGER),
      }).ok,
    ).toBe(true);
    tick(s);
    tick(s);
    votes(s, role(s, Role.WITCH), [idiot]);
    tick(s);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.WEREWOLF);
    expect(alive(s, idiot)).toBe(true);
    const village = start();
    reveal(village);
    voting(village);
    votes(village, role(village, Role.WEREWOLF), [role(village, Role.IDIOT)]);
    tick(village);
    expect(village.exportState().winResult?.winnerIds).toContain(role(village, Role.IDIOT));
  });
  it('rejects a refunded reveal or corrupted frozen vote proof', () => {
    const s = start();
    reveal(s);
    const refunded = s.exportState() as ReturnType<GameSession['exportState']> & {
      idiotReveal: unknown;
    };
    refunded.idiotReveal = null;
    expect(() => GameSession.restore(refunded)).toThrow('Invalid saved Idiot');
    const forged = JSON.parse(JSON.stringify(s.exportState())) as typeof refunded & {
      idiotReveal: { resolution: { tally: Array<{ voteCount: number }> } };
    };
    requireValue(forged.idiotReveal.resolution.tally[0]).voteCount += 1;
    expect(() => GameSession.restore(forged)).toThrow('Invalid saved Idiot');
    s.cancel(s.exportState().lastNow);
    expect(s.exportState().winResult).toBeNull();
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('rejects a frozen reveal proof that contradicts retained accepted votes', () => {
    const s = start();
    voting(s);
    const idiot = role(s, Role.IDIOT),
      seer = role(s, Role.SEER),
      wolf = role(s, Role.WEREWOLF);
    for (const player of s.exportState().game.players)
      expect(
        act(s, player.id, { type: 'vote', targetId: player.id === wolf ? seer : idiot }).ok,
      ).toBe(true);
    tick(s);
    const forged = s.exportState(),
      tally = requireValue(forged.idiotReveal).resolution.tally;
    const majority = requireValue(tally.find((entry) => entry.playerId === idiot)),
      minority = requireValue(tally.find((entry) => entry.playerId === seer));
    const swapped = requireValue(majority.voters[0]);
    majority.voters[0] = wolf;
    minority.voters[0] = swapped;
    expect(() => GameSession.restore(forged)).toThrow('Invalid saved Idiot');
  });
});
