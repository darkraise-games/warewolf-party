import {
  GamePhase,
  NightActionType,
  Role,
  Team,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { GameSession } from '../GameSession';

let sequence = 0;
function lobby(count = 6) {
  const session = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let i = 1; i < count; i++) session.admit({ id: `p${i}`, username: `Player ${i}` }, 0);
  return session;
}
function command(session: GameSession, playerId: string, body: object, now = 0) {
  return session.dispatch(
    playerId,
    {
      commandId: `command-${sequence++}`,
      matchId: 'match',
      phaseRevision: session.snapshotFor(playerId, now).phaseRevision,
      ...body,
    } as SessionCommand,
    now,
  );
}
function started(count = 6) {
  const session = lobby(count);
  for (let i = 0; i < count; i++)
    expect(command(session, `p${i}`, { type: 'ready', ready: true }).ok).toBe(true);
  expect(command(session, 'p0', { type: 'start' }).ok).toBe(true);
  return session;
}
function playerWithRole(session: GameSession, role: Role) {
  return requireValue(session.exportState().game.players.find((player) => player.role === role)).id;
}
function advance(session: GameSession) {
  const deadline = requireValue(session.snapshotFor('p0', 0).deadlineAt);
  session.tick(deadline);
  return deadline;
}
function voteAll(session: GameSession, targetId: string | null, now: number) {
  for (const player of session.snapshotFor('p0', now).game.players.filter((p) => p.isAlive)) {
    expect(command(session, player.id, { type: 'vote', targetId }, now).ok).toBe(true);
  }
}

