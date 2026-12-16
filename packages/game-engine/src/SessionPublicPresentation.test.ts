import { GamePhase, GameStatus, NightActionType, Role, PublicMatchPresentationSchema, requireValue } from '@warewolf-party/shared';
import { expect, it, vi } from 'vitest';

import { projectSessionPublicPresentation } from './SessionPublicPresentation';
import { actor, command, startCustom } from './__tests__/fixtures/sessionFixture';

const start = () => startCustom([{ role: Role.WEREWOLF, count: 1 }, { role: Role.SEER, count: 1 }, { role: Role.VILLAGER, count: 4 }]);

it('supports full-length match identities and resets revisions across matches', () => {
  const saved = start().exportState();
  const first = projectSessionPublicPresentation(saved);
  saved.game.id = 'm'.repeat(128);
  const next = projectSessionPublicPresentation(saved, first.state);
  expect(next.presentation.cue?.id.startsWith(saved.game.id)).toBe(true);
  expect(next.presentation.publicRevision).toBe(1);
});

it('projects an explicit public allowlist without calling a participant snapshot', () => {
  const session = start();
  const snapshot = vi.spyOn(session, 'snapshotFor').mockImplementation(() => { throw new Error('Participant snapshots are forbidden'); });
  const result = session.publicPresentation();
  expect(PublicMatchPresentationSchema.parse(result.presentation)).toEqual(result.presentation);
  expect(result.presentation.players.every(player => player.publicRole === null)).toBe(true);
  expect(Object.keys(result.presentation).sort()).toEqual(['version', 'matchId', 'mode', 'publicRevision', 'phaseRevision', 'phase', 'status', 'round', 'deadlineAt', 'paused', 'speaker', 'players', 'publishedTally', 'announcements', 'cue', 'winningTeam'].sort());
  expect(snapshot).not.toHaveBeenCalled();
});

it('does not reveal accepted private actions through presentation revisions', () => {
  const session = start(), first = session.publicPresentation();
  const seer = actor(session, Role.SEER), wolf = actor(session, Role.WEREWOLF);
  expect(command(session, seer, { type: 'night-action', actionType: NightActionType.SEER_INVESTIGATE, targetId: wolf }).ok).toBe(true);
  const after = session.publicPresentation(first.state);
  expect(after).toEqual(first);
  expect(JSON.stringify(after.presentation)).not.toMatch(/myRole|privateResults|legalTargetIds|submittedAction|initialAssignments|receipts|hasVoted|voters/);
  session.setConnected('p0', false, session.exportState().lastNow);
  const disconnected = session.publicPresentation(after.state);
  expect(disconnected.presentation.publicRevision).toBe(first.presentation.publicRevision + 1);
  expect(disconnected.presentation.cue?.id).toBe(first.presentation.cue?.id);
});

it('retains only configured death reveals even after completion or abandonment', () => {
  const saved = start().exportState();
  const dead = requireValue(saved.game.players[0]);
  dead.isAlive = false;
  for (const status of [GameStatus.IN_PROGRESS, GameStatus.COMPLETED, GameStatus.ABANDONED]) {
    saved.game.status = status;
    saved.game.config.revealRoleOnDeath = false;
    expect(projectSessionPublicPresentation(saved).presentation.players.every(player => player.publicRole === null)).toBe(true);
    saved.game.config.revealRoleOnDeath = true;
    const view = projectSessionPublicPresentation(saved).presentation;
    expect(view.players.find(player => player.id === dead.id)?.publicRole).toBe(dead.role);
    expect(view.players.filter(player => player.isAlive).every(player => player.publicRole === null)).toBe(true);
  }
});

it('excludes announcement metadata and preserves cue identity through manual pause', () => {
  const session = start(), first = session.publicPresentation();
  expect(command(session, 'p0', { type: 'pause-match' }).ok).toBe(true);
  const paused = session.publicPresentation(first.state);
  expect(paused.presentation.paused).toBe(true);
  expect(paused.presentation.deadlineAt).toBeNull();
  expect(paused.presentation.cue).toBeNull();
  expect(command(session, 'p0', { type: 'resume-match' }).ok).toBe(true);
  expect(session.publicPresentation(paused.state).presentation.cue?.id).toBe(first.presentation.cue?.id);
  const saved = session.exportState();
  saved.announcements.push({ type: 'public', message: 'A new day', data: { privateRole: Role.SEER } });
  expect(projectSessionPublicPresentation(saved).presentation.announcements.at(-1)).toEqual({ type: 'public', message: 'A new day' });
  saved.game.phase = GamePhase.GAME_OVER;
  expect(projectSessionPublicPresentation(saved).presentation.cue?.clip).toBe('results');
});
