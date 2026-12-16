import { describe, expect, it } from 'vitest';

import { PublicQueueStatusSchema } from './matchmaking';

describe('public queue response', () => {
  it('retains authoritative waiting deadlines and explicit expiration', () => {
    expect(PublicQueueStatusSchema.parse({ state: 'waiting', neededPlayers: 6, waitingPlayers: 2, expiresAt: 123_000 })).toEqual({ state: 'waiting', neededPlayers: 6, waitingPlayers: 2, expiresAt: 123_000 });
    expect(PublicQueueStatusSchema.parse({ state: 'expired', neededPlayers: 6 }).state).toBe('expired');
  });

  it.each([
    { state: 'assigned', neededPlayers: 6 },
    { state: 'assigned', neededPlayers: 6, gameId: 'not-a-game-id' },
    { state: 'waiting', neededPlayers: 6, expiresAt: Infinity },
    { state: 'waiting', neededPlayers: 6, expiresAt: -1 },
    { state: 'expired', neededPlayers: 6, gameId: '3cc835cc-f3af-4ed3-97ae-62dd007ecaa8' },
    { state: 'waiting', neededPlayers: 6, waitingPlayers: -1 },
  ])('rejects malformed and cross-state fields %j', (value) => {
    expect(PublicQueueStatusSchema.safeParse(value).success).toBe(false);
  });
});
