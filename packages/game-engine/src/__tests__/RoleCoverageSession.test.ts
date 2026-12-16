import {
  DeckPresetSchema,
  GamePhase,
  NightActionType,
  Role,
  SESSION_ROLES,
  getDeckRoleCounts,
  deckMinimumSeats,
  type DeckPreset,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { GameSession } from '../GameSession';

let sequence = 0;
function act(session: GameSession, playerId: string, body: object) {
  const saved = session.exportState();
  return session.dispatch(
    playerId,
    {
      commandId: `coverage-${sequence++}`,
      matchId: saved.game.id,
      phaseRevision: saved.phaseRevision,
      ...body,
    } as SessionCommand,
    saved.lastNow,
  );
}
function start(preset: DeckPreset, seats = 8) {
  const session = new GameSession(
    {
      id: 'coverage',
      code: 'ABCDEF',
      now: 0,
      host: { id: 'p0', username: 'Host' },
      config: { deckPreset: preset },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let i = 1; i < seats; i++) session.admit({ id: `p${i}`, username: `Player ${i}` }, 0);
  for (const player of session.exportState().game.players)
    expect(act(session, player.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(session, 'p0', { type: 'start' }).ok).toBe(true);
  return session;
}
function advance(session: GameSession) {
  expect(session.tick(requireValue(session.exportState().deadlineAt))).toBe(true);
}
function investigate(session: GameSession, targetId: string | null) {
  const seer = requireValue(
    session.exportState().game.players.find((player) => player.role === Role.SEER),
  );
  expect(
    act(session, seer.id, {
      type: 'night-action',
      actionType: NightActionType.SEER_INVESTIGATE,
      targetId,
    }).ok,
  ).toBe(true);
}

describe('complete live role coverage and restore integrity', () => {
  it('rejects an erased resolved Seer finding after Classic discussion cancellation', () => {
    const session = start('classic');
    investigate(
      session,
      requireValue(
        session.exportState().game.players.find((player) => player.role === Role.WEREWOLF),
      ).id,
    );
    advance(session);
    session.cancel(session.exportState().lastNow);
    const saved = session.exportState();
    for (const entry of saved.privateResults)
      entry.results = entry.results.filter((result) => result.type !== 'investigation');
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it('retains valid Seer history after lawful receipt eviction and still checks recent targets', () => {
    const session = start('classic');
    const wolves = session
      .exportState()
      .game.players.filter((player) => player.role === Role.WEREWOLF);
    for (let round = 0; round < 260; round++) {
      investigate(session, round % 3 === 0 ? null : requireValue(wolves[round % 2]).id);
      advance(session);
      advance(session);
      for (const player of session.exportState().game.players)
        expect(act(session, player.id, { type: 'vote', targetId: null }).ok).toBe(true);
      advance(session);
    }
    const saved = session.exportState();
    expect(saved.receipts).toHaveLength(2048);
    expect(GameSession.restore(saved).exportState()).toEqual(saved);
    const finding = requireValue(
      saved.privateResults
        .flatMap((entry) => entry.results)
        .filter((result) => result.type === 'investigation')
        .at(-1),
    );
    finding.targetId = requireValue(wolves.find((player) => player.id !== finding.targetId)).id;
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it.each(['classic', 'witch'] as const)(
    'rejects changed unresolved Seer actions in %s',
    (preset) => {
      const session = start(preset),
        wolves = session
          .exportState()
          .game.players.filter((player) => player.role === Role.WEREWOLF);
      investigate(session, requireValue(wolves[0]).id);
      const saved = session.exportState();
      requireValue(
        saved.actions.find((action) => action.type === NightActionType.SEER_INVESTIGATE),
      ).targetId = requireValue(wolves[1]).id;
      expect(() => GameSession.restore(saved)).toThrow();
      if (preset === 'witch') {
        advance(session);
        const frozen = session.exportState();
        requireValue(
          requireValue(frozen.pendingWitchNight).actions.find(
            (action) => action.type === NightActionType.SEER_INVESTIGATE,
          ),
        ).targetId = requireValue(wolves[1]).id;
        expect(() => GameSession.restore(frozen)).toThrow();
      }
    },
  );
  it.each(DeckPresetSchema.options)(
    'rejects a foreign extra role in configured %s decks',
    (preset) => {
      const roles = getDeckRoleCounts(preset, 8)
        .filter((entry) => entry.count > 0)
        .map((entry) => ({ ...entry }));
      requireValue(roles.find((entry) => entry.role === Role.VILLAGER)).count--;
      const foreign = preset === 'knight' ? Role.DEFENDER : Role.KNIGHT;
      roles.push({ role: foreign, count: 1 });
      expect(
        () =>
          new GameSession({
            id: 'invalid',
            code: 'ABCDEF',
            now: 0,
            host: { id: 'host', username: 'Host' },
            config: { deckPreset: preset, roles },
          }),
      ).toThrow();
    },
  );
  it('admits every declared role exactly once in the live capability list', () => {
    expect(SESSION_ROLES).toHaveLength(24);
    expect(new Set(SESSION_ROLES)).toEqual(new Set(Object.values(Role)));
  });
  it.each(DeckPresetSchema.options)(
    'assigns and restores %s at every supported capacity',
    (preset) => {
      for (const seats of [6, 7, 8, 9, 10, 11, 12].filter(
        (count) => count >= deckMinimumSeats(preset),
      )) {
        const session = start(preset, seats),
          saved = session.exportState();
        expect(saved.game.players).toHaveLength(seats);
        expect(
          saved.game.players.filter((player) =>
            [
              Role.WEREWOLF,
              Role.WOLF_CUB,
              Role.BEAUTY_WEREWOLF,
              Role.ALPHA_WEREWOLF,
              Role.WHITE_WEREWOLF,
            ].some((candidate) => candidate === player.role),
          ),
        ).toHaveLength(seats <= 7 ? 1 : seats <= 11 ? 2 : 3);
        expect(GameSession.restore(saved).exportState()).toEqual(saved);
        session.cancel(saved.lastNow);
        expect(GameSession.restore(session.exportState()).exportState()).toEqual(
          session.exportState(),
        );
      }
    },
  );
  it.each([
    ['knight', Role.KNIGHT],
    ['idiot', Role.IDIOT],
    ['fortune-teller', Role.FORTUNE_TELLER],
  ] as const)('rejects missing and doubled configured %s roles', (preset, role) => {
    for (const count of [0, 2]) {
      const roles = getDeckRoleCounts(preset, 8)
        .map((entry) => ({
          ...entry,
          count:
            entry.role === role
              ? count
              : entry.role === Role.VILLAGER
                ? entry.count + 1 - count
                : entry.count,
        }))
        .filter((entry) => entry.count > 0);
      expect(
        () =>
          new GameSession({
            id: 'invalid',
            code: 'ABCDEF',
            now: 0,
            host: { id: 'host', username: 'Host' },
            config: { deckPreset: preset, roles },
          }),
      ).toThrow();
    }
  });
  it.each(DeckPresetSchema.options)(
    'rejects %s assignments contradicting the configured roster',
    (preset) => {
      const saved = start(preset).exportState();
      requireValue(saved.game.players.find((player) => player.role === Role.SEER)).role =
        Role.VILLAGER;
      expect(() => GameSession.restore(saved)).toThrow();
    },
  );
  it('rejects a missing Knight even before its challenge is used', () => {
    const saved = start('knight').exportState();
    requireValue(saved.game.players.find((player) => player.role === Role.KNIGHT)).role =
      Role.VILLAGER;
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it('retains a valid legacy configured assignment instead of retuning it to a new preset', () => {
    const saved = start('classic').exportState();
    saved.version = 1;
    delete saved.initialAssignments;
    delete saved.deckDefinition;
    delete saved.timelinePartial;
    delete saved.timeline;
    delete saved.nextTimelineSequence;
    delete saved.timelineVersion;
    const villager = requireValue(
      saved.game.players.find((player) => player.role === Role.VILLAGER),
    );
    villager.role = Role.WEREWOLF;
    villager.team = requireValue(
      saved.game.players.find((player) => player.role === Role.WEREWOLF),
    ).team;
    requireValue(saved.game.config.roles.find((entry) => entry.role === Role.VILLAGER)).count--;
    requireValue(saved.game.config.roles.find((entry) => entry.role === Role.WEREWOLF)).count++;
    const restored = GameSession.restore(saved).exportState();
    expect(restored.game).toEqual(saved.game);
    expect(restored.receipts).toEqual(saved.receipts);
    expect(restored.version).toBe(2);
  });
  it.each(['classic', 'witch', 'defender', 'alpha-werewolf'] as const)(
    'rejects a changed same-faction Seer finding in %s',
    (preset) => {
      const session = start(preset),
        wolves = session
          .exportState()
          .game.players.filter(
            (player) => player.role === Role.WEREWOLF || player.role === Role.ALPHA_WEREWOLF,
          );
      investigate(session, requireValue(wolves[0]).id);
      advance(session);
      if (session.exportState().game.phase === GamePhase.WITCH_ACTION) advance(session);
      const saved = session.exportState();
      const finding = requireValue(
        saved.privateResults
          .flatMap((entry) => entry.results)
          .find((result) => result.type === 'investigation'),
      );
      if (finding.type === 'investigation') finding.targetId = requireValue(wolves[1]).id;
      expect(() => GameSession.restore(saved)).toThrow();
    },
  );
  it('validates ordered historical findings across skips, timeouts and reordered receipts', () => {
    const session = start('classic'),
      wolves = session.exportState().game.players.filter((player) => player.role === Role.WEREWOLF);
    for (const targetId of [
      requireValue(wolves[0]).id,
      null,
      undefined,
      requireValue(wolves[1]).id,
    ]) {
      if (targetId !== undefined) investigate(session, targetId);
      advance(session);
      expect(GameSession.restore(session.exportState()).exportState()).toEqual(
        session.exportState(),
      );
      advance(session);
      advance(session);
    }
    const saved = session.exportState();
    saved.receipts.reverse();
    expect(GameSession.restore(saved).exportState()).toEqual(saved);
    const findings = saved.privateResults
      .flatMap((entry) => entry.results)
      .filter((result) => result.type === 'investigation');
    [requireValue(findings[0]).targetId, requireValue(findings[1]).targetId] = [
      requireValue(findings[1]).targetId,
      requireValue(findings[0]).targetId,
    ];
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it.each(['NIGHT', 'WITCH_ACTION', 'DAY_DISCUSSION'] as const)(
    'preserves cancelled %s saves with accepted Seer choices',
    (phase) => {
      const session = start('witch');
      investigate(
        session,
        requireValue(
          session.exportState().game.players.find((player) => player.role === Role.WEREWOLF),
        ).id,
      );
      if (phase !== 'NIGHT') advance(session);
      if (phase === 'DAY_DISCUSSION') advance(session);
      session.cancel(session.exportState().lastNow);
      expect(GameSession.restore(session.exportState()).exportState()).toEqual(
        session.exportState(),
      );
    },
  );
});
