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
import { alphaAvailable, resolveAlphaConversion } from '../SessionAlpha';

let sequence = 0;
const act = (s: GameSession, id: string, body: object) =>
  s.dispatch(
    id,
    {
      commandId: `alpha-${sequence++}`,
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
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'alpha-werewolf' },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    () => 0.999,
    () => 0.5,
  );
  for (let i = 1; i < seats; i++) s.admit({ id: `p${i}`, username: `Player ${i}` }, 0);
  for (const p of s.exportState().game.players)
    expect(act(s, p.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(act(s, 'p0', { type: 'start' }).ok).toBe(true);
  return s;
}
describe('Alpha Werewolf authority', () => {
  it('rejects a changed converted Seer finding that contradicts its frozen original choice', () => {
    const s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER),
      wolf = role(s, Role.WEREWOLF);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: alpha,
      }).ok,
    ).toBe(true);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: seer }).ok).toBe(true);
    advance(s);
    advance(s);
    const saved = s.exportState(),
      finding = requireValue(
        requireValue(saved.privateResults.find((entry) => entry.playerId === seer)).results.find(
          (result) => result.type === 'investigation',
        ),
      );
    if (finding.type === 'investigation') finding.targetId = wolf;
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it('Defender blocks conversion while an accepted attempt still spends its charge', () => {
    expect(resolveAlphaConversion('target', new Set(['target']))).toBe('blocked');
    expect(resolveAlphaConversion('target', new Set(['other']))).toBe('converted');
    expect(resolveAlphaConversion(null, new Set(['target']))).toBe('skipped');
    const s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: seer }).ok).toBe(true);
    const saved = s.exportState();
    requireValue(requireValue(saved.alphaChoices)[0]).outcome = 'blocked';
    expect(alphaAvailable(saved)).toBe(false);
  });
  it.each(['NIGHT', 'WITCH_ACTION'])(
    'preserves accepted unresolved conversion in cancelled %s saves',
    (phase) => {
      const s = start(),
        alpha = role(s, Role.ALPHA_WEREWOLF);
      expect(act(s, alpha, { type: 'alpha-convert', targetId: role(s, Role.SEER) }).ok).toBe(true);
      if (phase === 'WITCH_ACTION') advance(s);
      s.cancel(s.exportState().lastNow);
      expect(GameSession.restore(s.exportState()).exportState().alphaChoices).toEqual(
        s.exportState().alphaChoices,
      );
    },
  );
  it.each([
    'missing-assignments',
    'missing-inventory',
    'duplicate-assignment',
    'missing-alpha',
    'extra-initial-wolf',
  ])('rejects corrupted %s', (change) => {
    const s = start(),
      saved = s.exportState();
    if (change === 'missing-assignments') delete saved.assignedRoles;
    if (change === 'missing-inventory') delete saved.alphaChoices;
    if (change === 'duplicate-assignment')
      requireValue(requireValue(saved.assignedRoles)[1]).playerId = requireValue(
        requireValue(saved.assignedRoles)[0],
      ).playerId;
    if (change === 'missing-alpha')
      requireValue(saved.game.players.find((p) => p.role === Role.ALPHA_WEREWOLF)).role =
        Role.WEREWOLF;
    if (change === 'extra-initial-wolf')
      requireValue(requireValue(saved.assignedRoles).find((p) => p.role === Role.VILLAGER)).role =
        Role.WEREWOLF;
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it.each([
    'target',
    'initial-role',
    'erased-use',
    'second-use',
    'outcome',
    'result',
    'notice',
    'reverted-role',
    'forged-role',
    'resurrected-power',
  ])('rejects corrupted resolved conversion %s', (change) => {
    const s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER),
      villager = role(s, Role.VILLAGER);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: seer }).ok).toBe(true);
    advance(s);
    advance(s);
    const saved = s.exportState(),
      choice = requireValue(requireValue(saved.alphaChoices)[0]);
    if (change === 'target') choice.targetId = villager;
    if (change === 'initial-role')
      requireValue(requireValue(saved.assignedRoles).find((p) => p.playerId === seer)).role =
        Role.WEREWOLF;
    if (change === 'erased-use') saved.alphaChoices = [];
    if (change === 'second-use')
      requireValue(saved.alphaChoices).push({ ...choice, round: choice.round + 1 });
    if (change === 'outcome') choice.outcome = 'blocked';
    if (change === 'result')
      requireValue(saved.privateResults.find((r) => r.playerId === alpha)).results = [];
    if (change === 'notice')
      requireValue(saved.privateResults.find((r) => r.playerId === seer)).results = [];
    if (change === 'reverted-role') {
      requireValue(saved.game.players.find((p) => p.id === seer)).role = Role.SEER;
      requireValue(saved.game.players.find((p) => p.id === seer)).team = Team.VILLAGE;
    }
    if (change === 'forged-role') {
      requireValue(saved.game.players.find((p) => p.id === villager)).role = Role.WEREWOLF;
      requireValue(saved.game.players.find((p) => p.id === villager)).team = Team.WEREWOLF;
    }
    if (change === 'resurrected-power')
      requireValue(saved.privateResults.find((r) => r.playerId === seer)).results.push({
        type: 'investigation',
        round: 2,
        targetId: villager,
        team: Team.VILLAGE,
      });
    expect(() => GameSession.restore(saved)).toThrow();
  });
  it('keeps exact conversion retries distinct from conflicts, including after frozen resolution', () => {
    let s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER);
    const command = {
      commandId: 'fixed-convert',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      type: 'alpha-convert',
      targetId: seer,
    } as const;
    expect(s.dispatch(alpha, command, 0)).toMatchObject({ ok: true, duplicate: false });
    expect(s.dispatch(alpha, command, 0)).toMatchObject({ ok: true, duplicate: true });
    expect(s.dispatch(alpha, { ...command, targetId: null }, 0)).toMatchObject({
      ok: false,
      code: 'COMMAND_CONFLICT',
    });
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.dispatch(alpha, command, s.exportState().lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.dispatch(alpha, command, s.exportState().lastNow)).toMatchObject({
      ok: true,
      duplicate: true,
    });
  });
  it.each([6, 7, 8, 9, 10, 11, 12])(
    'completes ten reordered restored Alpha bot matches at %i seats',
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
            config: { deckPreset: 'alpha-werewolf', practice: true },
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
  it.each(['pack-first', 'conversion-first'])(
    'keeps independently immutable slots: %s',
    (order) => {
      let s = start(),
        alpha = role(s, Role.ALPHA_WEREWOLF),
        seer = role(s, Role.SEER);
      const pack = {
          type: 'night-action',
          actionType: NightActionType.WEREWOLF_KILL,
          targetId: seer,
        },
        convert = { type: 'alpha-convert', targetId: seer };
      expect(act(s, alpha, order === 'pack-first' ? pack : convert).ok).toBe(true);
      s = GameSession.restore(s.exportState());
      expect(s.snapshotFor(alpha, 0).actionRequired).toBe(true);
      expect(act(s, alpha, order === 'pack-first' ? convert : pack).ok).toBe(true);
      expect(s.snapshotFor(alpha, 0).actionRequired).toBe(false);
      expect(act(s, alpha, pack)).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
      expect(act(s, alpha, convert)).toMatchObject({ ok: false, code: 'ALREADY_SUBMITTED' });
      expect(s.snapshotFor(seer, 0).alpha).toBeUndefined();
    },
  );
  it('retains a converted Seer’s accepted finding, cancels its pack damage and acts as wolf next night', () => {
    let s = start(8);
    const alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER),
      villager = role(s, Role.VILLAGER);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: alpha,
      }).ok,
    ).toBe(true);
    expect(
      act(s, alpha, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: seer,
      }).ok,
    ).toBe(true);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: seer }).ok).toBe(true);
    advance(s);
    expect(
      s.snapshotFor(role(s, Role.WITCH), s.exportState().lastNow).witch?.attackedPlayerId,
    ).toBe(seer);
    s = GameSession.restore(s.exportState());
    advance(s);
    const view = s.snapshotFor(seer, s.exportState().lastNow);
    expect(view.myRole).toBe(Role.WEREWOLF);
    expect(view.myPlayer?.isAlive).toBe(true);
    expect(view.privateResults).toContainEqual({
      type: 'investigation',
      round: 1,
      targetId: alpha,
      team: Team.WEREWOLF,
    });
    expect(view.privateResults.some((r) => r.type === 'attack')).toBe(false);
    expect(view.werewolfPlayerIds).toContain(alpha);
    expect(s.exportState().assignedRoles?.find((p) => p.playerId === seer)?.role).toBe(Role.SEER);
    s = GameSession.restore(s.exportState());
    advance(s);
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.NIGHT);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: villager,
      }),
    ).toMatchObject({ ok: false, code: 'WRONG_ROLE' });
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: villager,
      }).ok,
    ).toBe(true);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: villager })).toMatchObject({
      ok: false,
      code: 'ABILITY_UNAVAILABLE',
    });
  });
  it('investigates after conversion while retaining earlier observation-time findings', () => {
    let s = start(8),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER),
      villager = role(s, Role.VILLAGER);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: villager,
      }).ok,
    ).toBe(true);
    advance(s);
    advance(s);
    advance(s);
    advance(s);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: villager }).ok).toBe(true);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: villager,
      }).ok,
    ).toBe(true);
    advance(s);
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(
      s
        .snapshotFor(seer, s.exportState().lastNow)
        .privateResults.filter((r) => r.type === 'investigation'),
    ).toEqual([
      { type: 'investigation', round: 1, targetId: villager, team: Team.VILLAGE },
      { type: 'investigation', round: 2, targetId: villager, team: Team.WEREWOLF },
    ]);
    const publicView = s.snapshotFor(role(s, Role.WITCH), s.exportState().lastNow);
    expect(publicView.game.players.find((p) => p.id === villager)?.role).toBeNull();
    expect(publicView.game.players.find((p) => p.id === villager)?.team).toBeNull();
    expect('assignedRoles' in publicView).toBe(false);
    expect(JSON.stringify(publicView.announcements)).not.toContain('convert');
  });
  it('converted Hunter can die to independent poison without a final shot', () => {
    let s = start(8),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      hunter = role(s, Role.HUNTER),
      witch = role(s, Role.WITCH);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: hunter }).ok).toBe(true);
    expect(
      act(s, alpha, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: hunter,
      }).ok,
    ).toBe(true);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: hunter }).ok).toBe(
      true,
    );
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
    expect(s.exportState().game.players.find((p) => p.id === hunter)).toMatchObject({
      role: Role.WEREWOLF,
      isAlive: false,
    });
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(hunter, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'converted',
      round: 1,
    });
  });
  it('converted Witch finishes its frozen poison, retains spent inventory and loses later potion controls', () => {
    let s = start(8),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      witch = role(s, Role.WITCH),
      villager = role(s, Role.VILLAGER);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: witch }).ok).toBe(true);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: villager }).ok).toBe(
      true,
    );
    advance(s);
    expect(s.exportState().game.players.find((p) => p.id === villager)?.isAlive).toBe(false);
    expect(s.snapshotFor(witch, s.exportState().lastNow).myRole).toBe(Role.WEREWOLF);
    expect(s.snapshotFor(witch, s.exportState().lastNow).witch).toBeNull();
    s = GameSession.restore(s.exportState());
    expect(s.exportState().witchPotions?.poisonAvailable).toBe(false);
    expect(s.snapshotFor(witch, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'potion',
      round: 1,
      potion: 'poison',
      targetId: villager,
      saved: false,
    });
  });
  it('accepted outgoing conversion survives Alpha’s simultaneous poison death', () => {
    const s = start(8),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      seer = role(s, Role.SEER);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: seer }).ok).toBe(true);
    advance(s);
    expect(
      act(s, role(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: alpha }).ok,
    ).toBe(true);
    advance(s);
    expect(s.exportState().game.players.find((p) => p.id === seer)?.role).toBe(Role.WEREWOLF);
    expect(s.exportState().game.players.find((p) => p.id === alpha)?.isAlive).toBe(false);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('rejects self, pack, unknown, wrong-role and expired conversion without spending', () => {
    const s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF),
      wolf = role(s, Role.WEREWOLF),
      seer = role(s, Role.SEER);
    for (const targetId of [alpha, wolf, 'missing'])
      expect(act(s, alpha, { type: 'alpha-convert', targetId })).toMatchObject({
        ok: false,
        code: 'INVALID_TARGET',
      });
    expect(act(s, seer, { type: 'alpha-convert', targetId: alpha })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    expect(s.snapshotFor(alpha, 0).alpha?.conversionAvailable).toBe(true);
    advance(s);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: seer })).toMatchObject({
      ok: false,
      code: 'WRONG_PHASE',
    });
  });
  it('skip and timeout preserve charge through fresh-night restore', () => {
    let s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: null }).ok).toBe(true);
    advance(s);
    advance(s);
    advance(s);
    advance(s);
    s = GameSession.restore(s.exportState());
    expect(s.snapshotFor(alpha, s.exportState().lastNow).alpha).toMatchObject({
      conversionAvailable: true,
      decision: null,
    });
    advance(s);
    advance(s);
    advance(s);
    advance(s);
    expect(act(s, alpha, { type: 'alpha-convert', targetId: role(s, Role.HUNTER) }).ok).toBe(true);
  });
  it('bots use separate pack and conversion IDs and current legal targets', () => {
    const s = start(),
      alpha = role(s, Role.ALPHA_WEREWOLF);
    const view = () => {
      const snap = s.snapshotFor(alpha, 0);
      return { ...snap, myPlayer: { ...requireValue(snap.myPlayer), isBot: true } };
    };
    const pack = requireValue(chooseBotCommand(view(), () => 0));
    expect(act(s, alpha, pack).ok).toBe(true);
    const convert = requireValue(chooseBotCommand(view(), () => 0));
    expect(convert.type).toBe('alpha-convert');
    expect(convert.commandId).not.toBe(pack.commandId);
    expect(act(s, alpha, convert).ok).toBe(true);
  });
});
