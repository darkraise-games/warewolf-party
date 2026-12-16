import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  type SessionCommand,
  type SessionSnapshot,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession } from '../GameSession';

function practice(random: () => number = () => 0.999) {
  const session = new GameSession(
    {
      id: 'practice',
      code: 'ABCDEF',
      host: { id: 'human', username: 'Human' },
      now: 0,
      config: { allowBots: true, practice: true },
    },
    random,
  );
  for (let index = 1; index <= 5; index++)
    session.addBot({ id: `bot:${index}`, username: `Bot ${index}` }, 0);
  return session;
}
function start(session: GameSession) {
  expect(
    session.dispatch(
      'human',
      { commandId: 'ready', matchId: 'practice', phaseRevision: 0, type: 'ready', ready: true },
      0,
    ).ok,
  ).toBe(true);
  expect(
    session.dispatch(
      'human',
      { commandId: 'start', matchId: 'practice', phaseRevision: 0, type: 'start' },
      0,
    ).ok,
  ).toBe(true);
}
function votingView(role: Role = Role.VILLAGER): SessionSnapshot {
  const session = practice();
  start(session);
  session.tick(requireValue(session.snapshotFor('human', 0).deadlineAt));
  session.tick(requireValue(session.snapshotFor('human', 0).deadlineAt));
  const snapshot = session.snapshotFor('bot:1', session.exportState().lastNow);
  snapshot.myRole = role;
  requireValue(snapshot.myPlayer).role = role;
  snapshot.privateResults = [];
  return snapshot;
}

