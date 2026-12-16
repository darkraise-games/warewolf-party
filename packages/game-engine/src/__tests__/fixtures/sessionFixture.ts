import {
  type Role,
  type RoleConfig,
  type SessionCommand,
  requireValue,
} from '@warewolf-party/shared';
import { expect } from 'vitest';

import { GameSession } from '../../GameSession';
export function command(session: GameSession, playerId: string, body: object) {
  const saved = session.exportState();
  return session.dispatch(
    playerId,
    {
      matchId: saved.game.id,
      phaseRevision: saved.phaseRevision,
      commandId: crypto.randomUUID(),
      ...body,
    } as SessionCommand,
    saved.lastNow,
  );
}
export function startCustom(roles: RoleConfig[], random = () => 0.999): GameSession {
  const seats = roles.reduce((total, entry) => total + entry.count, 0);
  const session = new GameSession(
    {
      id: 'fixture',
      code: 'ABCDEF',
      host: { id: 'p0', username: 'Host' },
      now: 0,
      config: {
        deckSelection: {
          kind: 'custom',
          definition: { version: 1, source: 'custom', name: 'Fixture party', seats, roles },
        },
      },
      settings: { nightDuration: 1, dayDiscussionDuration: 1, dayVotingDuration: 1 },
    },
    random,
  );
  for (let index = 1; index < seats; index++)
    session.admit({ id: `p${index}`, username: `Peer ${index}` }, 0);
  for (const player of session.exportState().game.players)
    expect(command(session, player.id, { type: 'ready', ready: true }).ok).toBe(true);
  expect(command(session, 'p0', { type: 'start' }).ok).toBe(true);
  return session;
}
export function actor(session: GameSession, role: Role): string {
  return requireValue(session.exportState().game.players.find((player) => player.role === role)).id;
}
export function next(session: GameSession): void {
  expect(session.tick(requireValue(session.exportState().deadlineAt))).toBe(true);
}
