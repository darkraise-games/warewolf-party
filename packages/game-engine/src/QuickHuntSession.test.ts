import { requireValue } from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { QuickHuntSession } from './QuickHuntSession';

function game(seats = 4) { const session = new QuickHuntSession({ id: 'hunt', code: 'HUNT01', host: { id: 'host', name: 'Host' }, maxPlayers: seats, now: 0 }, () => 0.99); for (let index = 1; index < seats; index++) session.admit({ id: `p${index}`, name: `Player ${index}` }, 0); return session; }
function send(session: QuickHuntSession, actor: string, type: string, extra = {}, now = 0) { return session.dispatch(actor, { mode: 'quick-hunt', version: 1, commandId: `${actor}-${type}`, matchId: 'hunt', phaseRevision: session.exportState().phaseRevision, type, ...extra }, now); }
function start(session: QuickHuntSession) { for (const player of session.exportState().players) expect(send(session, player.id, 'ready', { ready: true }).ok).toBe(true); expect(send(session, 'host', 'start').ok).toBe(true); }
describe('Quick Hunt authority', () => {
  it('completes seeded permitted bot games through every restored deadline, with no early parity victory', () => {
    for (const seats of [3, 4, 5]) for (let seed = 1; seed <= 10; seed++) {
      let value = seed; const random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 0x100000000; };
      let session = new QuickHuntSession({ id: 'hunt', code: 'HUNT01', host: { id: 'host', name: 'Host' }, maxPlayers: seats, now: 0 }, random);
      for (let index = 1; index < seats; index++) session.admit({ id: `bot-${index}`, name: `Bot ${index}`, isBot: true }, 0);
      expect(send(session, 'host', 'ready', { ready: true }).ok).toBe(true); expect(send(session, 'host', 'start').ok).toBe(true);
      const assignments = session.exportState().assignments;
      for (const now of [0, 30000, 150000, 180000]) { session.runBots(now); session = QuickHuntSession.restore(session.exportState(), random); expect(session.exportState().assignments).toEqual(assignments); if (now < 180000) expect(session.snapshot('host').outcome).toBeNull(); }
      expect(session.snapshot('host').outcome).not.toBeNull();
      expect(() => session.snapshot('stranger')).toThrow(/participant/);
    }
  });
  it('rejects self ballots, a second choice, cross-match input and stale phases; cancellation persists', () => {
    const session = game(); start(session); session.tick(150000);
    expect(send(session, 'host', 'vote', { targetId: 'host' }, 150000).ok).toBe(false);
    expect(send(session, 'host', 'vote', { targetId: null }, 150000).ok).toBe(true);
    const command = { mode: 'quick-hunt', version: 1, commandId: 'another', matchId: 'hunt', phaseRevision: 3, type: 'vote', targetId: 'p1' };
    expect(session.dispatch('host', command, 150000).ok).toBe(false);
    expect(session.dispatch('p1', { ...command, matchId: 'other' }, 150000).ok).toBe(false);
    expect(session.dispatch('p1', { ...command, phaseRevision: 2 }, 150000).ok).toBe(false);
    expect(send(session, 'host', 'cancel', {}, 150000).ok).toBe(true);
    expect(QuickHuntSession.restore(session.exportState(), () => 0).snapshot('host').match.status).toBe('ABANDONED');
    expect(requireValue(session.exportState().players[0]).id).toBe('host');
  });
  it.each([3, 4, 5])('assigns exactly once and restores every phase for %i seats', seats => { let session = game(seats); start(session); expect(session.exportState().assignments.filter(value => value.role === 'wolf')).toHaveLength(1); expect(session.exportState().assignments.filter(value => value.role === 'scout')).toHaveLength(seats > 3 ? 1 : 0); for (const now of [0, 30000, 150000, 180000]) { session.tick(now); session = QuickHuntSession.restore(session.exportState(), () => { throw new Error('Restore cannot assign'); }); expect(session.snapshot('host').mode).toBe('quick-hunt'); } expect(session.snapshot('host').outcome?.winningTeam).toBe('WEREWOLF'); });
  it('keeps checks private, forbids self targets and payload reuse, and preserves exact receipts', () => { const session = game(); start(session); const scout = requireValue(session.exportState().assignments.find(value => value.role === 'scout')).playerId; expect(send(session, scout, 'scout', { targetId: scout }).ok).toBe(false); const command = { mode: 'quick-hunt', version: 1, commandId: 'check', matchId: 'hunt', phaseRevision: 1, type: 'scout', targetId: 'host' }; const publicBefore = session.publicPresentation().presentation; expect(session.dispatch(scout, command, 1).ok).toBe(true); expect(session.snapshot('host').finding).toBeNull(); expect(session.publicPresentation().presentation).toEqual(publicBefore); expect((session.dispatch(scout, command, 2) as { duplicate: boolean }).duplicate).toBe(true); expect(session.dispatch(scout, { ...command, targetId: null }, 2).ok).toBe(false); expect(session.dispatch(scout, { ...command, commandId: 'foreign', mode: 'classic' }, 2).ok).toBe(false); expect(session.snapshot('host').assignments).toBeNull(); });
  it.each(['wolf', 'tie', 'abstain'])('resolves the one ballot without Classic parity: %s', outcome => { const session = game(3); start(session); session.tick(150000); const wolf = requireValue(session.exportState().assignments.find(value => value.role === 'wolf')).playerId; for (const [index, player] of session.exportState().players.entries()) { const targetId = outcome === 'abstain' ? null : outcome === 'tie' ? requireValue(session.exportState().players[(index + 1) % 3]).id : player.id === wolf ? null : wolf; expect(send(session, player.id, 'vote', { targetId }, 150000).ok).toBe(true); } session.tick(180000); expect(session.snapshot('host').outcome?.winningTeam).toBe(outcome === 'wolf' ? 'VILLAGE' : 'WEREWOLF'); expect(session.snapshot('host').assignments).toHaveLength(3); expect(session.publicPresentation().presentation.players.every(player => player.publicRole === null)).toBe(true); });
});