describe('snapshot-limited practice bots', () => {
  it('labels bot seats, auto-readies them, and leaves human identity unchanged', () => {
    const session = practice();
    const view = session.snapshotFor('human', 0);
    expect(view.game.players.filter((player) => player.isBot)).toHaveLength(5);
    expect(view.myPlayer).toMatchObject({ isBot: false, isReady: false });
    expect(
      view.game.players
        .filter((player) => player.isBot)
        .every((player) => player.isReady && player.isConnected),
    ).toBe(true);
    session.setConnected('bot:1', false, 0);
    expect(requireValue(session.snapshotFor('bot:1', 0).myPlayer).isConnected).toBe(true);
    start(session);
    expect(session.snapshotFor('human', 0).game.settings).toMatchObject({
      nightDuration: 20,
      dayDiscussionDuration: 15,
      dayVotingDuration: 20,
    });
  });

  it('enforces capability, capacity, bot-only removal, and lobby admission', () => {
    const disabled = new GameSession({
      id: 'public',
      code: 'PUBLIC',
      host: { id: 'human', username: 'Human' },
      now: 0,
      config: { allowBots: false },
    });
    expect(() => disabled.addBot({ id: 'bot:1', username: 'Bot' }, 0)).toThrow(/disabled/i);
    const session = practice();
    expect(() => session.removeBot('human', 0)).toThrow(/bot/i);
    expect(() => session.addBot({ id: 'human', username: 'Replacement' }, 0)).toThrow(/admitted/i);
    for (let index = 6; index < 12; index++)
      session.addBot({ id: `bot:${index}`, username: `Bot ${index}` }, 0);
    expect(() => session.addBot({ id: 'bot:12', username: 'Extra' }, 0)).toThrow(/full/i);
    session.removeBot('bot:11', 0);
    expect(session.snapshotFor('human', 0).game.players).toHaveLength(11);
    start(session);
    expect(() => session.addBot({ id: 'bot:new', username: 'Extra' }, 0)).toThrow(/closed/i);
    expect(() => session.removeBot('bot:1', 0)).toThrow(/active/i);
  });

  it('accepts decisions only through the trusted runner and persists one command per bot per phase', () => {
    let session = practice();
    start(session);
    const bot = requireValue(
      session
        .exportState()
        .game.players.find((player) => player.isBot && player.role === Role.SEER),
    );
    const command = requireValue(chooseBotCommand(session.snapshotFor(bot.id, 0), () => 0));
    expect(session.dispatch(bot.id, command, 0)).toMatchObject({
      ok: false,
      code: 'BOT_CONTROLLED',
    });
    expect(session.runBots(0).every((result) => result.ok)).toBe(true);
    const before = session.exportState();
    expect(before.actions.filter((action) => action.actorId === bot.id)).toHaveLength(1);
    expect(session.runBots(0)).toEqual([]);
    session = GameSession.restore(JSON.parse(JSON.stringify(before)), () => 0.5);
    expect(session.runBots(0)).toEqual([]);
    expect(session.exportState().receipts).toHaveLength(before.receipts.length);
    expect(session.snapshotFor(bot.id, 0).myPlayer).toMatchObject({
      isBot: true,
      isReady: true,
      isConnected: true,
    });
  });

  it('treats old absent flags as human and rejects a persisted bot host', () => {
    const session = practice();
    const saved = session.exportState();
    saved.game.players.forEach((player) => {
      delete player.isBot;
    });
    delete saved.game.config.allowBots;
    const restored = GameSession.restore(saved);
    expect(
      restored.snapshotFor('human', 0).game.players.every((player) => player.isBot === false),
    ).toBe(true);
    expect(restored.snapshotFor('human', 0).game.config.allowBots).toBe(false);
    const invalid = session.exportState();
    requireValue(invalid.game.players[0]).isBot = true;
    expect(() => GameSession.restore(invalid)).toThrow(/host/i);
  });

  it('uses only the Seer own findings and never votes for known wolf teammates', () => {
    const seer = votingView(Role.SEER);
    seer.privateResults = [
      { type: 'investigation', round: 1, targetId: 'bot:4', team: Team.WEREWOLF },
    ];
    expect(chooseBotCommand(seer, () => 0)).toMatchObject({ type: 'vote', targetId: 'bot:4' });
    const wolf = votingView(Role.WEREWOLF);
    wolf.werewolfPlayerIds = ['bot:1', 'human', 'bot:2'];
    for (const random of [0, 0.5, 0.999]) {
      const decision = requireValue(chooseBotCommand(wolf, () => random));
      expect(
        'targetId' in decision &&
          wolf.werewolfPlayerIds.some((candidate) => candidate === decision.targetId),
      ).toBe(false);
    }
  });

  it('does not inspect other players roles and generates stable command IDs for each phase', () => {
    const snapshot = votingView();
    Object.defineProperty(snapshot.game, 'players', {
      get: () => {
        throw new Error('Other role data must not be read');
      },
    });
    const first = requireValue(chooseBotCommand(snapshot, () => 0));
    const retry = requireValue(chooseBotCommand(snapshot, () => 0));
    expect(retry).toEqual(first);
    const next = requireValue(
      chooseBotCommand({ ...snapshot, phaseRevision: snapshot.phaseRevision + 1 }, () => 0),
    );
    expect(next.commandId).not.toBe(first.commandId);
  });

  it('does not submit bot commands after the phase deadline or repeat protection on consecutive nights', () => {
    const session = practice(() => 0.999);
    start(session);
    const doctor = requireValue(
      session.exportState().game.players.find((player) => player.role === Role.DOCTOR),
    );
    const firstDeadline = requireValue(session.snapshotFor('human', 0).deadlineAt);
    expect(session.runBots(firstDeadline)).toEqual([]);
    session.runBots(0);
    const firstTarget = requireValue(session.snapshotFor(doctor.id, 0).submittedAction).targetId;
    session.tick(firstDeadline);
    session.tick(requireValue(session.snapshotFor('human', firstDeadline).deadlineAt));
    session.tick(requireValue(session.snapshotFor('human', firstDeadline).deadlineAt));
    const now = session.exportState().lastNow;
    expect(session.snapshotFor(doctor.id, now).legalTargetIds).not.toContain(firstTarget);
    session.runBots(now);
    expect(requireValue(session.snapshotFor(doctor.id, now).submittedAction).targetId).not.toBe(
      firstTarget,
    );
  });

  it('chooses Doctor targets from legal protection history and does not act after elimination', () => {
    const session = practice();
    start(session);
    const doctor = requireValue(
      session.exportState().game.players.find((player) => player.role === Role.DOCTOR),
    );
    const snapshot = session.snapshotFor(doctor.id, 0);
    snapshot.legalTargetIds = ['human'];
    expect(chooseBotCommand(snapshot, () => 0)).toMatchObject({
      type: 'night-action',
      actionType: NightActionType.DOCTOR_PROTECT,
      targetId: 'human',
    });
    requireValue(snapshot.myPlayer).isAlive = false;
    expect(chooseBotCommand(snapshot, () => 0)).toBeNull();
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'finishes normal six-seat practice with seed %i across restores',
    (seed) => {
      let state = seed;
      const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
      let session = practice(random);
      start(session);
      for (
        let phase = 0;
        phase < 80 && session.exportState().game.status !== GameStatus.COMPLETED;
        phase++
      ) {
        const now = session.exportState().lastNow;
        session.runBots(now);
        const human = session.snapshotFor('human', now);
        if (human.actionRequired) {
          const body =
            human.game.phase === GamePhase.DAY_VOTING
              ? { type: 'vote', targetId: null }
              : {
                  type: 'night-action',
                  targetId: null,
                  actionType:
                    human.myRole === Role.WEREWOLF
                      ? NightActionType.WEREWOLF_KILL
                      : human.myRole === Role.DOCTOR
                        ? NightActionType.DOCTOR_PROTECT
                        : NightActionType.SEER_INVESTIGATE,
                };
          expect(
            session.dispatch(
              'human',
              {
                commandId: `human-${phase}`,
                matchId: 'practice',
                phaseRevision: human.phaseRevision,
                ...body,
              } as SessionCommand,
              now,
            ).ok,
          ).toBe(true);
        }
        session = GameSession.restore(JSON.parse(JSON.stringify(session.exportState())), random);
        session.tick(requireValue(session.snapshotFor('human', now).deadlineAt));
      }
      expect(session.exportState().game.status).toBe(GameStatus.COMPLETED);
      expect(session.snapshotFor('human', session.exportState().lastNow).winResult).not.toBeNull();
    },
  );
});
