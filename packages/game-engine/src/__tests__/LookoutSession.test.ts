import {
  GamePhase,
  NightActionType,
  Role,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession } from '../GameSession';
import { lookoutDeath, type LookoutChoice } from '../SessionLookout';

let sequence = 0;
const act = (s: GameSession, playerId: string, body: object) =>
  s.dispatch(
    playerId,
    {
      commandId: `lookout-${sequence++}`,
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
      code: 'PEEK01',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: 'little-girl' },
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
const id = (s: GameSession, role: Role) =>
  requireValue(s.exportState().game.players.find((p) => p.role === role)).id;
const tick = (s: GameSession) =>
  expect(s.tick(requireValue(s.exportState().deadlineAt))).toBe(true);
const dawn = (s: GameSession) => {
  tick(s);
  if (s.exportState().game.phase === GamePhase.WITCH_ACTION) tick(s);
};
describe('Lookout authority', () => {
  it('restores reordered rosters and receipts without changing the frozen observation', () => {
    const s = start(8),
      lookout = id(s, Role.LITTLE_GIRL);
    const command = {
      type: 'lookout-peek',
      peek: true,
      commandId: 'reordered',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
    } as SessionCommand;
    expect(s.dispatch(lookout, command, 0).ok).toBe(true);
    const saved = s.exportState(),
      observed = [...requireValue(requireValue(saved.lookoutChoices)[0]).observedPackIds];
    saved.game.players.reverse();
    saved.receipts.reverse();
    const r = GameSession.restore(saved, () => {
      throw new Error('Must not reroll');
    });
    expect(r.dispatch(lookout, command, 0)).toMatchObject({ ok: true, duplicate: true });
    dawn(r);
    expect(r.snapshotFor(lookout, 0).privateResults).toEqual([
      { type: 'peek', round: 1, playerIds: observed },
    ]);
  });
  it('only Defender shields exposure, independently of ordinary damage and healing', () => {
    const choice: LookoutChoice = {
      playerId: 'lookout',
      round: 1,
      phaseRevision: 1,
      peek: true,
      roll: 0.2,
      observedPackIds: ['wolf'],
      outcome: null,
    };
    expect(lookoutDeath(choice, new Set())).toBe('lookout');
    expect(lookoutDeath(choice, new Set(['someone-else']))).toBe('lookout');
    expect(lookoutDeath(choice, new Set(['lookout']))).toBeNull();
    expect(choice.observedPackIds).toEqual(['wolf']);
    expect(choice.roll).toBe(0.2);
  });
  it('retains observation-time IDs when a wolf dies before dawn', () => {
    const s = start(8),
      lookout = id(s, Role.LITTLE_GIRL),
      wolf = id(s, Role.WEREWOLF);
    expect(act(s, lookout, { type: 'lookout-peek', peek: true }).ok).toBe(true);
    const pack = s
      .exportState()
      .game.players.filter((p) => p.role === Role.WEREWOLF)
      .map((p) => p.id);
    tick(s);
    expect(
      act(s, id(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: wolf }).ok,
    ).toBe(true);
    tick(s);
    expect(s.snapshotFor(lookout, 0).privateResults).toEqual([
      { type: 'peek', round: 1, playerIds: pack },
    ]);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('settles exposure and pack deaths before Hunter and victory', () => {
    const s = GameSession.restore(start().exportState(), () => 0),
      lookout = id(s, Role.LITTLE_GIRL),
      wolf = id(s, Role.WEREWOLF),
      hunter = id(s, Role.HUNTER);
    expect(act(s, lookout, { type: 'lookout-peek', peek: true }).ok).toBe(true);
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: hunter,
      }).ok,
    ).toBe(true);
    tick(s);
    expect(
      act(s, id(s, Role.WITCH), { type: 'witch-action', potion: 'poison', targetId: wolf }).ok,
    ).toBe(true);
    tick(s);
    expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
    expect(s.exportState().winResult).toBeNull();
    expect(s.snapshotFor(lookout, 0).privateResults).toEqual([]);
    expect(s.snapshotFor(wolf, 0).privateResults).toContainEqual({
      type: 'lookout-exposure',
      round: 1,
      playerId: lookout,
    });
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
    expect(act(s, hunter, { type: 'hunter-shot', targetId: null }).ok).toBe(true);
    expect(s.exportState().winResult?.winningTeam).toBe('VILLAGE');
  });
  it.each([
    [
      'missing choices',
      (saved: ReturnType<GameSession['exportState']>) => {
        delete saved.lookoutChoices;
      },
    ],
    [
      'duplicate round',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(saved.lookoutChoices).push({
          ...requireValue(requireValue(saved.lookoutChoices)[0]),
        });
      },
    ],
    [
      'null roll',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).roll = null;
      },
    ],
    [
      'negative roll',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).roll = -0.1;
      },
    ],
    [
      'roll one',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).roll = 1;
      },
    ],
    [
      'village observation',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).observedPackIds = [
          requireValue(requireValue(saved.lookoutChoices)[0]).playerId,
        ];
      },
    ],
    [
      'missing wolf',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).observedPackIds.pop();
      },
    ],
    [
      'duplicate wolf',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).observedPackIds.push(
          requireValue(requireValue(requireValue(saved.lookoutChoices)[0]).observedPackIds[0]),
        );
      },
    ],
    [
      'missing receipt',
      (saved: ReturnType<GameSession['exportState']>) => {
        saved.receipts = saved.receipts.filter((r) => r.command.type !== 'lookout-peek');
      },
    ],
    [
      'skip with roll',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).peek = false;
      },
    ],
    [
      'early outcome',
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(requireValue(saved.lookoutChoices)[0]).outcome = 'survived';
      },
    ],
    [
      'early finding',
      (saved: ReturnType<GameSession['exportState']>) => {
        saved.privateResults.push({
          playerId: requireValue(requireValue(saved.lookoutChoices)[0]).playerId,
          results: [
            {
              type: 'peek',
              round: 1,
              playerIds: requireValue(requireValue(saved.lookoutChoices)[0]).observedPackIds,
            },
          ],
        });
      },
    ],
  ] as const)('rejects corrupt pending %s', (_name, corrupt) => {
    const s = start(8);
    expect(act(s, id(s, Role.LITTLE_GIRL), { type: 'lookout-peek', peek: true }).ok).toBe(true);
    const saved = s.exportState();
    corrupt(saved);
    expect(() => GameSession.restore(saved)).toThrow(/Lookout/);
  });
  it('validates resolved findings, exposure recipients and cancelled sealed decisions', () => {
    const s = start(),
      lookout = id(s, Role.LITTLE_GIRL);
    expect(act(s, lookout, { type: 'lookout-peek', peek: true }).ok).toBe(true);
    const cancel = GameSession.restore(s.exportState());
    cancel.cancel(0);
    expect(() => GameSession.restore(cancel.exportState())).not.toThrow();
    tick(s);
    const witchCancel = GameSession.restore(s.exportState());
    witchCancel.cancel(s.exportState().lastNow);
    expect(() => GameSession.restore(witchCancel.exportState())).not.toThrow();
    tick(s);
    const saved = s.exportState();
    const result = requireValue(
      requireValue(saved.privateResults.find((p) => p.playerId === lookout)).results.find(
        (r) => r.type === 'peek',
      ),
    );
    if (result.type === 'peek') result.playerIds = [lookout];
    expect(() => GameSession.restore(saved)).toThrow(/Lookout/);
    const exposed = GameSession.restore(start().exportState(), () => 0);
    expect(
      act(exposed, id(exposed, Role.LITTLE_GIRL), { type: 'lookout-peek', peek: true }).ok,
    ).toBe(true);
    dawn(exposed);
    const bad = exposed.exportState();
    requireValue(
      bad.privateResults.find((p) => p.playerId === id(exposed, Role.WEREWOLF)),
    ).results = [];
    expect(() => GameSession.restore(bad)).toThrow(/Lookout/);
  });
  it.each([0, 0.299999, 0.3, 0.999999])('seals the 30%% boundary at %f before dawn', (roll) => {
    const original = start(8);
    let draws = 0;
    const s = GameSession.restore(original.exportState(), () => {
      draws++;
      return roll;
    });
    const lookout = id(s, Role.LITTLE_GIRL),
      wolf = id(s, Role.WEREWOLF);
    const command = {
      type: 'lookout-peek',
      peek: true,
      commandId: 'sealed',
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
    } as SessionCommand;
    expect(s.dispatch(lookout, command, 0).ok).toBe(true);
    expect(draws).toBe(1);
    expect(s.snapshotFor(lookout, 0)).toMatchObject({
      lookout: { decision: { peek: true } },
      actionRequired: false,
      legalTargetIds: [],
    });
    expect(s.snapshotFor(lookout, 0).privateResults).toEqual([]);
    expect(s.snapshotFor(wolf, 0).privateResults).toEqual([]);
    expect(JSON.stringify(s.snapshotFor(lookout, 0))).not.toContain('exposed');
    expect(s.dispatch(lookout, command, 0)).toMatchObject({ ok: true, duplicate: true });
    expect(draws).toBe(1);
    expect(act(s, lookout, { type: 'lookout-peek', peek: false })).toMatchObject({
      ok: false,
      code: 'ALREADY_SUBMITTED',
    });
    const r = GameSession.restore(s.exportState(), () => {
      throw new Error('Must not resample');
    });
    expect(r.dispatch(lookout, command, 0)).toMatchObject({ ok: true, duplicate: true });
    tick(r);
    expect(r.snapshotFor(wolf, 0).privateResults).toEqual([]);
    tick(r);
    const caught = roll < 0.3;
    expect(r.snapshotFor(lookout, 0).myPlayer?.isAlive).toBe(!caught);
    expect(r.snapshotFor(lookout, 0).privateResults).toEqual(
      caught
        ? []
        : [
            {
              type: 'peek',
              round: 1,
              playerIds: original
                .exportState()
                .game.players.filter((p) => p.role === Role.WEREWOLF)
                .map((p) => p.id),
            },
          ],
    );
    expect(
      r.snapshotFor(wolf, 0).privateResults.some((result) => result.type === 'lookout-exposure'),
    ).toBe(caught);
    expect(r.snapshotFor(id(r, Role.SEER), 0).privateResults).toEqual([]);
    expect(JSON.stringify(r.snapshotFor(wolf, 0).announcements)).not.toMatch(/expos|Lookout/);
    expect(() => GameSession.restore(r.exportState())).not.toThrow();
  });
  it('skips without randomness and has no timeout finding', () => {
    for (const skip of [true, false]) {
      const s = GameSession.restore(start().exportState(), () => {
        throw new Error('No roll');
      });
      const lookout = id(s, Role.LITTLE_GIRL);
      if (skip) expect(act(s, lookout, { type: 'lookout-peek', peek: false }).ok).toBe(true);
      dawn(s);
      expect(s.snapshotFor(lookout, 0).privateResults).toEqual([]);
      expect(s.snapshotFor(lookout, 0).myPlayer?.isAlive).toBe(true);
      expect(() => GameSession.restore(s.exportState())).not.toThrow();
    }
  });
  it('withholds a safe finding when ordinary pack damage kills Lookout', () => {
    const s = start(),
      lookout = id(s, Role.LITTLE_GIRL);
    expect(act(s, lookout, { type: 'lookout-peek', peek: true }).ok).toBe(true);
    expect(
      act(s, id(s, Role.WEREWOLF), {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: lookout,
      }).ok,
    ).toBe(true);
    dawn(s);
    expect(s.snapshotFor(lookout, 0).myPlayer?.isAlive).toBe(false);
    expect(s.snapshotFor(lookout, 0).privateResults).toEqual([]);
    expect(() => GameSession.restore(s.exportState())).not.toThrow();
  });
  it('Witch healing cannot cancel exposure and duplicate causes produce one death', () => {
    const s = GameSession.restore(start().exportState(), () => 0),
      lookout = id(s, Role.LITTLE_GIRL);
    expect(act(s, lookout, { type: 'lookout-peek', peek: true }).ok).toBe(true);
    expect(
      act(s, id(s, Role.WEREWOLF), {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: lookout,
      }).ok,
    ).toBe(true);
    tick(s);
    expect(act(s, id(s, Role.WITCH), { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    tick(s);
    expect(s.snapshotFor(lookout, 0).myPlayer?.isAlive).toBe(false);
    expect(s.snapshotFor(lookout, 0).announcements[0]?.data?.deadPlayerIds).toEqual([lookout]);
  });
  it('rejects wrong role, wrong phase and client-supplied exposure without drawing', () => {
    const s = GameSession.restore(start().exportState(), () => {
      throw new Error('Rejected command must not draw');
    });
    const lookout = id(s, Role.LITTLE_GIRL);
    expect(act(s, id(s, Role.SEER), { type: 'lookout-peek', peek: true })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    expect(act(s, lookout, { type: 'lookout-peek', peek: true, exposed: false })).toMatchObject({
      ok: false,
      code: 'INVALID_COMMAND',
    });
    dawn(s);
    expect(act(s, lookout, { type: 'lookout-peek', peek: true })).toMatchObject({
      ok: false,
      code: 'WRONG_PHASE',
    });
  });
  it('uses recipient-only bot choice with a separate 25% boundary', () => {
    const s = start(),
      lookout = id(s, Role.LITTLE_GIRL),
      snapshot = s.snapshotFor(lookout, 0);
    requireValue(snapshot.myPlayer).isBot = true;
    expect(chooseBotCommand(snapshot, () => 0.249999)).toMatchObject({
      type: 'lookout-peek',
      peek: true,
    });
    expect(chooseBotCommand(snapshot, () => 0.25)).toMatchObject({
      type: 'lookout-peek',
      peek: false,
    });
  });
});
