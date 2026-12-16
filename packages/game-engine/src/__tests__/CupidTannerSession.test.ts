import {
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  TieBreakRule,
  buildVillagePublicView,
  type DeckPreset,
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
      commandId: `ct-${sequence++}`,
      matchId: 'match',
      phaseRevision: s.exportState().phaseRevision,
      ...body,
    } as SessionCommand,
    now,
  );
}
function start(preset: DeckPreset = 'cupid', seats = 8, tieBreakRule = TieBreakRule.REVOTE) {
  const s = new GameSession(
    {
      id: 'match',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: { deckPreset: preset, tieBreakRule },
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
const roles = (s: GameSession, role: Role) =>
  s
    .exportState()
    .game.players.filter((p) => p.role === role)
    .map((p) => p.id);
const alive = (s: GameSession, id: string) =>
  requireValue(s.exportState().game.players.find((p) => p.id === id)).isAlive;
function advance(s: GameSession) {
  const now = requireValue(s.exportState().deadlineAt);
  expect(s.tick(now)).toBe(true);
  return now;
}
function link(s: GameSession, targetIds: [string, string] | null) {
  expect(act(s, roleId(s, Role.CUPID), { type: 'cupid-link', targetIds }).ok).toBe(true);
  advance(s);
}
function attack(s: GameSession, targetId: string | null) {
  for (const wolf of roles(s, Role.WEREWOLF).filter((id) => alive(s, id)))
    expect(
      act(s, wolf, { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId })
        .ok,
    ).toBe(true);
}
function dawn(s: GameSession) {
  advance(s);
  advance(s);
}
function vote(s: GameSession, targetId: string | null) {
  for (const p of s.exportState().game.players.filter((p) => p.isAlive))
    expect(act(s, p.id, { type: 'vote', targetId }).ok).toBe(true);
  advance(s);
}

describe('Cupid authority and lovers', () => {
  it('retains a resolved permanent pair after lawful receipt eviction', () => {
    let s = start('cupid', 12);
    const cupid = roleId(s, Role.CUPID),
      seer = roleId(s, Role.SEER);
    link(s, [cupid, seer]);
    for (let round = 0; round < 171; round++) {
      dawn(s);
      advance(s);
      vote(s, null);
      s = GameSession.restore(s.exportState());
    }
    expect(s.exportState().receipts).toHaveLength(2048);
    expect(s.exportState().receipts.some((receipt) => receipt.command.type === 'cupid-link')).toBe(
      false,
    );
    expect(s.snapshotFor(cupid, s.exportState().lastNow).lover).toEqual({
      partnerId: seer,
      objective: 'team',
    });
    expect(s.exportState().cupidSelection?.resolved).toBe(true);
  });

  it('preserves same-wolf lover team objectives and cascades their elimination', () => {
    const s = start();
    const pair = roles(s, Role.WEREWOLF) as [string, string];
    link(s, pair);
    expect(s.snapshotFor(pair[0], s.exportState().lastNow).lover).toEqual({
      partnerId: pair[1],
      objective: 'team',
    });
    dawn(s);
    advance(s);
    vote(s, pair[0]);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(pair.every((id) => !alive(s, id))).toBe(true);
  });
  it('offers one fixed opening decision before night and keeps the link and roles private', () => {
    const s = start(),
      cupid = roleId(s, Role.CUPID),
      wolf = roleId(s, Role.WEREWOLF),
      witch = roleId(s, Role.WITCH);
    expect(s.exportState().game.phase).toBe(GamePhase.CUPID_LINK);
    expect(s.exportState().deadlineAt).toBe(30000);
    expect(s.snapshotFor(cupid, 0).legalTargetIds).toContain(cupid);
    expect(s.snapshotFor(wolf, 0).actionRequired).toBe(false);
    expect(
      act(s, wolf, {
        type: 'night-action',
        actionType: NightActionType.WEREWOLF_KILL,
        targetId: witch,
      }),
    ).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
    expect(act(s, cupid, { type: 'cupid-link', targetIds: [wolf, witch] }).ok).toBe(true);
    expect(s.tick(29999)).toBe(false);
    const mine = s.snapshotFor(witch, 0),
      other = s.snapshotFor(roleId(s, Role.SEER), 0);
    expect(mine.lover).toEqual({ partnerId: wolf, objective: 'last-pair' });
    expect(mine.myTeam).toBe(Team.VILLAGE);
    expect(mine.game.players.find((p) => p.id === wolf)?.role).toBeNull();
    expect(other.lover).toBeNull();
    expect(other.cupid).toBeNull();
    expect(s.snapshotFor(cupid, 0).lover).toBeNull();
    expect(JSON.stringify(buildVillagePublicView(mine))).not.toMatch(
      /partnerId|last-pair|cupidSelection|lovers/,
    );
    advance(s);
    expect(s.exportState().game.phase).toBe(GamePhase.NIGHT);
    expect(s.snapshotFor(witch, s.exportState().lastNow).witch).toMatchObject({
      healAvailable: true,
      poisonAvailable: true,
    });
  });

  it.each(['skip', 'timeout'] as const)(
    'creates no automatic pair after %s and never reopens on recovery',
    (mode) => {
      const s = start(),
        cupid = roleId(s, Role.CUPID);
      if (mode === 'skip')
        expect(act(s, cupid, { type: 'cupid-link', targetIds: null }).ok).toBe(true);
      else s.setConnected(cupid, false, 0);
      advance(s);
      const restored = GameSession.restore(s.exportState());
      expect(restored.exportState().lovers).toBeNull();
      expect(restored.exportState().cupidSelection?.resolved).toBe(true);
      restored.setConnected(cupid, true, restored.exportState().lastNow);
      expect(
        act(restored, cupid, {
          type: 'cupid-link',
          targetIds: [cupid, roleId(restored, Role.SEER)],
        }),
      ).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
    },
  );

  it('accepts a Cupid self-link but rejects foreign actors/targets and a changed retry', () => {
    const s = start(),
      cupid = roleId(s, Role.CUPID),
      seer = roleId(s, Role.SEER);
    expect(act(s, seer, { type: 'cupid-link', targetIds: null })).toMatchObject({
      ok: false,
      code: 'WRONG_ROLE',
    });
    expect(act(s, cupid, { type: 'cupid-link', targetIds: [cupid, 'foreign'] })).toMatchObject({
      ok: false,
      code: 'INVALID_TARGET',
    });
    const command = {
      type: 'cupid-link',
      targetIds: [cupid, seer],
      commandId: 'stable-link',
      matchId: 'match',
      phaseRevision: 1,
    } as SessionCommand;
    expect(s.dispatch(cupid, command, 0).ok).toBe(true);
    const saved = s.exportState();
    requireValue(saved.receipts.at(-1)).command = Object.fromEntries(
      Object.entries(command).reverse(),
    ) as SessionCommand;
    const restored = GameSession.restore(saved);
    expect(restored.dispatch(cupid, command, 0)).toMatchObject({ ok: true, duplicate: true });
    expect(
      restored.dispatch(cupid, { ...command, targetIds: null } as SessionCommand, 0),
    ).toMatchObject({ ok: false, code: 'COMMAND_CONFLICT' });
    expect(act(restored, cupid, { type: 'cupid-link', targetIds: null })).toMatchObject({
      ok: false,
      code: 'ALREADY_SUBMITTED',
    });
    expect(restored.snapshotFor(cupid, 0).lover).toEqual({ partnerId: seer, objective: 'team' });
  });

  it.each(['night', 'vote', 'poison'] as const)(
    'applies lover deaths from %s before granting a heartbroken Hunter shot',
    (source) => {
      const s = start(),
        hunter = roleId(s, Role.HUNTER),
        seer = roleId(s, Role.SEER),
        witch = roleId(s, Role.WITCH);
      link(s, [hunter, seer]);
      if (source === 'night') {
        attack(s, seer);
        dawn(s);
      } else if (source === 'poison') {
        advance(s);
        expect(act(s, witch, { type: 'witch-action', potion: 'poison', targetId: seer }).ok).toBe(
          true,
        );
        advance(s);
      } else {
        dawn(s);
        advance(s);
        vote(s, seer);
      }
      expect(alive(s, hunter)).toBe(false);
      expect(alive(s, seer)).toBe(false);
      expect(s.exportState().game.phase).toBe(GamePhase.HUNTER_SHOT);
      expect(s.snapshotFor(hunter, s.exportState().lastNow).legalTargetIds).not.toContain(seer);
      expect(s.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
      expect(act(s, hunter, { type: 'hunter-shot', targetId: null }).ok).toBe(true);
      expect(s.exportState().game.phase).toBe(
        source === 'vote' ? GamePhase.NIGHT : GamePhase.DAY_DISCUSSION,
      );
    },
  );

  it('healing prevents the initial lover attack and any resulting heartbreak', () => {
    const s = start(),
      hunter = roleId(s, Role.HUNTER),
      seer = roleId(s, Role.SEER),
      witch = roleId(s, Role.WITCH);
    link(s, [hunter, seer]);
    attack(s, seer);
    advance(s);
    expect(act(s, witch, { type: 'witch-action', potion: 'heal' }).ok).toBe(true);
    advance(s);
    expect(alive(s, hunter)).toBe(true);
    expect(alive(s, seer)).toBe(true);
    expect(s.exportState().game.phase).toBe(GamePhase.DAY_DISCUSSION);
  });

  it('deduplicates two direct lover deaths and cascades a Hunter shot to its victim partner', () => {
    const s = start(),
      hunter = roleId(s, Role.HUNTER),
      seer = roleId(s, Role.SEER),
      witch = roleId(s, Role.WITCH);
    link(s, [seer, witch]);
    attack(s, hunter);
    dawn(s);
    expect(act(s, hunter, { type: 'hunter-shot', targetId: seer }).ok).toBe(true);
    expect(alive(s, seer)).toBe(false);
    expect(alive(s, witch)).toBe(false);
    expect(s.exportState().announcements.at(-1)?.data?.deadPlayerIds).toEqual(
      expect.arrayContaining([seer, witch]),
    );
    const other = start();
    link(other, [roleId(other, Role.SEER), roleId(other, Role.HUNTER)]);
    attack(other, roleId(other, Role.SEER));
    advance(other);
    expect(
      act(other, roleId(other, Role.WITCH), {
        type: 'witch-action',
        potion: 'poison',
        targetId: roleId(other, Role.HUNTER),
      }).ok,
    ).toBe(true);
    advance(other);
    expect(other.exportState().announcements[0]?.data?.deadPlayerIds).toHaveLength(2);
  });

  it('excludes a mixed wolf from pack parity and awards only the last pair', () => {
    const s = start(),
      wolf = roleId(s, Role.WEREWOLF),
      witch = roleId(s, Role.WITCH);
    link(s, [wolf, witch]);
    const saved = s.exportState();
    const otherWolf = requireValue(roles(s, Role.WEREWOLF)[1]);
    saved.game.players.forEach((p) => {
      p.isAlive = [wolf, witch, otherWolf].includes(p.id);
    });
    const restored = GameSession.restore(saved);
    dawn(restored);
    expect(restored.exportState().game.status).toBe(GameStatus.IN_PROGRESS);
    advance(restored);
    vote(restored, otherWolf);
    expect(restored.exportState().winResult).toMatchObject({
      winningTeam: Team.LOVERS,
      winnerIds: expect.arrayContaining([wolf, witch]),
    });
    expect(restored.exportState().winResult?.winnerIds).toHaveLength(2);
  });

  it.each(['team', 'last-pair'] as const)(
    'retains %s lover faction eligibility after both die',
    (objective) => {
      const s = start(),
        seer = roleId(s, Role.SEER),
        witch = roleId(s, Role.WITCH),
        wolf = roleId(s, Role.WEREWOLF);
      const pair: [string, string] = objective === 'team' ? [seer, witch] : [wolf, witch];
      link(s, pair);
      const saved = s.exportState();
      saved.game.players.forEach((p) => {
        p.isAlive = p.id === roleId(s, Role.CUPID);
      });
      const restored = GameSession.restore(saved);
      dawn(restored);
      expect(restored.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
      expect(restored.exportState().winResult?.winnerIds.includes(witch)).toBe(
        objective === 'team',
      );
    },
  );

  it('rejects missing or inconsistent new Cupid state and conceals canceled linkage', () => {
    const s = start(),
      cupid = roleId(s, Role.CUPID),
      seer = roleId(s, Role.SEER);
    expect(act(s, cupid, { type: 'cupid-link', targetIds: [cupid, seer] }).ok).toBe(true);
    for (const mutate of [
      (saved: ReturnType<GameSession['exportState']>) => {
        delete saved.cupidSelection;
      },
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(saved.cupidSelection).decision = null;
      },
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(saved.lovers).objective = 'last-pair';
      },
      (saved: ReturnType<GameSession['exportState']>) => {
        requireValue(saved.lovers).playerIds = [cupid, cupid];
      },
    ]) {
      const saved = s.exportState();
      mutate(saved);
      expect(() => GameSession.restore(saved)).toThrow();
    }
    s.cancel(0);
    const view = GameSession.restore(s.exportState()).snapshotFor(cupid, 0);
    expect(view.lover).toBeNull();
    expect(view.revealedLovers).toBeNull();
    expect(JSON.stringify(buildVillagePublicView(view))).not.toContain('partnerId');
  });
});

describe('Tanner vote-only victory', () => {
  it('wins only when a configured random tie-break actually selects Tanner', () => {
    for (const targetRole of [Role.SEER, Role.VILLAGER]) {
      const s = start('tanner', 6, TieBreakRule.RANDOM),
        tanner = roleId(s, Role.TANNER),
        other = roleId(s, targetRole);
      dawn(s);
      advance(s);
      s.exportState().game.players.forEach((player, index) =>
        expect(act(s, player.id, { type: 'vote', targetId: index % 2 ? tanner : other }).ok).toBe(
          true,
        ),
      );
      advance(s);
      const eliminated = requireValue(s.exportState().lastVote).eliminatedId;
      expect(s.exportState().winResult?.winningTeam === Team.TANNER).toBe(eliminated === tanner);
    }
  });
  it('keeps a neutral Tanner hidden from Seer and other players', () => {
    const s = start('tanner'),
      tanner = roleId(s, Role.TANNER),
      seer = roleId(s, Role.SEER);
    expect(s.snapshotFor(tanner, 0).myTeam).toBe(Team.TANNER);
    expect(s.snapshotFor(tanner, 0).actionRequired).toBe(false);
    expect(
      act(s, seer, {
        type: 'night-action',
        actionType: NightActionType.SEER_INVESTIGATE,
        targetId: tanner,
      }).ok,
    ).toBe(true);
    dawn(s);
    expect(s.snapshotFor(seer, s.exportState().lastNow).privateResults).toContainEqual({
      type: 'investigation',
      targetId: tanner,
      team: Team.VILLAGE,
      round: 1,
    });
    advance(s);
    vote(s, tanner);
    expect(s.exportState().winResult).toMatchObject({
      winningTeam: Team.TANNER,
      winnerIds: [tanner],
    });
  });
  it.each(['night', 'poison', 'shot'] as const)(
    'does not grant Tanner victory from %s',
    (source) => {
      const s = start('tanner'),
        tanner = roleId(s, Role.TANNER),
        hunter = roleId(s, Role.HUNTER);
      if (source === 'night') {
        attack(s, tanner);
        dawn(s);
      } else if (source === 'poison') {
        advance(s);
        expect(
          act(s, roleId(s, Role.WITCH), {
            type: 'witch-action',
            potion: 'poison',
            targetId: tanner,
          }).ok,
        ).toBe(true);
        advance(s);
      } else {
        attack(s, hunter);
        dawn(s);
        expect(act(s, hunter, { type: 'hunter-shot', targetId: tanner }).ok).toBe(true);
      }
      expect(alive(s, tanner)).toBe(false);
      expect(s.exportState().winResult?.winningTeam).not.toBe(Team.TANNER);
    },
  );
  it('does not win a tied first ballot but wins its resolved revote', () => {
    const s = start('tanner'),
      tanner = roleId(s, Role.TANNER),
      seer = roleId(s, Role.SEER);
    dawn(s);
    advance(s);
    s.exportState().game.players.forEach((p, i) =>
      expect(act(s, p.id, { type: 'vote', targetId: i % 2 ? tanner : seer }).ok).toBe(true),
    );
    advance(s);
    expect(s.exportState().voteRound).toBe(2);
    expect(s.exportState().winResult).toBeNull();
    vote(s, tanner);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.TANNER);
  });
  it('excludes a surviving Tanner from village winners and keeps lawful self-votes', () => {
    const s = start('tanner', 6),
      tanner = roleId(s, Role.TANNER);
    advance(s);
    expect(
      act(s, roleId(s, Role.WITCH), {
        type: 'witch-action',
        potion: 'poison',
        targetId: roleId(s, Role.WEREWOLF),
      }).ok,
    ).toBe(true);
    advance(s);
    expect(s.exportState().winResult?.winningTeam).toBe(Team.VILLAGE);
    expect(s.exportState().winResult?.winnerIds).not.toContain(tanner);
    const self = start('tanner', 6);
    dawn(self);
    advance(self);
    for (const p of self.exportState().game.players)
      expect(
        act(self, p.id, { type: 'vote', targetId: p.role === Role.TANNER ? p.id : null }).ok,
      ).toBe(true);
    advance(self);
    expect(self.exportState().winResult?.winningTeam).toBe(Team.TANNER);
  });
});

describe('snapshot-limited role bots', () => {
  it('selects two legal Cupid targets and Tanner self-votes without undisclosed roles', () => {
    const cupid = start();
    const mine = cupid.snapshotFor(roleId(cupid, Role.CUPID), 0);
    requireValue(mine.myPlayer).isBot = true;
    const command = chooseBotCommand(mine, () => 0) as Extract<
      SessionCommand,
      { type: 'cupid-link' }
    >;
    expect(command.type).toBe('cupid-link');
    expect(new Set(command.targetIds).size).toBe(2);
    const tanner = start('tanner');
    dawn(tanner);
    advance(tanner);
    const view = tanner.snapshotFor(roleId(tanner, Role.TANNER), tanner.exportState().lastNow);
    requireValue(view.myPlayer).isBot = true;
    expect(chooseBotCommand(view, () => 0)).toMatchObject({
      type: 'vote',
      targetId: requireValue(view.myPlayer).id,
    });
  });
  it('lets mixed wolf lovers vote against pack allies while avoiding their partner', () => {
    const s = start(),
      wolf = roleId(s, Role.WEREWOLF),
      partner = roleId(s, Role.SEER),
      otherWolf = requireValue(roles(s, Role.WEREWOLF)[1]);
    link(s, [wolf, partner]);
    dawn(s);
    advance(s);
    const view = s.snapshotFor(wolf, s.exportState().lastNow);
    requireValue(view.myPlayer).isBot = true;
    view.legalTargetIds = [partner, otherWolf];
    expect(chooseBotCommand(view, () => 0)).toMatchObject({ type: 'vote', targetId: otherWolf });
  });
});
