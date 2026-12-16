import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  type SessionCommand,
  type RoleConfig,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession } from '../GameSession';

let sequence = 0;
function act(
  session: GameSession,
  actor: string,
  body: object,
  now = session.exportState().lastNow,
) {
  return session.dispatch(
    actor,
    {
      commandId: `h-${sequence++}`,
      matchId: 'match',
      phaseRevision: session.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    now,
  );
}
function start(seats = 8, botHunter = false, roles?: RoleConfig[]) {
  const session = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'hunter', ...(roles ? { roles } : {}) },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
  );
  for (let i = 1; i < seats; i++) {
    const identity = { id: `p${i}`, username: `Player ${i}` };
    if (botHunter && i === Math.floor(seats / 4) + 2) session.addBot(identity, 0);
    else session.admit(identity, 0);
  }
  for (const player of session.exportState().game.players.filter((p) => !p.isBot))
    act(session, player.id, { type: 'ready', ready: true });
  expect(act(session, 'p0', { type: 'start' }).ok).toBe(true);
  return session;
}
const roleId = (s: GameSession, role: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === role)).id;
function advance(s: GameSession) {
  const now = requireValue(s.exportState().deadlineAt);
  expect(s.tick(now)).toBe(true);
  return now;
}
function attack(s: GameSession, id: string) {
  for (const wolf of s.exportState().game.players.filter((p) => p.role === Role.WEREWOLF)) {
    expect(
      act(s, wolf.id, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: id,
      }).ok,
    ).toBe(true);
  }
}
function vote(s: GameSession, id: string) {
  for (const p of s.exportState().game.players.filter((p) => p.isAlive))
    expect(act(s, p.id, { type: 'vote', targetId: id }).ok).toBe(true);
  advance(s);
}
function reachParity(s: GameSession) {
  const villagers = s.exportState().game.players.filter((player) => player.role === Role.VILLAGER);
  attack(s, requireValue(villagers[0]).id);
  advance(s);
  advance(s);
  vote(s, requireValue(villagers[1]).id);
  attack(s, requireValue(villagers[2]).id);
  advance(s);
  advance(s);
  vote(s, roleId(s, Role.HUNTER));
}

