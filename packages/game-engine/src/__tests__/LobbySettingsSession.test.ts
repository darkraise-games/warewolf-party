import { TieBreakRule, type SessionCommand } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { GameSession } from '../GameSession';
const config = {
  deckSelection: { kind: 'preset' as const, presetId: 'protection' as const },
  maxPlayers: 8,
  tieBreakRule: TieBreakRule.NO_ELIMINATION,
  revealRoleOnDeath: true,
  nightDuration: 90,
  dayDiscussionDuration: 300,
  dayVotingDuration: 90,
};
const packet = (s: GameSession, configuration = config) =>
  ({
    type: 'configure-lobby',
    configuration,
    commandId: crypto.randomUUID(),
    matchId: 'settings',
    phaseRevision: s.exportState().phaseRevision,
  }) as SessionCommand;
it('acknowledges host lobby edits, invalidates stale readiness and preserves exact accepted retries', () => {
  let s = new GameSession({
    id: 'settings',
    code: 'ABCDEF',
    host: { id: 'host', username: 'Host' },
    now: 0,
  });
  s.admit({ id: 'peer', username: 'Peer' }, 0);
  s.addBot({ id: 'bot', username: 'Bot' }, 0);
  s.dispatch(
    'host',
    { type: 'ready', ready: true, commandId: 'ready', matchId: 'settings', phaseRevision: 0 },
    0,
  );
  const command = packet(s);
  expect(s.dispatch('peer', command, 0)).toMatchObject({ ok: false, code: 'HOST_ONLY' });
  expect(s.dispatch('host', command, 0).ok).toBe(true);
  expect(s.exportState().game.config.minPlayers).toBe(8);
  expect(s.exportState().game.players.find((p) => p.id === 'host')?.isReady).toBe(false);
  expect(s.exportState().game.players.find((p) => p.id === 'bot')?.isReady).toBe(true);
  expect(
    s.dispatch(
      'host',
      { type: 'ready', ready: true, commandId: 'old-ready', matchId: 'settings', phaseRevision: 0 },
      0,
    ),
  ).toMatchObject({ ok: false, code: 'STALE_PHASE' });
  s = GameSession.restore(s.exportState());
  expect(s.dispatch('host', command, 0)).toMatchObject({ ok: true, duplicate: true });
});
it('rejects public changes and capacity below occupied seats without mutation', () => {
  const s = new GameSession({
    id: 'settings',
    code: 'ABCDEF',
    host: { id: 'host', username: 'Host' },
    now: 0,
    config: { allowBots: false },
  });
  const before = s.exportState();
  expect(s.dispatch('host', packet(s), 0).ok).toBe(false);
  expect(s.exportState()).toEqual(before);
});