describe('authoritative portable session', () => {
  it('keeps other living roles private after cancelling an active game', () => {
    const session = started();
    session.cancel(0);
    for (const player of session.exportState().game.players) {
      const snapshot = session.snapshotFor(player.id, 0);
      expect(
        snapshot.game.players
          .filter((other) => other.id !== player.id)
          .every((other) => other.role === null && other.team === null),
      ).toBe(true);
      expect(snapshot.myRole).toBe(player.role);
    }
  });
  it.each([true, false])(
    'uses roster names in death and vote announcements (display name: %s)',
    (withDisplayName) => {
      const identity = (index: number) => ({
        id: `p${index}`,
        username: `guest-${index}`,
        displayName: withDisplayName ? `Guest ${index}` : null,
      });
      const session = new GameSession(
        {
          id: 'match',
          code: 'ABCDEF',
          host: identity(0),
          now: 0,
          settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
        },
        () => 0.999,
      );
      for (let index = 1; index < 6; index++) session.admit(identity(index), 0);
      for (let index = 0; index < 6; index++)
        command(session, `p${index}`, { type: 'ready', ready: true });
      expect(command(session, 'p0', { type: 'start' }).ok).toBe(true);
      const victim = playerWithRole(session, Role.VILLAGER);
      const wolf = playerWithRole(session, Role.WEREWOLF);
      expect(
        command(session, wolf, {
          type: 'night-action',
          actionType: NightActionType.WEREWOLF_KILL,
          targetId: victim,
        }).ok,
      ).toBe(true);
      let now = advance(session);
      expect(session.snapshotFor('p0', now).announcements[0]?.message).toBe(
        withDisplayName ? 'Guest 3 died during the night.' : 'guest-3 died during the night.',
      );
      now = advance(session);
      voteAll(session, wolf, now);
      now = advance(session);
      expect(session.snapshotFor('p0', now).announcements[0]?.message).toBe(
        withDisplayName ? 'Guest 0 was eliminated.' : 'guest-0 was eliminated.',
      );
    },
  );

  it.each([6, 7, 8, 9, 10, 11, 12])(
    'starts supported capacity %i with exactly four supported roles',
    (count) => {
      const session = started(count);
      const roles = session.exportState().game.players.map((player) => player.role);
      expect(roles.filter((role) => role === Role.WEREWOLF)).toHaveLength(Math.floor(count / 4));
      expect(roles.filter((role) => role === Role.SEER)).toHaveLength(1);
      expect(roles.filter((role) => role === Role.DOCTOR)).toHaveLength(1);
      expect(roles.filter((role) => role === Role.VILLAGER)).toHaveLength(
        count - Math.floor(count / 4) - 2,
      );
    },
  );

  it('requires readiness again after lobby disconnect and preserves the active roster on rejoin', () => {
    const session = lobby();
    for (let i = 0; i < 6; i++) command(session, `p${i}`, { type: 'ready', ready: true });
    session.setConnected('p1', false, 0);
    expect(command(session, 'p1', { type: 'ready', ready: true })).toMatchObject({
      ok: false,
      code: 'NOT_CONNECTED',
    });
    session.setConnected('p1', true, 0);
    expect(command(session, 'p0', { type: 'start' })).toMatchObject({
      ok: false,
      code: 'NOT_READY',
    });
    command(session, 'p1', { type: 'ready', ready: true });
    expect(command(session, 'p0', { type: 'start' }).ok).toBe(true);
    expect(() => session.admit({ id: 'new', username: 'New' }, 0)).toThrow(/closed/);
    expect(() => session.remove('p1', 0)).toThrow(/active/);
    const before = session.snapshotFor('p1', 0).myRole;
    session.setConnected('p1', false, 0);
    session.setConnected('p1', true, 0);
    expect(session.snapshotFor('p1', 0).myRole).toBe(before);
  });

  it('rejects wrong-role, self-investigation, teammate attacks, absent targets and repeat submissions', () => {
    const session = started(8);
    const wolf = playerWithRole(session, Role.WEREWOLF);
    const seer = playerWithRole(session, Role.SEER);
    const villager = playerWithRole(session, Role.VILLAGER);
    expect(
      command(session, villager, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }),
    ).toMatchObject({ ok: false, code: 'WRONG_ROLE' });
    expect(
      command(session, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: wolf,
      }),
    ).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(
      command(session, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: seer,
      }),
    ).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(
      command(session, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: 'missing',
      }),
    ).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(
      command(session, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: null,
      }).ok,
    ).toBe(true);
    expect(
      command(session, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: wolf,
      }),
    ).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
  });

  it('resolves tied wolf choices without an arbitrary kill and hides wolf choices from villagers', () => {
    const session = started(8);
    const wolves = session.exportState().game.players.filter((p) => p.role === Role.WEREWOLF);
    const villagers = session.exportState().game.players.filter((p) => p.role === Role.VILLAGER);
    wolves.forEach((wolf, index) =>
      expect(
        command(session, wolf.id, {
          type: 'night-action',
          actionType: NightActionType.WEREWOLF_KILL,
          targetId: requireValue(villagers[index]).id,
        }).ok,
      ).toBe(true),
    );
    expect(session.snapshotFor(requireValue(villagers[0]).id, 0).submittedAction).toBeNull();
    expect(session.snapshotFor(requireValue(villagers[0]).id, 0).privateResults).toEqual([]);
    advance(session);
    expect(session.snapshotFor(requireValue(wolves[0]).id, 1000).privateResults).toEqual([
      { type: 'attack', round: 1, targetId: null, killed: false },
    ]);
    expect(session.snapshotFor(requireValue(villagers[0]).id, 1000).alivePlayerIds).toHaveLength(8);
  });

  it('enforces admission, capacity, host start, and ready connected players', () => {
    const session = lobby(12);
    expect(() => session.admit({ id: 'extra', username: 'Extra' }, 0)).toThrow(/full/i);
    expect(() => session.snapshotFor('stranger', 0)).toThrow(/admitted/i);
    expect(command(session, 'p1', { type: 'start' })).toMatchObject({
      ok: false,
      code: 'HOST_ONLY',
    });
    expect(command(session, 'p0', { type: 'start' })).toMatchObject({
      ok: false,
      code: 'NOT_READY',
    });
    session.remove('p11', 0);
    session.admit({ id: 'replacement', username: 'Replacement' }, 0);
    expect(session.snapshotFor('p0', 0).game.players).toHaveLength(12);
    expect(
      () =>
        new GameSession({
          id: 'x',
          code: 'x',
          host: { id: 'h', username: 'h' },
          now: 0,
          config: { maxPlayers: 20 },
        }),
    ).toThrow();
    expect(command(lobby(5), 'p0', { type: 'start' })).toMatchObject({
      ok: false,
      code: 'PLAYER_COUNT',
    });
  });

  it('projects only the recipient role, wolf teammates, and no mutable state references', () => {
    const session = started(8);
    const village = playerWithRole(session, Role.VILLAGER);
    const view = session.snapshotFor(village, 0);
    expect(view.myRole).toBe(Role.VILLAGER);
    expect(view.game.players.filter((p) => p.role !== null).map((p) => p.id)).toEqual([village]);
    expect(view.werewolfPlayerIds).toEqual([]);
    expect(view.privateResults).toEqual([]);
    requireValue(view.game.players[0]).isAlive = false;
    expect(session.exportState().game.players.every((p) => p.isAlive)).toBe(true);
    const wolf = session.snapshotFor(playerWithRole(session, Role.WEREWOLF), 0);
    expect(wolf.werewolfPlayerIds).toHaveLength(2);
    expect(wolf.legalTargetIds.every((id) => !wolf.werewolfPlayerIds.includes(id))).toBe(true);
  });

  it('rejects forged actors, stale/wrong-match/late commands and changed duplicate payloads', () => {
    const session = started();
    const seer = playerWithRole(session, Role.SEER);
    const wolf = playerWithRole(session, Role.WEREWOLF);
    const payload: SessionCommand = {
      type: 'night-action',
      actionType: NightActionType.SEER_INVESTIGATE,
      targetId: wolf,
      commandId: 'retry',
      matchId: 'match',
      phaseRevision: 1,
    };
    expect(session.dispatch('outsider', payload, 0)).toMatchObject({
      ok: false,
      code: 'NOT_ADMITTED',
    });
    expect(
      session.dispatch(seer, { ...payload, actorId: wolf } as SessionCommand, 0),
    ).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    expect(session.dispatch(seer, { ...payload, matchId: 'other' }, 0)).toMatchObject({
      ok: false,
      code: 'WRONG_MATCH',
    });
    expect(session.dispatch(seer, { ...payload, phaseRevision: 0 }, 0)).toMatchObject({
      ok: false,
      code: 'STALE_PHASE',
    });
    expect(session.dispatch(seer, payload, 0)).toMatchObject({ ok: true, duplicate: false });
    expect(session.dispatch(seer, payload, 0)).toMatchObject({ ok: true, duplicate: true });
    expect(session.dispatch(seer, { ...payload, targetId: null }, 0)).toMatchObject({
      ok: false,
      code: 'COMMAND_CONFLICT',
    });
    expect(
      command(
        session,
        wolf,
        { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId: seer },
        1000,
      ),
    ).toMatchObject({ ok: false, code: 'PHASE_EXPIRED' });
    session.tick(1000);
    expect(session.dispatch(seer, payload, 1000)).toMatchObject({ ok: true, duplicate: true });
    expect(command(session, seer, { type: 'vote', targetId: wolf }, 999)).toMatchObject({
      ok: false,
      code: 'INVALID_TIME',
    });
  });

  it('resolves protection, private investigations, and a complete village victory', () => {
    const session = started();
    const wolf = playerWithRole(session, Role.WEREWOLF);
    const seer = playerWithRole(session, Role.SEER);
    const doctor = playerWithRole(session, Role.DOCTOR);
    const villager = playerWithRole(session, Role.VILLAGER);
    expect(
      command(session, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: villager,
      }).ok,
    ).toBe(true);
    expect(
      command(session, doctor, {
        type: 'night-action',
        actionType: NightActionType.DOCTOR_PROTECT,
        targetId: villager,
      }).ok,
    ).toBe(true);
    expect(
      command(session, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: wolf,
      }).ok,
    ).toBe(true);
    advance(session);
    expect(session.snapshotFor(seer, 1000).privateResults).toEqual([
      { type: 'investigation', round: 1, targetId: wolf, team: Team.WEREWOLF },
    ]);
    expect(session.snapshotFor(doctor, 1000).privateResults).toEqual([
      { type: 'protection', round: 1, targetId: villager, saved: true },
    ]);
    expect(session.snapshotFor(villager, 1000).privateResults).toEqual([]);
    expect(session.snapshotFor(villager, 1000).game.players.every((p) => p.isAlive)).toBe(true);
    const now = advance(session);
    voteAll(session, wolf, now);
    advance(session);
    const end = session.snapshotFor(villager, 3000);
    expect(end.game.phase).toBe(GamePhase.GAME_OVER);
    expect(end.winResult).toMatchObject({ winningTeam: Team.VILLAGE });
    expect(requireValue(end.winResult).winnerIds).toHaveLength(5);
    expect(end.game.players.every((p) => p.role !== null)).toBe(true);
    expect(end.deadlineAt).toBeNull();
  });

  it('isolates revote candidates, clears submissions, and advances after a second tie', () => {
    const session = started();
    advance(session);
    let now = advance(session);
    for (let i = 0; i < 6; i++)
      expect(
        command(session, `p${i}`, { type: 'vote', targetId: i < 3 ? 'p0' : 'p1' }, now).ok,
      ).toBe(true);
    const previous = session.snapshotFor('p0', now);
    now = advance(session);
    const revote = session.snapshotFor('p0', now);
    expect(revote.game.phase).toBe(GamePhase.DAY_VOTING);
    expect(revote.voteRound).toBe(2);
    expect(revote.phaseRevision).toBe(previous.phaseRevision + 1);
    expect(revote.votes.hasVoted).toEqual([]);
    expect(revote.legalTargetIds).toEqual(['p0', 'p1']);
    expect(command(session, 'p0', { type: 'vote', targetId: 'p2' }, now)).toMatchObject({
      ok: false,
      code: 'INVALID_TARGET',
    });
    for (let i = 0; i < 6; i++)
      command(session, `p${i}`, { type: 'vote', targetId: i < 3 ? 'p0' : 'p1' }, now);
    now = advance(session);
    expect(session.snapshotFor('p0', now).game).toMatchObject({ phase: GamePhase.NIGHT, round: 2 });
    advance(session);
    now = advance(session);
    expect(session.snapshotFor('p0', now).voteRound).toBe(1);
    voteAll(session, null, now);
    advance(session);
    expect(session.snapshotFor('p0', 7000).game.round).toBe(3);
  });

  it('persists protection history, private results, receipts and disconnected identity across restoration', () => {
    let session = started();
    const doctor = playerWithRole(session, Role.DOCTOR);
    const targetId = playerWithRole(session, Role.VILLAGER);
    const payload: SessionCommand = {
      commandId: 'saved',
      matchId: 'match',
      phaseRevision: 1,
      type: 'night-action',
      actionType: NightActionType.DOCTOR_PROTECT,
      targetId,
    };
    expect(session.dispatch(doctor, payload, 0).ok).toBe(true);
    advance(session);
    session.setConnected(doctor, false, 1000);
    const saved = JSON.parse(JSON.stringify(session.exportState()));
    session = GameSession.restore(saved, () => 0.999);
    expect(requireValue(session.snapshotFor(doctor, 1000).myPlayer).isConnected).toBe(false);
    expect(session.snapshotFor(doctor, 1000).privateResults).toHaveLength(1);
    session.setConnected(doctor, true, 1000);
    expect(session.dispatch(doctor, payload, 1000)).toMatchObject({ ok: true, duplicate: true });
    advance(session);
    let now = advance(session);
    expect(
      command(
        session,
        doctor,
        { type: 'night-action', actionType: NightActionType.DOCTOR_PROTECT, targetId },
        now,
      ),
    ).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    advance(session);
    advance(session);
    now = advance(session);
    expect(
      command(
        session,
        doctor,
        { type: 'night-action', actionType: NightActionType.DOCTOR_PROTECT, targetId },
        now,
      ).ok,
    ).toBe(true);
  });

  it('completes a werewolf win over repeated rounds and rejects eliminated players', () => {
    const session = started();
    const wolf = playerWithRole(session, Role.WEREWOLF);
    let now = 0;
    let killed: string | undefined;
    while (session.snapshotFor(wolf, now).game.phase !== GamePhase.GAME_OVER) {
      const victim = requireValue(session.snapshotFor(wolf, now).legalTargetIds[0]);
      expect(
        command(
          session,
          wolf,
          { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId: victim },
          now,
        ).ok,
      ).toBe(true);
      now = advance(session);
      killed = victim;
      if (session.snapshotFor(wolf, now).game.phase === GamePhase.GAME_OVER) break;
      now = advance(session);
      expect(command(session, victim, { type: 'vote', targetId: wolf }, now)).toMatchObject({
        ok: false,
        code: 'DEAD_PLAYER',
      });
      voteAll(session, null, now);
      now = advance(session);
    }
    expect(killed).toBeDefined();
    expect(session.snapshotFor(wolf, now).winResult).toMatchObject({
      winningTeam: Team.WEREWOLF,
      winnerIds: [wolf],
    });
  });
});