describe('Hunter final decision', () => {
  it.each([6, 7, 8, 9, 10, 11, 12])('assigns exactly one Hunter at %i seats', (seats) => {
    const s = start(seats);
    const roles = s.exportState().game.players.map((p) => p.role);
    expect(roles.filter((r) => r === Role.HUNTER)).toHaveLength(1);
    expect(roles.filter((r) => r === Role.WEREWOLF)).toHaveLength(Math.floor(seats / 4));
  });

  it('prompts only the newly dead Hunter, keeps the actor private and resumes the same day after shooting', () => {
    const s = start();
    const hunter = roleId(s, Role.HUNTER);
    const wolf = roleId(s, Role.WEREWOLF);
    expect(act(s, hunter, { type: 'hunter-shot', targetId: wolf })).toMatchObject({
      ok: false,
      code: 'WRONG_PHASE',
    });
    attack(s, hunter);
    const now = advance(s);
    const mine = s.snapshotFor(hunter, now);
    const other = s.snapshotFor(wolf, now);
    expect(mine.game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(mine.deadlineAt).toBe(now + 30_000);
    expect(mine.myPlayer?.isAlive).toBe(false);
    expect(mine.actionRequired).toBe(true);
    expect(mine.legalTargetIds).toHaveLength(7);
    expect(other.actionRequired).toBe(false);
    expect(other.legalTargetIds).toEqual([]);
    expect(other.game.players.find((p) => p.id === hunter)?.role).toBeNull();
    expect(JSON.stringify(other)).not.toContain('pendingHunterShot');
    expect(act(s, wolf, { type: 'hunter-shot', targetId: hunter })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    expect(act(s, hunter, { type: 'hunter-shot', targetId: hunter })).toMatchObject({
      ok: false,
      code: 'INVALID_TARGET',
    });
    const command = {
      type: 'hunter-shot',
      targetId: wolf,
      commandId: 'same-shot',
      matchId: 'match',
      phaseRevision: mine.phaseRevision,
    } as SessionCommand;
    expect(s.dispatch(hunter, command, now).ok).toBe(true);
    expect(s.dispatch(hunter, command, now)).toMatchObject({ ok: true, duplicate: true });
    expect(s.snapshotFor(hunter, now).game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.exportState().game.round).toBe(1);
    expect(s.exportState().game.players.find((p) => p.id === wolf)?.isAlive).toBe(false);
    expect(s.snapshotFor(wolf, now).announcements.at(-1)?.data).toMatchObject({
      deadPlayerIds: [wolf],
    });
    expect(act(s, hunter, { type: 'hunter-shot', targetId: null })).toMatchObject({
      ok: false,
      code: 'WRONG_PHASE',
    });
    advance(s);
    expect(act(s, hunter, { type: 'vote', targetId: null })).toMatchObject({
      ok: false,
      code: 'DEAD_PLAYER',
    });
  });

  it('defers parity victory after a vote and checks it only after the shot', () => {
    const s = start();
    const hunter = roleId(s, Role.HUNTER);
    const wolf = roleId(s, Role.WEREWOLF);
    reachParity(s);
    expect(s.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
    expect(s.snapshotFor(hunter, s.exportState().lastNow).votes.isRevealed).toBe(true);
    expect(act(s, hunter, { type: 'hunter-shot', targetId: wolf }).ok).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.NIGHT);
    expect(s.exportState().game.round).toBe(3);
  });

  it.each(['skip', 'timeout'] as const)('finishes a parity match after %s', (decision) => {
    const s = start();
    const hunter = roleId(s, Role.HUNTER);
    reachParity(s);
    if (decision === 'skip')
      expect(act(s, hunter, { type: 'hunter-shot', targetId: null }).ok).toBe(true);
    else {
      s.setConnected(hunter, false, s.exportState().lastNow);
      advance(s);
    }
    expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
    expect(s.exportState().pendingHunterShot).toBeNull();
  });

  it('does not trigger a protected Hunter or trigger the same dead Hunter twice', () => {
    const s = start();
    const hunter = roleId(s, Role.HUNTER);
    attack(s, hunter);
    act(s, roleId(s, Role.DOCTOR), {
      type: 'night-action',
      actionType: NightActionType.DOCTOR_PROTECT,
      targetId: hunter,
    });
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    advance(s);
    vote(s, hunter);
    expect(act(s, hunter, { type: 'hunter-shot', targetId: roleId(s, Role.WEREWOLF) }).ok).toBe(
      true,
    );
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.snapshotFor(hunter, s.exportState().lastNow).actionRequired).toBe(false);
  });

  it('restores the pending decision and deadline, rejects forged pending actors, and supports old records', () => {
    const s = start();
    const hunter = roleId(s, Role.HUNTER);
    attack(s, hunter);
    advance(s);
    const saved = s.exportState();
    const restored = GameSession.restore(saved);
    expect(restored.snapshotFor(hunter, saved.lastNow)).toEqual(
      s.snapshotFor(hunter, saved.lastNow),
    );
    expect(act(restored, hunter, { type: 'hunter-shot', targetId: null }).ok).toBe(true);
    expect(() =>
      GameSession.restore({ ...saved, pendingHunterShot: { playerId: 'p0', after: 'night' } }),
    ).toThrow();
    expect(() => GameSession.restore({ ...saved, pendingHunterShot: null })).toThrow();
    const old = new GameSession({
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
    }).exportState();
    delete old.pendingHunterShot;
    delete old.game.config.deckPreset;
    expect(GameSession.restore(old).exportState().game.config.deckPreset).toBe('classic');
    restored.cancel(restored.exportState().lastNow);
    expect(restored.exportState().pendingHunterShot).toBeNull();
  });

  it('recognizes an identical final-shot retry after database JSON key reordering', () => {
    const s = start();
    const hunter = roleId(s, Role.HUNTER);
    attack(s, hunter);
    const now = advance(s);
    const command = {
      type: 'hunter-shot',
      targetId: null,
      commandId: 'persisted-shot',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
    } as SessionCommand;
    expect(s.dispatch(hunter, command, now).ok).toBe(true);
    const saved = s.exportState();
    for (const receipt of saved.receipts)
      receipt.command = Object.fromEntries(
        Object.entries(receipt.command).sort(([a], [b]) => a.localeCompare(b)),
      ) as SessionCommand;
    const restored = GameSession.restore(saved);
    expect(restored.dispatch(hunter, command, now)).toMatchObject({ ok: true, duplicate: true });
    expect(
      restored.dispatch(hunter, { ...command, targetId: 'p0' } as SessionCommand, now),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
  });

  it('lets a dead Hunter bot use only its legal private targets', () => {
    const s = start(6, true);
    const hunter = roleId(s, Role.HUNTER);
    attack(s, hunter);
    const now = advance(s);
    const mine = s.snapshotFor(hunter, now);
    const chosen = chooseBotCommand(mine, () => 0);
    expect(chosen).toMatchObject({ type: 'hunter-shot', targetId: mine.legalTargetIds[0] });
    expect(s.runBots(now)).toHaveLength(1);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(
      s.exportState().game.players.find((p) => p.id === mine.legalTargetIds.at(-1))?.isAlive,
    ).toBe(false);
    expect(chooseBotCommand(s.snapshotFor(hunter, now), () => 0)).toBeNull();
  });

  it('preserves an already assigned six-seat Hunter deck with the previous two wolves', () => {
    const session = start(6, false, [
      { role: Role.WEREWOLF, count: 2 },
      { role: Role.SEER, count: 1 },
      { role: Role.DOCTOR, count: 1 },
      { role: Role.HUNTER, count: 1 },
      { role: Role.VILLAGER, count: 1 },
    ]);
    const before = session.exportState();
    const restored = GameSession.restore(before);
    expect(restored.exportState().game.config.roles).toEqual(before.game.config.roles);
    expect(restored.exportState().game.players.map((player) => player.role)).toEqual(
      before.game.players.map((player) => player.role),
    );
    expect(
      restored.exportState().game.players.filter((player) => player.role === Role.WEREWOLF),
    ).toHaveLength(2);
  });
});
