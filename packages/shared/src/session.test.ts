import { describe, expect, it } from 'vitest';

import { Edition, GameMode, NightActionType } from './enums';
import { CreateGameSchema } from './schemas';
import { sessionCommandSchema } from './session';

const vote = {
  commandId: 'choice-1',
  matchId: 'party-1',
  phaseRevision: 2,
  type: 'vote',
  targetId: null,
};

describe('public command boundary', () => {
  it('admits only atomic Fortune Teller pairs or skip without identity spoofing', () => {
    const pair = {
      commandId: 'pair',
      matchId: 'room',
      phaseRevision: 1,
      type: 'fortune-check',
      targetIds: ['a', 'b'],
    };
    expect(sessionCommandSchema.parse(pair)).toEqual(pair);
    expect(sessionCommandSchema.parse({ ...pair, targetIds: null })).toMatchObject({
      targetIds: null,
    });
    for (const targetIds of [['a'], ['a', 'a'], ['a', 'b', 'c'], ['', 'b']])
      expect(sessionCommandSchema.safeParse({ ...pair, targetIds }).success).toBe(false);
    expect(sessionCommandSchema.safeParse({ ...pair, playerId: 'actor' }).success).toBe(false);
  });
  it('accepts a strict Knight target command without skip or actor spoofing', () => {
    const challenge = { ...vote, type: 'knight-challenge', targetId: 'target' };
    expect(sessionCommandSchema.parse(challenge)).toEqual(challenge);
    for (const invalid of [
      { ...challenge, targetId: null },
      { ...challenge, targetId: '' },
      { ...challenge, playerId: 'another-player' },
    ])
      expect(sessionCommandSchema.safeParse(invalid).success).toBe(false);
  });
  it('accepts an explicit abstention without trusting a client identity', () => {
    expect(sessionCommandSchema.parse(vote)).toEqual(vote);
    expect(sessionCommandSchema.safeParse({ ...vote, playerId: 'another-player' }).success).toBe(
      false,
    );
  });

  it.each([-1, 0.5, Infinity, NaN])('rejects invalid phase revision %s', (phaseRevision) => {
    expect(sessionCommandSchema.safeParse({ ...vote, phaseRevision }).success).toBe(false);
  });

  it('requires the command envelope and a target decision', () => {
    for (const key of ['commandId', 'matchId', 'phaseRevision', 'targetId']) {
      const input: Record<string, unknown> = { ...vote };
      delete input[key];
      expect(sessionCommandSchema.safeParse(input).success).toBe(false);
    }
  });

  it('rejects unsupported abilities before session dispatch', () => {
    expect(
      sessionCommandSchema.safeParse({
        ...vote,
        type: 'night-action',
        actionType: NightActionType.HUNTER_SHOOT,
      }).success,
    ).toBe(false);
  });
});

describe('first release room options', () => {
  it('accepts the supported default room', () => {
    expect(CreateGameSchema.parse({})).toMatchObject({
      edition: Edition.NORMAL,
      mode: GameMode.CLASSIC,
      maxPlayers: 12,
    });
  });

  it.each([
    { maxPlayers: 4 },
    { maxPlayers: 13 },
    { edition: Edition.EXTENDED },
    { mode: GameMode.PASS_AND_PLAY },
  ])('rejects an unsupported room %j', (input) => {
    expect(CreateGameSchema.safeParse(input).success).toBe(false);
  });
});
