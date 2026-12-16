import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession, type SessionSavedState } from '../GameSession';
import { beautyAvailable, resolveBeautyCharm } from '../SessionBeauty';

let sequence = 0;
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      commandId: `beauty-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    s.exportState().lastNow,
  );
const role = (s: GameSession, r: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === r)).id;
const advance = (s: GameSession) =>
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
function start(seats = 8) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      now: 0,
      host: { id: 'p0', username: 'Host' },
      config: { deckPreset: 'beauty-werewolf' },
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
describe('Beauty Werewolf authority', () => {
  it.each(['NIGHT', 'WITCH_ACTION'])(
    'preserves an unresolved accepted charm when cancelled during %s',
    (phase) => {
      const s = start(),
        beauty = role(s, Role.BEAUTY_WEREWOLF);
      expect(act(s, beauty, { type: 'beauty-charm', targetId: role(s, Role.HUNTER) }).ok).toBe(
        true,
      );
      if (phase === 'WITCH_ACTION') advance(s);
      s.cancel(s.exportState().lastNow);
      const saved = s.exportState();
      expect(() => GameSession.restore(saved)).not.toThrow();
      expect(GameSession.restore(saved).exportState().beautyChoices).toEqual(saved.beautyChoices);
    },
  );
  it('Defender blocks charm creation while skip is distinguishable and nonshielded targets link', () => {
    expect(resolveBeautyCharm('hunter', new Set(['hunter']))).toBe('blocked');
    expect(resolveBeautyCharm('hunter', new Set(['other']))).toBe('linked');
    expect(resolveBeautyCharm(null, new Set(['hunter']))).toBe('skipped');
    const s = start(),
      beauty = role(s, Role.BEAUTY_WEREWOLF),
      hunter = role(s, Role.HUNTER);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: hunter }).ok).toBe(true);
    const saved = s.exportState();
    requireValue(requireValue(saved.beautyChoices)[0]).outcome = resolveBeautyCharm(
      hunter,
      new Set([hunter]),
    );
    expect(beautyAvailable(saved)).toBe(false);
  });
  it.each(['missing-inventory', 'missing-beauty', 'duplicate-beauty', 'excess-pack'])(
    'rejects corrupted %s on restore',
    (change) => {
      const saved = start().exportState();
      if (change === 'missing-inventory') delete saved.beautyChoices;
      else if (change === 'missing-beauty')
        requireValue(saved.game.players.find((p) => p.role === Role.BEAUTY_WEREWOLF)).role =
          Role.WEREWOLF;
      else {
        const villager = requireValue(saved.game.players.find((p) => p.role === Role.VILLAGER));
        villager.role = change === 'duplicate-beauty' ? Role.BEAUTY_WEREWOLF : Role.WEREWOLF;
        villager.team = Team.WEREWOLF;
      }
      expect(() => GameSession.restore(saved)).toThrow();
    },
  );
  it.each(['target', 'erased', 'extra-use', 'outcome', 'result', 'resurrection'])(
    'rejects corrupted resolved charm %s',
    (change) => {
      const s = start(6),
        beauty = role(s, Role.BEAUTY_WEREWOLF),
        hunter = role(s, Role.HUNTER);
      expect(act(s, beauty, { type: 'beauty-charm', targetId: hunter }).ok).toBe(true);
      advance(s);
      expect(
        act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: beauty })
          .ok,
      ).toBe(true);
      advance(s);
      const saved = s.exportState(),
        choice = requireValue(requireValue(saved.beautyChoices)[0]);
      if (change === 'target') choice.targetId = role(s, Role.SEER);
      if (change === 'erased') saved.beautyChoices = [];
      if (change === 'extra-use')
        requireValue(saved.beautyChoices).push({ ...choice, round: choice.round + 1 });
      if (change === 'outcome') choice.outcome = 'blocked';
      if (change === 'result')
        requireValue(saved.privateResults.find((r) => r.playerId === beauty)).results = [];
      if (change === 'resurrection')
        requireValue(saved.game.players.find((p) => p.id === hunter)).isAlive = true;
      expect(() => GameSession.restore(saved)).toThrow();
    },
  );
  it('keeps exact retries distinct from new conflicting and repeated commands through freeze', () => {
    let s = start(),
      beauty = role(s, Role.BEAUTY_WEREWOLF),
      hunter = role(s, Role.HUNTER);
    const command = {
      type: 'beauty-charm',
      commandId: 'fixed-charm',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      targetId: hunter,
    } as const;
    expect(s.dispatch(beauty, command, 0)).toMatchObject({ ok: true, duplicate: false });
    expect(s.dispatch(beauty, command, 0)).toMatchObject({ ok: true, duplicate: true });
    expect(s.dispatch(beauty, { ...command, targetId: null }, 0)).toMatchObject({
      ok: false,
      code: 'COMMAND_CONFLICT',
    });
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.dispatch(beauty, command, s.exportState().lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    expect(act(s, beauty, { type: 'beauty-charm', targetId: null })).toMatchObject({
      ok: false,
      code: 'WRONG_PHASE',
    });
  });
  it.each(['vote', 'hunter', 'poison'])(
    'established directed link fires on Beauty %s death',
    (cause) => {
      const s = start(),
        beauty = role(s, Role.BEAUTY_WEREWOLF),
        wolf = role(s, Role.WEREWOLF),
        hunter = role(s, Role.HUNTER),
        seer = role(s, Role.SEER);
      expect(act(s, beauty, { type: 'beauty-charm', targetId: wolf }).ok).toBe(true);
      if (cause === 'hunter')
        expect(
          act(s, beauty, {
            type: 'night-action',
            actionType: NightActionType.WEREWOLF_KILL,
            targetId: hunter,
          }).ok,
        ).toBe(true);
      advance(s);
      if (cause === 'poison')
        expect(
          act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: beauty })
            .ok,
        ).toBe(true);
      advance(s);
      if (cause === 'hunter') {
        expect(act(s, hunter, { type: 'hunter-shot', targetId: beauty }).ok).toBe(true);
      }
      if (cause === 'vote') {
        advance(s);
        for (const p of s.exportState().game.players.filter((p) => p.isAlive))
          expect(act(s, p.id, { type: 'vote', targetId: beauty }).ok).toBe(true);
        advance(s);
      }
      expect(s.exportState().game.players.find((p) => p.id === wolf)?.isAlive).toBe(false);
      expect(s.exportState().game.players.find((p) => p.id === seer)?.isAlive).toBe(true);
      expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
      expect(() => GameSession.restore(s.exportState())).not.toThrow();
    },
  );
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'completes ten reordered restored Beauty bot matches at %i seats',
    (seats) => {
      const reorder = (value: unknown): unknown =>
        Array.isArray(value)
          ? value.map(reorder)
          : value && typeof value === 'object'
            ? Object.fromEntries(
                Object.entries(value)
                  .reverse()
                  .map(([k, v]) => [k, reorder(v)]),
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
            config: { deckPreset: 'beauty-werewolf', practice: true },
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
          for (let slot = 0; slot < 2; slot++) {
            const view = s.snapshotFor('human', s.exportState().lastNow),
              cmd = chooseBotCommand(
                { ...view, myPlayer: { ...requireValue(view.myPlayer), isBot: true } },
                random,
              );
            if (!cmd) break;
            expect(s.dispatch('human', cmd, s.exportState().lastNow).ok).toBe(true);
          }
          expect(s.runBots(s.exportState().lastNow).every((r) => r.ok)).toBe(true);
          s = GameSession.restore(reorder(s.exportState()) as SessionSavedState, random, () => 0.5);
          if (s.exportState().deadlineAt !== null) advance(s);
        }
        expect(s.exportState().game.status).toBe(GameStatus.COMPLETED);
      }
    },
  );
  it.each(['pack-first', 'charm-first'])('restores independent immutable slots: %s', (order) => {
    let s = start();
    const beauty = role(s, Role.BEAUTY_WEREWOLF),
      hunter = role(s, Role.HUNTER),
      wolf = role(s, Role.WEREWOLF);
    const pack = {
      type: 'night-action',
      actionType: NightActionType.WEREWOLF_KILL,
      targetId: hunter,
    };
    const charm = { type: 'beauty-charm', targetId: wolf };
    expect(act(s, beauty, order === 'pack-first' ? pack : charm).ok).toBe(true);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(beauty, 0).actionRequired).toBe(true);
    expect(act(s, beauty, order === 'pack-first' ? charm : pack).ok).toBe(true);
    expect(s.snapshotFor(beauty, 0).actionRequired).toBe(false);
    expect(act(s, beauty, pack)).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
    expect(act(s, beauty, charm)).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
    expect(s.snapshotFor(wolf, 0).beauty).toBeUndefined();
    expect(s.snapshotFor(hunter, 0).beauty).toBeUndefined();
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(beauty, s.exportState().lastNow).beauty?.decision).toEqual({
      targetId: wolf,
    });
  });
  it('creates a same-night link before poison death, then allows Hunter before victory', () => {
    let s = start(6);
    const beauty = role(s, Role.BEAUTY_WEREWOLF),
      hunter = role(s, Role.HUNTER),
      witch = role(s, Role.WITCH);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: hunter }).ok).toBe(true);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: beauty }).ok).toBe(
      true,
    );
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(s.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
    expect(s.exportState().announcements[0]?.data?.deadPlayerIds).toEqual([beauty, hunter]);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(beauty, s.exportState().lastNow).beauty?.linkedPlayerId).toBe(hunter);
    expect(act(s, hunter, { type: 'hunter-shot', targetId: null }).ok).toBe(true);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
  });
  it('target death leaves Beauty alive and retains the spent charge', () => {
    let s = start();
    const beauty = role(s, Role.BEAUTY_WEREWOLF),
      seer = role(s, Role.SEER);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: seer }).ok).toBe(true);
    expect(
      act(s, beauty, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    advance(s);
    advance(s);
    expect(s.exportState().game.players.find((p) => p.id === beauty)?.isAlive).toBe(true);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(beauty, s.exportState().lastNow).beauty?.charmAvailable).toBe(false);
    advance(s);
    advance(s);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: role(s, Role.HUNTER) })).toMatchObject({
      ok: false,
      code: 'ABILITY_UNAVAILABLE',
    });
  });
  it('deduplicates a target killed by both pack damage and the directed link', () => {
    const s = start(6),
      beauty = role(s, Role.BEAUTY_WEREWOLF),
      seer = role(s, Role.SEER);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: seer }).ok).toBe(true);
    expect(
      act(s, beauty, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    advance(s);
    expect(
      act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: beauty }).ok,
    ).toBe(true);
    advance(s);
    expect(s.exportState().announcements[0]?.data?.deadPlayerIds).toEqual([seer, beauty]);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('skip and timeout retain charge and start fresh independent decisions', () => {
    let s = start();
    const beauty = role(s, Role.BEAUTY_WEREWOLF);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: null }).ok).toBe(true);
    advance(s);
    advance(s);
    advance(s);
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(beauty, s.exportState().lastNow).beauty).toMatchObject({
      charmAvailable: true,
      decision: null,
    });
    advance(s);
    advance(s);
    advance(s);
    advance(s);
    expect(act(s, beauty, { type: 'beauty-charm', targetId: role(s, Role.HUNTER) }).ok).toBe(true);
  });
  it('rejects self, dead, missing and non-Beauty targets without spending inventory', () => {
    const s = start(),
      beauty = role(s, Role.BEAUTY_WEREWOLF);
    for (const targetId of [beauty, 'missing'])
      expect(act(s, beauty, { type: 'beauty-charm', targetId })).toMatchObject({
        ok: false,
        code: 'INVALID_TARGET',
      });
    expect(act(s, role(s, Role.SEER), { type: 'beauty-charm', targetId: beauty })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    expect(s.snapshotFor(beauty, 0).beauty?.charmAvailable).toBe(true);
  });
  it('bots confirm both slots with different command identifiers using private legal targets', () => {
    const s = start(),
      beauty = role(s, Role.BEAUTY_WEREWOLF);
    const view = () => {
      const snap = s.snapshotFor(beauty, 0);
      return { ...snap, myPlayer: { ...requireValue(snap.myPlayer), isBot: true } };
    };
    const first = requireValue(chooseBotCommand(view(), () => 0));
    expect(act(s, beauty, first).ok).toBe(true);
    const second = requireValue(chooseBotCommand(view(), () => 0));
    expect(first.commandId).not.toBe(second.commandId);
    expect([first.type, second.type]).toContain('beauty-charm');
    expect(act(s, beauty, second).ok).toBe(true);
  });
});
