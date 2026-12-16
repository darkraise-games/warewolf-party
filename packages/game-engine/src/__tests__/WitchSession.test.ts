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
import { GameSession } from '../GameSession';

let sequence = 0;
function act(s: GameSession, id: string, body: object, now = s.exportState().lastNow) {
  return s.dispatch(
    id,
    {
      commandId: `w-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    now,
  );
}
function start(seats = 6, allowSelfHeal = true) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'witch', allowSelfHeal },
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
const roleId = (s: GameSession, role: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === role)).id;
const alive = (s: GameSession, id: string) =>
  requireValue(s.exportState().game.players.find((p) => p.id === id)).isAlive;
function advance(s: GameSession) {
  const now = requireValue(s.exportState().deadlineAt);
  expect(s.tick(now)).toBe(true);
  return now;
}
function attack(s: GameSession, targetId: string | null) {
  for (const p of s.exportState().game.players.filter((p) => p.isAlive && p.role === Role.WEREWOLF))
    expect(
      act(s, p.id, { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId })
        .ok,
    ).toBe(true);
}
function nextNight(s: GameSession) {
  advance(s);
  for (const p of s.exportState().game.players.filter((p) => p.isAlive))
    expect(act(s, p.id, { type: 'vote', targetId: null }).ok).toBe(true);
  advance(s);
  expect(s.exportState().game.phase).toBe(GamePhase.NIGHT);
}

describe('Witch night resolution', () => {
  it('retains spent inventory when old command receipts expire in a long lawful match', () => {
    let s = start(12);
    const witch = roleId(s, Role.WITCH);
    attack(s, roleId(s, Role.HUNTER));
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    advance(s);
    for (let round = 0; round < 170; round++) {
      nextNight(s);
      advance(s);
      expect(act(s, witch, { type: 'witch-action', potion: 'skip' }).ok).toBe(true);
      advance(s);
      s = GameSession.restore(s.exportState());
    }
    expect(s.exportState().receipts).toHaveLength(2048);
    expect(s.exportState().witchPotions?.healAvailable).toBe(false);
    expect(
      s
        .exportState()
        .receipts.some((r) => r.command.type === 'witch-action' && r.command.potion === 'heal'),
    ).toBe(false);
  });
  it('rejects a dropped pending decision when an accepted potion receipt exists', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH);
    attack(s, roleId(s, Role.VILLAGER));
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    const saved = s.exportState();
    requireValue(saved.pendingWitchNight).decision = null;
    expect(() => GameSession.restore(saved)).toThrow();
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
            config: { deckPreset: 'witch', practice: true },
          },
          random,
        );
        for (let i = 1; i < seats; i++) s.addBot({ id: `bot${i}`, username: `Bot ${i}` }, 0);
        expect(act(s, 'human', { type: 'ready', ready: true }).ok).toBe(true);
        expect(act(s, 'human', { type: 'start' }).ok).toBe(true);
        const initial = s.exportState().game.players;
        expect(initial.filter((p) => p.role === Role.WITCH)).toHaveLength(1);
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

  it('keeps village victory precedence when a simultaneous exchange leaves no survivors', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH),
      wolf = roleId(s, Role.WEREWOLF);
    const saved = s.exportState();
    saved.game.players.forEach((p) => {
      p.isAlive = p.id === witch || p.id === wolf;
    });
    const restored = GameSession.restore(saved);
    attack(restored, witch);
    advance(restored);
    expect(
      act(restored, witch, { type: 'witch-action', potion: 'poison', targetId: wolf }).ok,
    ).toBe(true);
    advance(restored);
    expect(restored.exportState().game.players.filter((p) => p.isAlive)).toHaveLength(0);
    expect(restored.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
  });

  it('retains the full stage when both potions are depleted', () => {
    const s = start(12),
      witch = roleId(s, Role.WITCH),
      target = roleId(s, Role.VILLAGER);
    attack(s, target);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    advance(s);
    nextNight(s);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: target }).ok).toBe(
      true,
    );
    advance(s);
    nextNight(s);
    advance(s);
    const view = s.snapshotFor(witch, s.exportState().lastNow);
    expect(view.witch).toMatchObject({ healAvailable: false, poisonAvailable: false });
    expect(view.actionRequired).toBe(false);
    expect(view.timer?.durationMs).toBe(30000);
  });

  it('freezes the attack and Seer choice, discloses only to Witch, and waits thirty seconds after healing', () => {
    const s = start();
    const witch = roleId(s, Role.WITCH),
      hunter = roleId(s, Role.HUNTER),
      wolf = roleId(s, Role.WEREWOLF),
      seer = roleId(s, Role.SEER);
    attack(s, hunter);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: wolf,
      }).ok,
    ).toBe(true);
    const now = advance(s);
    const mine = s.snapshotFor(witch, now),
      other = s.snapshotFor(wolf, now);
    expect(mine.game.phase).toBe(GamePhase.WITCH_ACTION);
    expect(mine.timer?.durationMs).toBe(30000);
    expect(mine.witch).toMatchObject({
      healAvailable: true,
      poisonAvailable: true,
      attackVisible: true,
      attackedPlayerId: hunter,
      canHeal: true,
      decision: null,
    });
    expect(mine.actionRequired).toBe(true);
    expect(alive(s, hunter)).toBe(true);
    expect(other.witch).toBeNull();
    expect(other.actionRequired).toBe(false);
    expect(other.privateResults).toEqual([]);
    expect(s.snapshotFor(seer, now).privateResults).toEqual([]);
    expect(JSON.stringify(buildVillagePublicView(mine))).not.toMatch(
      /attackedPlayerId|healAvailable|poisonAvailable|witchPotions|pendingWitchNight/,
    );
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.WITCH_ACTION);
    expect(s.tick(now + 29999)).toBe(false);
    expect(s.snapshotFor(witch, now).witch).toMatchObject({
      healAvailable: false,
      attackedPlayerId: null,
      attackVisible: false,
      decision: { potion: 'heal' },
    });
    advance(s);
    expect(alive(s, hunter)).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.snapshotFor(wolf, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'attack',
      round: 1,
      targetId: hunter,
      killed: false,
    });
    expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: wolf,
      team: Team.WEREWOLF,
    });
    nextNight(s);
    attack(s, hunter);
    advance(s);
    expect(s.snapshotFor(witch, s.exportState().lastNow).witch).toMatchObject({
      attackVisible: false,
      attackedPlayerId: null,
      canHeal: false,
    });
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' })).toMatchObject({
      ok: false,
      code: 'POTION_UNAVAILABLE',
    });
  });

  it.each([true, false])(
    'honors self-healing policy %s without spending an invalid choice',
    (allow) => {
      const s = start(6, allow),
        witch = roleId(s, Role.WITCH);
      attack(s, witch);
      advance(s);
      expect(s.snapshotFor(witch, s.exportState().lastNow).witch?.canHeal).toBe(allow);
      expect(act(s, witch, { type: 'witch-action', potion: 'heal' })).toMatchObject(
        allow ? { ok: true } : { ok: false, code: 'INVALID_TARGET' },
      );
      advance(s);
      expect(alive(s, witch)).toBe(allow);
      expect(s.exportState().witchPotions?.healAvailable).toBe(!allow);
    },
  );

  it.each(['skip', 'timeout'] as const)(
    'keeps both potions after %s and prevents late use',
    (mode) => {
      const s = start(),
        witch = roleId(s, Role.WITCH);
      advance(s);
      if (mode === 'skip')
        expect(act(s, witch, { type: 'witch-action', potion: 'skip' }).ok).toBe(true);
      else s.setConnected(witch, false, s.exportState().lastNow);
      advance(s);
      expect(s.exportState().witchPotions).toMatchObject({
        healAvailable: true,
        poisonAvailable: true,
      });
      s.setConnected(witch, true, s.exportState().lastNow);
      expect(act(s, witch, { type: 'witch-action', potion: 'heal' })).toMatchObject({
        ok: false,
        code: 'WRONG_PHASE',
      });
    },
  );

  it('has no heal target when wolf votes tie or every wolf skips', () => {
    for (const tied of [false, true]) {
      const s = start(8),
        witch = roleId(s, Role.WITCH);
      const wolves = s.exportState().game.players.filter((p) => p.role === Role.WEREWOLF);
      const targets = s.exportState().game.players.filter((p) => p.role === Role.VILLAGER);
      wolves.forEach((p, i) =>
        expect(
          act(s, p.id, {
            type: 'night-action',
            actionType: NightActionType.WEREWOLF_KILL,
            targetId: tied ? requireValue(targets[i]).id : null,
          }).ok,
        ).toBe(true),
      );
      advance(s);
      expect(s.snapshotFor(witch, s.exportState().lastNow).witch).toMatchObject({
        attackVisible: true,
        attackedPlayerId: null,
        canHeal: false,
      });
      expect(act(s, witch, { type: 'witch-action', potion: 'heal' })).toMatchObject({
        ok: false,
        code: 'INVALID_TARGET',
      });
      expect(s.exportState().witchPotions?.healAvailable).toBe(true);
    }
  });

  it('resolves a dying Witch poison and the last wolf attack together before village victory', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH),
      wolf = roleId(s, Role.WEREWOLF);
    attack(s, witch);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: wolf }).ok).toBe(true);
    expect(s.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
    advance(s);
    expect(alive(s, witch)).toBe(false);
    expect(alive(s, wolf)).toBe(false);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(s.exportState().announcements[0]?.data?.deadPlayerIds).toEqual(
      expect.arrayContaining([witch, wolf]),
    );
    expect(s.exportState().announcements[0]?.message).not.toMatch(/poison|Witch|potion/);
  });

  it.each(['attack', 'poison', 'both'] as const)(
    'grants one Hunter decision after %s with every other victim already excluded',
    (source) => {
      const s = start(),
        witch = roleId(s, Role.WITCH),
        hunter = roleId(s, Role.HUNTER),
        wolf = roleId(s, Role.WEREWOLF),
        villager = roleId(s, Role.VILLAGER);
      attack(s, source === 'poison' ? villager : hunter);
      advance(s);
      expect(
        act(
          s,
          witch,
          source === 'attack'
            ? { type: 'witch-action', potion: 'skip' }
            : { type: 'witch-action', potion: 'poison', targetId: hunter },
        ).ok,
      ).toBe(true);
      advance(s);
      const mine = s.snapshotFor(hunter, s.exportState().lastNow);
      expect(mine.game.phase).toBe(GamePhase.HUNTER_SHOT);
      expect(mine.actionRequired).toBe(true);
      expect(mine.legalTargetIds).not.toContain(hunter);
      if (source === 'poison') expect(mine.legalTargetIds).not.toContain(villager);
      expect(s.exportState().announcements[0]?.data?.deadPlayerIds).toHaveLength(
        source === 'poison' ? 2 : 1,
      );
      expect(act(s, hunter, { type: 'hunter-shot', targetId: wolf }).ok).toBe(true);
      expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    },
  );

  it('rejects unauthorized, wrong-phase, self/foreign targets and a second potion', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH),
      wolf = roleId(s, Role.WEREWOLF),
      targetId = roleId(s, Role.VILLAGER);
    expect(act(s, witch, { type: 'witch-action', potion: 'skip' })).toMatchObject({
      ok: false,
      code: 'WRONG_PHASE',
    });
    expect(
      act(s, witch, { type: 'night-action', actionType: NightActionType.WITCH_HEAL, targetId }),
    ).toMatchObject({ ok: false, code: 'INVALID_COMMAND' });
    advance(s);
    expect(act(s, wolf, { type: 'witch-action', potion: 'skip' })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    for (const badTarget of [witch, 'foreign'])
      expect(
        act(s, witch, { type: 'witch-action', potion: 'poison', targetId: badTarget }),
      ).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId }).ok).toBe(true);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' })).toMatchObject({
      ok: false,
      code: 'ALREADY_SUBMITTED',
    });
    advance(s);
    nextNight(s);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: wolf })).toMatchObject(
      { ok: false, code: 'POTION_UNAVAILABLE' },
    );
  });

  it('retains the same decision deadline after reconnect and rejects exact-deadline commands', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH);
    advance(s);
    const deadline = requireValue(s.exportState().deadlineAt);
    s.setConnected(witch, false, 2000);
    s.setConnected(witch, true, 3000);
    expect(s.exportState().deadlineAt).toBe(deadline);
    expect(act(s, witch, { type: 'witch-action', potion: 'skip' }, deadline)).toMatchObject({
      ok: false,
      code: 'PHASE_EXPIRED',
    });
    advance(s);
  });

  it('restores frozen inputs and reordered receipts without spending another potion', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH),
      targetId = roleId(s, Role.VILLAGER);
    attack(s, targetId);
    advance(s);
    const cmd = {
      commandId: 'stable',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      type: 'witch-action',
      potion: 'heal',
    } as SessionCommand;
    expect(s.dispatch(witch, cmd, s.exportState().lastNow).ok).toBe(true);
    const saved = s.exportState();
    requireValue(saved.receipts.at(-1)).command = Object.fromEntries(
      Object.entries(cmd).reverse(),
    ) as SessionCommand;
    const restored = GameSession.restore(saved);
    expect(restored.dispatch(witch, cmd, saved.lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    expect(
      restored.dispatch(witch, { ...cmd, potion: 'skip' } as SessionCommand, saved.lastNow),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
    advance(restored);
    expect(alive(restored, targetId)).toBe(true);
    expect(restored.exportState().witchPotions?.healAvailable).toBe(false);
  });

  it('rejects missing/corrupt inventory and pending state instead of granting fresh potions', () => {
    const s = start();
    advance(s);
    const saved = s.exportState();
    for (const mutate of [
      (record: typeof saved) => {
        delete record.witchPotions;
      },
      (record: typeof saved) => {
        requireValue(record.witchPotions).playerId = roleId(s, Role.SEER);
      },
      (record: typeof saved) => {
        record.pendingWitchNight = null;
      },
      (record: typeof saved) => {
        requireValue(record.pendingWitchNight).attackedPlayerId = 'foreign';
      },
      (record: typeof saved) => {
        requireValue(record.pendingWitchNight).decision = { potion: 'heal' };
      },
    ]) {
      const record = JSON.parse(JSON.stringify(saved)) as typeof saved;
      mutate(record);
      expect(() => GameSession.restore(record)).toThrow();
    }
    s.cancel(s.exportState().lastNow);
    expect(s.exportState().pendingWitchNight).toBeNull();
    expect(GameSession.restore(s.exportState()).exportState().game.status).toBe(
      GameStatus.ABANDONED,
    );
  });

  it('retains the fixed stage after Witch dies and reveals no private inventory', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH),
      wolf = roleId(s, Role.WEREWOLF);
    attack(s, witch);
    advance(s);
    advance(s);
    nextNight(s);
    advance(s);
    const now = s.exportState().lastNow;
    expect(s.exportState().game.phase).toBe(GamePhase.WITCH_ACTION);
    expect(s.snapshotFor(witch, now).witch).toBeNull();
    expect(s.snapshotFor(wolf, now).timer?.durationMs).toBe(30000);
    expect(act(s, witch, { type: 'witch-action', potion: 'skip' })).toMatchObject({
      ok: false,
      code: 'DEAD_PLAYER',
    });
  });

  it('uses only the Witch snapshot for healing, conservative poison and skipping', () => {
    const s = start(),
      witch = roleId(s, Role.WITCH),
      victim = roleId(s, Role.VILLAGER);
    attack(s, victim);
    advance(s);
    const mine = s.snapshotFor(witch, s.exportState().lastNow);
    requireValue(mine.myPlayer).isBot = true;
    expect(chooseBotCommand(mine, () => 0)).toMatchObject({ type: 'witch-action', potion: 'heal' });
    requireValue(mine.witch).canHeal = false;
    expect(chooseBotCommand(mine, () => 0)).toMatchObject({
      type: 'witch-action',
      potion: 'poison',
    });
    expect((chooseBotCommand(mine, () => 0) as { targetId: string }).targetId).not.toBe(victim);
    expect(chooseBotCommand(mine, () => 0.9)).toMatchObject({
      type: 'witch-action',
      potion: 'skip',
    });
  });
});
