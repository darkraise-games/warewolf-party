import { NightActionType, Role, requireValue } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';

import { actor, command, next, startCustom } from './fixtures/sessionFixture';
it('keeps hidden choices out of active history and exposes complete participant history after victory', () => {
  let s = startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VIGILANTE, count: 1 },
    { role: Role.SEER, count: 1 },
    { role: Role.VILLAGER, count: 3 },
  ]);
  const wolf = actor(s, Role.WEREWOLF),
    seer = actor(s, Role.SEER),
    vig = actor(s, Role.VIGILANTE),
    saved = s.exportState();
  const shot = {
    type: 'vigilante-shot' as const,
    targetId: wolf,
    matchId: saved.game.id,
    phaseRevision: saved.phaseRevision,
    commandId: 'shot',
  };
  s.dispatch(vig, shot, 0);
  const length = requireValue(s.exportState().timeline).length;
  s.dispatch(vig, shot, 0);
  expect(requireValue(s.exportState().timeline).length).toBe(length);
  command(s, seer, {
    type: 'night-action',
    actionType: NightActionType.SEER_INVESTIGATE,
    targetId: wolf,
  });
  expect(s.timelineFor('p0', null, 10).entries.some((e) => e.kind === 'decision')).toBe(false);
  expect(s.snapshotFor('p0', 0).recentEvents?.some((e) => e.visibility !== 'public')).toBe(false);
  expect(() => s.timelineFor('outsider', null, 10)).toThrow();
  next(s);
  s = GameSession.restore(s.exportState());
  const entries = [];
  let cursor = null;
  do {
    const page = s.timelineFor('p0', cursor, 10);
    entries.push(...page.entries);
    cursor = page.nextCursor;
    expect(JSON.stringify(page).length).toBeLessThan(18000);
  } while (cursor);
  expect(entries.some((e) => e.kind === 'assignments')).toBe(true);
  expect(entries.some((e) => e.kind === 'death' && e.outcome.causes[0]?.type === 'vigilante')).toBe(
    true,
  );
  expect(entries.some((e) => e.kind === 'victory')).toBe(true);
  const bad = s.exportState();
  requireValue(requireValue(bad.timeline)[1]).sequence = 800;
  expect(() => GameSession.restore(bad)).toThrow();
  expect(() => s.timelineFor('p0', { matchId: 'different', after: 1 }, 10)).toThrow();
  expect(() => s.timelineFor('p0', null, 11)).toThrow();
});
it('marks old missing history partial and keeps abandoned choices hidden', () => {
  const s = startCustom([
    { role: Role.WEREWOLF, count: 1 },
    { role: Role.VILLAGER, count: 5 },
  ]);
  command(s, actor(s, Role.WEREWOLF), {
    type: 'night-action',
    actionType: NightActionType.WEREWOLF_KILL,
    targetId: null,
  });
  s.cancel(0);
  expect(s.timelineFor('p0', null, 10).entries.every((e) => e.visibility === 'public')).toBe(true);
  const old = s.exportState();
  delete old.timeline;
  delete old.nextTimelineSequence;
  expect(() => GameSession.restore(old)).toThrow();
  delete old.timelineVersion;
  expect(GameSession.restore(old).timelineFor('p0', null, 10).partial).toBe(true);
});
it('records primary vote resolution before deaths and the following round phase', () => {
  const s = startCustom([
      { role: Role.WEREWOLF, count: 1 },
      { role: Role.VILLAGER, count: 5 },
    ]),
    target = actor(s, Role.VILLAGER);
  next(s);
  next(s);
  for (const player of s.exportState().game.players)
    command(s, player.id, { type: 'vote', targetId: target });
  next(s);
  const events = requireValue(s.exportState().timeline),
    vote = events.findIndex((event) => event.kind === 'vote'),
    death = events.findIndex((event) => event.kind === 'death'),
    following = events.findIndex((event) => event.kind === 'phase' && event.round === 2);
  expect(vote).toBeLessThan(death);
  expect(death).toBeLessThan(following);
  expect(events.map((event) => event.round)).toEqual(
    [...events.map((event) => event.round)].sort((a, b) => a - b),
  );
});
