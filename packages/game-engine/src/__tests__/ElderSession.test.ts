import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  getDeckRoleCounts,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession, type SessionSavedState } from '../GameSession';

let sequence = 0;
const role = (s: GameSession, r: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === r)).id;
const alive = (s: GameSession, id: string) =>
  requireValue(s.exportState().game.players.find((p) => p.id === id)).isAlive;
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      commandId: `elder-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
function start(seats = 6) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      now: 0,
      host: { id: 'p0', username: 'Host' },
      config: { deckPreset: 'elder' },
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
const advance = (s: GameSession) =>
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
function attack(s: GameSession, targetId: string | null) {
  for (const p of s.exportState().game.players.filter((p) => p.role === Role.WEREWOLF && p.isAlive))
    expect(
      act(s, p.id, { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId })
        .ok,
    ).toBe(true);
}
function dawn(s: GameSession) {
  advance(s);
  advance(s);
}
function vote(s: GameSession, targetId: string | null) {
  advance(s);
  for (const p of s.exportState().game.players.filter((p) => p.isAlive))
    expect(act(s, p.id, { type: 'vote', targetId }).ok).toBe(true);
  advance(s);
}
function execution(s: GameSession) {
  dawn(s);
  vote(s, role(s, Role.ELDER));
}

describe('Elder live authority', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('completes ten restored bot matches at %i seats', (seats) => {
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
          config: { deckPreset: 'elder', practice: true },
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
        expect(s.runBots(s.exportState().lastNow).every((result) => result.ok)).toBe(true);
        s = GameSession.restore(reorder(s.exportState()) as SessionSavedState, random, () => 0.5);
        if (s.exportState().deadlineAt !== null) advance(s);
      }
      expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
    }
  });
  it.each([0, 2])('rejects configured Elder decks with %i Elders', (count) => {
    const roles = [Role.WEREWOLF, Role.SEER, Role.WITCH, Role.HUNTER].map((role) => ({
      role,
      count: 1,
    }));
    if (count) roles.push({ role: Role.ELDER, count });
    roles.push({ role: Role.VILLAGER, count: 7 - 4 - count });
    expect(
      () =>
        new GameSession({
          id: 'invalid',
          code: 'ABCDEF',
          now: 0,
          host: { id: 'host', username: 'Host' },
          config: { deckPreset: 'elder', roles },
        }),
    ).toThrow('Role composition does not match the deck');
  });
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'assigns the approved %i-seat composition and survives reordered recovery',
    (seats) => {
      const s = start(seats);
      expect(s.exportState().game.config.roles).toEqual(
        expect.arrayContaining(getDeckRoleCounts('elder', seats).filter((r) => r.count)),
      );
      expect(s.exportState().game.players.filter((p) => p.role === Role.ELDER)).toHaveLength(1);
      expect(s.exportState().game.players.filter((p) => p.role === Role.WEREWOLF)).toHaveLength(
        Math.floor(seats / 4),
      );
      expect(GameSession.restore(s.exportState()).exportState()).toEqual(s.exportState());
    },
  );
  it('absorbs one otherwise lethal pack attack, records private spent life, then dies to the next', () => {
    let s = start();
    const elder = role(s, Role.ELDER);
    attack(s, elder);
    dawn(s);
    expect(alive(s, elder)).toBe(true);
    expect(s.snapshotFor(elder, s.exportState().lastNow).elder).toEqual({
      extraLifeAvailable: false,
    });
    expect(s.snapshotFor(role(s, Role.SEER), s.exportState().lastNow).elder).toBeNull();
    expect(s.snapshotFor(elder, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'elder-survival',
      round: 1,
    });
    s = GameSession.restore(s.exportState());
    vote(s, null);
    attack(s, elder);
    dawn(s);
    expect(alive(s, elder)).toBe(false);
    expect(
      s.snapshotFor(role(s, Role.SEER), s.exportState().lastNow).villageAbilitiesSuppressed,
    ).toBe(false);
  });
  it('friendly healing prevents life consumption and repeated pack ballots count once', () => {
    const s = start(8),
      elder = role(s, Role.ELDER);
    attack(s, elder);
    advance(s);
    expect(act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    advance(s);
    expect(s.snapshotFor(elder, s.exportState().lastNow).elder).toEqual({
      extraLifeAvailable: true,
    });
    vote(s, null);
    attack(s, elder);
    dawn(s);
    expect(alive(s, elder)).toBe(true);
    expect(
      s
        .snapshotFor(elder, s.exportState().lastNow)
        .privateResults.filter((r) => r.type === 'elder-survival'),
    ).toHaveLength(1);
  });
  it('poison bypasses life even alongside an ordinary attack and never triggers suppression', () => {
    const s = start(),
      elder = role(s, Role.ELDER);
    attack(s, elder);
    advance(s);
    expect(
      act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: elder }).ok,
    ).toBe(true);
    advance(s);
    expect(alive(s, elder)).toBe(false);
    expect(
      s.snapshotFor(role(s, Role.SEER), s.exportState().lastNow).villageAbilitiesSuppressed,
    ).toBe(false);
    expect(GameSession.restore(s.exportState()).exportState()).toEqual(s.exportState());
  });
  it('resolved execution irreversibly disables Seer/Witch/Hunter, keeps history/inventory and ordinary votes', () => {
    let s = start(),
      seer = role(s, Role.SEER),
      witch = role(s, Role.WITCH),
      hunter = role(s, Role.HUNTER),
      wolf = role(s, Role.WEREWOLF),
      elder = role(s, Role.ELDER);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: wolf,
      }).ok,
    ).toBe(true);
    execution(s);
    expect(alive(s, elder)).toBe(false);
    s = GameSession.restore(s.exportState());
    for (const p of s.exportState().game.players) {
      const view = s.snapshotFor(p.id, s.exportState().lastNow);
      expect(view.villageAbilitiesSuppressed).toBe(true);
      if (p.team === Team.VILLAGE) {
        expect(view.actionRequired).toBe(false);
        expect(view.legalTargetIds).toEqual([]);
      }
    }
    expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: wolf,
      team: Team.WEREWOLF,
    });
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: wolf,
      }),
    ).toMatchObject({ ok: false, code: 'ABILITY_UNAVAILABLE' });
    const botView = s.snapshotFor(seer, s.exportState().lastNow);
    requireValue(botView.myPlayer).isBot = true;
    expect(chooseBotCommand(botView, () => 0)).toBeNull();
    attack(s, hunter);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: wolf })).toMatchObject(
      { ok: false, code: 'ABILITY_UNAVAILABLE' },
    );
    advance(s);
    expect(alive(s, hunter)).toBe(false);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.exportState().witchPotions).toMatchObject({
      healAvailable: true,
      poisonAvailable: true,
    });
    vote(s, wolf);
    expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(GameSession.restore(s.exportState()).exportState()).toEqual(s.exportState());
  });
  it('Hunter shooting Elder bypasses life without suppressing village powers', () => {
    const s = start(),
      elder = role(s, Role.ELDER),
      hunter = role(s, Role.HUNTER);
    attack(s, hunter);
    dawn(s);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(act(s, hunter, { type: 'hunter-shot', targetId: elder }).ok).toBe(true);
    expect(alive(s, elder)).toBe(false);
    expect(
      s.snapshotFor(role(s, Role.SEER), s.exportState().lastNow).villageAbilitiesSuppressed,
    ).toBe(false);
  });
  it('rejects erased/changed survival proof and resurrected extra life', () => {
    const s = start();
    attack(s, role(s, Role.ELDER));
    dawn(s);
    for (const mutate of [
      (saved: SessionSavedState) => {
        delete saved.elderSurvival;
      },
      (saved: SessionSavedState) => {
        requireValue(saved.elderSurvival).round++;
      },
      (saved: SessionSavedState) => {
        requireValue(saved.elderSurvival).actions = [];
      },
      (saved: SessionSavedState) => {
        requireValue(saved.elderSurvival).decision = { potion: 'heal' };
      },
    ]) {
      const saved = s.exportState();
      mutate(saved);
      expect(() => GameSession.restore(saved)).toThrow();
    }
  });
  it('rejects erased/changed execution proof, forged suppression and a disabled pending Hunter shot', () => {
    const s = start();
    execution(s);
    for (const mutate of [
      (saved: SessionSavedState) => {
        delete saved.elderExecution;
      },
      (saved: SessionSavedState) => {
        requireValue(saved.game.players.find((p) => p.role === Role.ELDER)).isAlive = true;
      },
      (saved: SessionSavedState) => {
        requireValue(saved.elderExecution).resolution.eliminatedId = role(s, Role.WEREWOLF);
      },
      (saved: SessionSavedState) => {
        requireValue(requireValue(saved.elderExecution).resolution.tally[0]).voteCount++;
      },
      (saved: SessionSavedState) => {
        saved.game.phase = GamePhase.HUNTER_SHOT;
        requireValue(saved.game.players.find((p) => p.role === Role.HUNTER)).isAlive = false;
        saved.pendingHunterShot = { playerId: role(s, Role.HUNTER), after: 'night' };
      },
    ]) {
      const saved = s.exportState();
      mutate(saved);
      expect(() => GameSession.restore(saved)).toThrow();
    }
  });
  it('rejects a forged frozen village effect after the Elder execution', () => {
    const s = start();
    execution(s);
    attack(s, role(s, Role.HUNTER));
    advance(s);
    const saved = s.exportState(),
      seer = role(s, Role.SEER),
      wolf = role(s, Role.WEREWOLF);
    requireValue(saved.pendingWitchNight).actions.push({
      actorId: seer,
      type: NightActionType.SEER_INVESTIGATE,
      targetId: wolf,
    });
    const original = requireValue(
      saved.receipts.filter((receipt) => receipt.command.type === 'night-action').at(-1),
    );
    const forged = structuredClone(original);
    forged.playerId = seer;
    forged.command = {
      type: 'night-action',
      actionType: NightActionType.SEER_INVESTIGATE,
      targetId: wolf,
      commandId: 'forged',
      matchId: 'match',
      phaseRevision: original.command.phaseRevision,
    };
    forged.result.commandId = 'forged';
    saved.receipts.push(forged);
    expect(() => GameSession.restore(saved)).toThrow();
  });
});
