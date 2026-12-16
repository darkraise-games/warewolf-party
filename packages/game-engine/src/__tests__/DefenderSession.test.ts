import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  buildVillagePublicView,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession, type SessionSavedState } from '../GameSession';

let sequence = 0;
const role = (s: GameSession, value: Role) =>
  requireValue(s.exportState().game.players.find((player) => player.role === value)).id;
const living = (s: GameSession, id: string) =>
  requireValue(s.exportState().game.players.find((player) => player.id === id)).isAlive;
function act(s: GameSession, id: string, body: object) {
  return s.dispatch(
    id,
    {
      commandId: `defender-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
}
function start(seats = 6) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'defender' },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let index = 1; index < seats; index++)
    s.admit({ id: `p${index}`, username: `Player ${index}` }, 0);
  for (const player of s.exportState().game.players)
    expect(act(s, player.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(s, 'p0', { type: 'start' }).ok).toBe(true);
  return s;
}
function advance(s: GameSession) {
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
}
function protect(s: GameSession, targetId: string | null) {
  return act(s, role(s, Role.DEFENDER), {
    type: 'night-action',
    actionType: NightActionType.DEFENDER_PROTECT,
    targetId,
  });
}
function attack(s: GameSession, targetId: string | null) {
  for (const player of s
    .exportState()
    .game.players.filter((player) => player.isAlive && player.role === Role.WEREWOLF))
    expect(
      act(s, player.id, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId,
      }).ok,
    ).toBe(true);
}
function dawn(s: GameSession) {
  advance(s);
  advance(s);
}
function nextNight(s: GameSession) {
  advance(s);
  for (const player of s
    .exportState()
    .game.players.filter((player) => player.isAlive && player.isConnected))
    expect(act(s, player.id, { type: 'vote', targetId: null }).ok).toBe(true);
  advance(s);
}

describe('Defender live authority', () => {
  it.each([0, 2])('rejects trusted configured decks with %i Defenders', (count) => {
    const roles = [Role.WEREWOLF, Role.SEER, Role.WITCH, Role.HUNTER].map((role) => ({
      role,
      count: 1,
    }));
    if (count) roles.push({ role: Role.DEFENDER, count });
    roles.push({ role: Role.VILLAGER, count: 7 - 4 - count });
    expect(
      () =>
        new GameSession({
          id: 'invalid',
          code: 'ABCDEF',
          now: 0,
          host: { id: 'host', username: 'Host' },
          config: { deckPreset: 'defender', roles },
        }),
    ).toThrow('Role composition does not match the deck');
  });
  it('rejects a dead target and corrupt consecutive choices in active or frozen recovery', () => {
    const s = start(),
      hunter = role(s, Role.HUNTER),
      victim = role(s, Role.VILLAGER),
      defender = role(s, Role.DEFENDER);
    expect(protect(s, hunter).ok).toBe(true);
    attack(s, victim);
    dawn(s);
    nextNight(s);
    expect(protect(s, victim)).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(protect(s, role(s, Role.SEER)).ok).toBe(true);
    for (const frozen of [false, true]) {
      if (frozen) advance(s);
      const saved = s.exportState();
      const actions = frozen ? requireValue(saved.pendingWitchNight).actions : saved.actions;
      requireValue(actions.find((action) => action.actorId === defender)).targetId = hunter;
      const receipt = requireValue(
        saved.receipts.find(
          (entry) =>
            entry.playerId === defender &&
            entry.command.type === 'night-action' &&
            entry.command.phaseRevision === saved.phaseRevision - (frozen ? 1 : 0),
        ),
      );
      (receipt.command as Extract<SessionCommand, { type: 'night-action' }>).targetId = hunter;
      expect(() => GameSession.restore(saved)).toThrow('Invalid saved Defender protection');
    }
  });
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
            config: { deckPreset: 'defender', practice: true },
          },
          random,
        );
        for (let i = 1; i < seats; i++) s.addBot({ id: `bot${i}`, username: `Bot ${i}` }, 0);
        expect(act(s, 'human', { type: 'ready', ready: true }).ok).toBe(true);
        expect(act(s, 'human', { type: 'start' }).ok).toBe(true);
        const initial = s.exportState().game.players;
        expect(initial.filter((p) => p.role === Role.DEFENDER)).toHaveLength(1);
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
          if (s.exportState().deadlineAt !== null) advance(s);
        }
        expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
      }
    },
  );

  it('protects a Hunter without exposing the Defender choice or shortening either night stage', () => {
    const s = start(),
      defender = role(s, Role.DEFENDER),
      hunter = role(s, Role.HUNTER),
      witch = role(s, Role.WITCH);
    expect(s.snapshotFor(defender, 0).myTeam).toBe(Team.VILLAGE);
    expect(s.snapshotFor(defender, 0).legalTargetIds).not.toContain(defender);
    expect(protect(s, hunter).ok).toBe(true);
    attack(s, hunter);
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.WITCH_ACTION);
    expect(s.snapshotFor(witch, s.exportState().lastNow).witch?.attackedPlayerId).toBe(hunter);
    expect(requireValue(s.exportState().deadlineAt) - s.exportState().phaseStartedAt).toBe(30000);
    expect(s.snapshotFor(defender, s.exportState().lastNow).privateResults).toEqual([]);
    advance(s);
    expect(living(s, hunter)).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.snapshotFor(defender, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'protection',
      round: 1,
      targetId: hunter,
      saved: true,
    });
    expect(
      s
        .snapshotFor(witch, s.exportState().lastNow)
        .privateResults.some((result) => result.type === 'protection'),
    ).toBe(false);
    expect(
      JSON.stringify(buildVillagePublicView(s.snapshotFor(defender, s.exportState().lastNow))),
    ).not.toMatch(/DEFENDER_PROTECT|protectionHistory|saved/);
  });
  it('rejects self, foreign, wrong-role and changed choices, but permits protecting wolves', () => {
    const s = start(),
      defender = role(s, Role.DEFENDER),
      wolf = role(s, Role.WEREWOLF);
    expect(protect(s, defender)).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(protect(s, 'foreign')).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.DEFENDER_PROTECT,
        targetId: null,
      }),
    ).toMatchObject({ ok: false, code: 'WRONG_ROLE' });
    const command = {
      commandId: 'stable',
      matchId: 'match',
      phaseRevision: 1,
      type: 'night-action',
      actionType: NightActionType.DEFENDER_PROTECT,
      targetId: wolf,
    } as SessionCommand;
    expect(s.dispatch(defender, command, 0).ok).toBe(true);
    const restored = GameSession.restore(s.exportState());
    expect(restored.dispatch(defender, command, 0)).toMatchObject({ ok: true, duplicate: true });
    expect(
      restored.dispatch(defender, { ...command, targetId: null } as SessionCommand, 0),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
    expect(protect(restored, null)).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
  });
  it.each(['skip', 'timeout', 'disconnected'] as const)(
    'retains consecutive targeting through restore and resets it after %s',
    (mode) => {
      let s = start();
      const defender = role(s, Role.DEFENDER),
        hunter = role(s, Role.HUNTER);
      expect(protect(s, hunter).ok).toBe(true);
      dawn(s);
      nextNight(s);
      s = GameSession.restore(s.exportState());
      expect(s.snapshotFor(defender, s.exportState().lastNow).legalTargetIds).not.toContain(hunter);
      expect(protect(s, hunter)).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
      if (mode === 'skip') expect(protect(s, null).ok).toBe(true);
      if (mode === 'disconnected') s.setConnected(defender, false, s.exportState().lastNow);
      dawn(s);
      nextNight(s);
      s = GameSession.restore(s.exportState());
      s.setConnected(defender, true, s.exportState().lastNow);
      expect(s.snapshotFor(defender, s.exportState().lastNow).legalTargetIds).toContain(hunter);
      expect(protect(s, hunter).ok).toBe(true);
    },
  );
  it('spends redundant healing without a double-protection death', () => {
    const s = start(),
      hunter = role(s, Role.HUNTER),
      witch = role(s, Role.WITCH);
    expect(protect(s, hunter).ok).toBe(true);
    attack(s, hunter);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    advance(s);
    expect(living(s, hunter)).toBe(true);
    expect(s.exportState().witchPotions?.healAvailable).toBe(false);
  });
  it('retains accepted protection when Defender is poisoned in the same night', () => {
    const s = start(),
      defender = role(s, Role.DEFENDER),
      hunter = role(s, Role.HUNTER);
    expect(protect(s, hunter).ok).toBe(true);
    attack(s, hunter);
    advance(s);
    expect(
      act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: defender })
        .ok,
    ).toBe(true);
    advance(s);
    expect(living(s, defender)).toBe(false);
    expect(living(s, hunter)).toBe(true);
    expect(GameSession.restore(s.exportState()).exportState().game.phase).toBe(
      GamePhase.DAY_DISCUSSION,
    );
  });
  it('blocks poison on a shielded Hunter without opening a shot and still spends the potion', () => {
    const s = start(),
      hunter = role(s, Role.HUNTER),
      witch = role(s, Role.WITCH);
    expect(protect(s, hunter).ok).toBe(true);
    attack(s, hunter);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: hunter }).ok).toBe(
      true,
    );
    advance(s);
    expect(living(s, hunter)).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.exportState().witchPotions?.poisonAvailable).toBe(false);
    expect(GameSession.restore(s.exportState()).exportState()).toEqual(s.exportState());
  });
  it.each([Role.HUNTER, Role.WEREWOLF])(
    'gives the Seer generic No result for a shielded %s',
    (targetRole) => {
      const s = start(),
        seer = role(s, Role.SEER),
        targetId = role(s, targetRole);
      expect(protect(s, targetId).ok).toBe(true);
      expect(
        act(s, seer, {
          type: 'night-action',
          actionType: NightActionType.SEER_INVESTIGATE,
          targetId,
        }).ok,
      ).toBe(true);
      dawn(s);
      const result = s
        .snapshotFor(seer, s.exportState().lastNow)
        .privateResults.find((r) => r.type === 'investigation');
      expect(result).toEqual({ type: 'investigation', round: 1, targetId, team: null });
      expect(
        JSON.stringify(buildVillagePublicView(s.snapshotFor(seer, s.exportState().lastNow))),
      ).not.toMatch(/investigation|DEFENDER_PROTECT|protectionHistory/);
      expect(
        GameSession.restore(s.exportState()).snapshotFor(seer, s.exportState().lastNow)
          .privateResults,
      ).toContainEqual(result);
      for (const mutate of [
        (saved: SessionSavedState) => {
          const finding = requireValue(
            requireValue(saved.privateResults.find((e) => e.playerId === seer)).results.find(
              (r) => r.type === 'investigation',
            ),
          );
          if (finding.type === 'investigation') finding.team = Team.VILLAGE;
        },
        (saved: SessionSavedState) => {
          const finding = requireValue(
            requireValue(saved.privateResults.find((e) => e.playerId === seer)).results.find(
              (r) => r.type === 'investigation',
            ),
          );
          if (finding.type === 'investigation') finding.targetId = role(s, Role.DEFENDER);
        },
      ]) {
        const saved = s.exportState();
        mutate(saved);
        expect(() => GameSession.restore(saved)).toThrow(/investigation/i);
      }
      nextNight(s);
      const view = s.snapshotFor(seer, s.exportState().lastNow);
      requireValue(view.myPlayer).isBot = true;
      view.legalTargetIds = [targetId, role(s, Role.DEFENDER)];
      expect(chooseBotCommand(view, () => 0)).toMatchObject({ targetId });
    },
  );
  it('lets a shielded Seer send its own investigation', () => {
    const s = start(),
      seer = role(s, Role.SEER),
      wolf = role(s, Role.WEREWOLF);
    expect(protect(s, seer).ok).toBe(true);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: wolf,
      }).ok,
    ).toBe(true);
    dawn(s);
    expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: wolf,
      team: Team.WEREWOLF,
    });
  });
  it.each(['vote', 'shot'] as const)(
    'does not immunize the previous protected target against %s',
    (source) => {
      const s = start(),
        hunter = role(s, Role.HUNTER);
      expect(protect(s, hunter).ok).toBe(true);
      dawn(s);
      nextNight(s);
      const victim = role(s, Role.SEER);
      expect(protect(s, victim).ok).toBe(true);
      if (source === 'shot') attack(s, hunter);
      dawn(s);
      if (source === 'shot')
        expect(act(s, hunter, { type: 'hunter-shot', targetId: victim }).ok).toBe(true);
      else {
        advance(s);
        for (const player of s.exportState().game.players.filter((player) => player.isAlive))
          expect(act(s, player.id, { type: 'vote', targetId: victim }).ok).toBe(true);
        advance(s);
      }
      expect(living(s, victim)).toBe(false);
      expect(protect(s, victim).ok).toBe(false);
    },
  );
  it.each(['night', 'frozen'] as const)(
    'rejects corrupt accepted Defender decisions in %s state',
    (phase) => {
      const s = start(),
        defender = role(s, Role.DEFENDER);
      expect(protect(s, role(s, Role.HUNTER)).ok).toBe(true);
      if (phase === 'frozen') advance(s);
      for (const mutate of [
        (saved: SessionSavedState) => {
          (phase === 'night'
            ? saved.actions
            : requireValue(saved.pendingWitchNight).actions
          ).length = 0;
        },
        (saved: SessionSavedState) => {
          const action = requireValue(
            (phase === 'night' ? saved.actions : requireValue(saved.pendingWitchNight).actions)[0],
          );
          action.targetId = defender;
          const receipt = requireValue(
            saved.receipts.find(
              (entry) => entry.command.type === 'night-action' && entry.playerId === defender,
            ),
          );
          (receipt.command as Extract<SessionCommand, { type: 'night-action' }>).targetId =
            defender;
        },
      ]) {
        const saved = s.exportState();
        mutate(saved);
        expect(() => GameSession.restore(saved)).toThrow();
      }
    },
  );
  it('rejects missing/mismatched completed protection history, but restores cancellation', () => {
    const s = start();
    expect(protect(s, role(s, Role.HUNTER)).ok).toBe(true);
    dawn(s);
    nextNight(s);
    for (const mutate of [
      (saved: SessionSavedState) => {
        saved.protectionHistory = [];
      },
      (saved: SessionSavedState) => {
        requireValue(saved.protectionHistory[0]).targetId = role(s, Role.SEER);
      },
      (saved: SessionSavedState) => {
        requireValue(
          saved.privateResults.find((entry) => entry.playerId === role(s, Role.DEFENDER)),
        ).results = [];
      },
    ]) {
      const saved = s.exportState();
      mutate(saved);
      expect(() => GameSession.restore(saved)).toThrow();
    }
    s.cancel(s.exportState().lastNow);
    expect(GameSession.restore(s.exportState()).exportState().game.status).toBe(
      GameStatus.ABANDONED,
    );
  });
  it('investigates Defender as non-wolf and bots use only the private legal set', () => {
    const s = start(),
      defender = role(s, Role.DEFENDER),
      seer = role(s, Role.SEER);
    const view = s.snapshotFor(defender, 0);
    requireValue(view.myPlayer).isBot = true;
    const command = chooseBotCommand(view, () => 0) as Extract<
      SessionCommand,
      { type: 'night-action' }
    >;
    expect(command.actionType).toBe(NightActionType.DEFENDER_PROTECT);
    expect(view.legalTargetIds).toContain(command.targetId);
    view.legalTargetIds = [];
    expect(chooseBotCommand(view, () => 0)).toMatchObject({ targetId: null });
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: defender,
      }).ok,
    ).toBe(true);
    dawn(s);
    expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: defender,
      team: Team.VILLAGE,
    });
  });
});
