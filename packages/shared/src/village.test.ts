import { describe, expect, it } from 'vitest';

import { GamePhase, GameStatus, Role } from './enums';
import { requireValue } from './required';
import type { SessionSnapshot } from './session';
import { buildVillagePublicView, layoutVillageSeats } from './village';

function snapshot(count = 12): SessionSnapshot {
  return {
    game: {
      id: 'room',
      phase: GamePhase.NIGHT,
      round: 2,
      status: GameStatus.IN_PROGRESS,
      config: { revealRoleOnDeath: false },
      players: Array.from({ length: count }, (_, seat) => ({
        id: `p${seat}`,
        username: `Guest ${seat}`,
        displayName: null,
        position: seat,
        role: seat === 0 ? Role.WEREWOLF : null,
        team: 'PRIVATE',
        isAlive: true,
        isReady: true,
        isConnected: true,
        characterVariant: seat % 2 ? 'female' : 'male',
        gender: 'PRIVATE',
        statusEffects: [{ data: { secret: true } }],
      })),
    },
    revision: 7,
    phaseRevision: 3,
    announcements: [{ type: 'dawn', message: 'A quiet dawn.', data: { private: true } }],
    votes: {
      isRevealed: false,
      tally: [{ playerId: 'p1', voteCount: 4, voters: ['private-voter'] }],
      myVote: 'p1',
    },
    myRole: Role.WEREWOLF,
    myTeam: 'PRIVATE',
    legalTargetIds: ['p1'],
    werewolfPlayerIds: ['p0'],
    submittedAction: { targetId: 'p1' },
    privateResults: [{ secret: true }],
  } as unknown as SessionSnapshot;
}

describe('restricted public village projection', () => {
  it('projects saved cosmetic gaze without exposing role or gender preference', () => {
    const input = snapshot();
    requireValue(input.game.players[0]).characterGaze = 'left';
    requireValue(input.game.players[0]).characterPose = 'front';
    const view = buildVillagePublicView(input);
    expect(view.players[0]).toMatchObject({
      characterGaze: 'left',
      characterPose: 'front',
      publicRole: null,
    });
    expect(JSON.stringify(view)).not.toMatch(/PRIVATE|gender|myRole/);
    delete requireValue(input.game.players[0]).characterGaze;
    delete requireValue(input.game.players[0]).characterPose;
    expect(
      Object.hasOwn(requireValue(buildVillagePublicView(input).players[0]), 'characterGaze'),
    ).toBe(false);
    expect(
      Object.hasOwn(requireValue(buildVillagePublicView(input).players[0]), 'characterPose'),
    ).toBe(false);
  });
  it.each([Role.VILLAGER, Role.WEREWOLF, Role.SEER, Role.DOCTOR])(
    'redacts living recipient role %s and all private fields',
    (role) => {
      const input = snapshot();
      requireValue(input.game.players[0]).role = role;
      input.myRole = role;
      const view = buildVillagePublicView(input);
      expect(view.players[0]?.publicRole).toBeNull();
      expect(view.publishedTally).toBeNull();
      expect(JSON.stringify(view)).not.toMatch(
        /PRIVATE|private-voter|privateResults|legalTargetIds|werewolfPlayerIds|submittedAction|statusEffects|myRole|myVote|gender/,
      );
      expect(view.announcements).toEqual([{ type: 'dawn', message: 'A quiet dawn.' }]);
    },
  );
  it.each([false, true])('respects public death-role reveal %s', (reveal) => {
    const input = snapshot();
    requireValue(input.game.players[0]).isAlive = false;
    input.game.config.revealRoleOnDeath = reveal;
    expect(buildVillagePublicView(input).players[0]?.publicRole).toBe(
      reveal ? Role.WEREWOLF : null,
    );
  });
  it('releases roles only for completed results and published counts', () => {
    const input = snapshot();
    input.game.status = GameStatus.COMPLETED;
    input.game.phase = GamePhase.GAME_OVER;
    input.votes.isRevealed = true;
    const view = buildVillagePublicView(input);
    expect(view.players[0]?.publicRole).toBe(Role.WEREWOLF);
    expect(view.publishedTally).toEqual([{ playerId: 'p1', voteCount: 4 }]);
    input.game.status = GameStatus.ABANDONED;
    expect(buildVillagePublicView(input).players[0]?.publicRole).toBeNull();
  });
  it('handles an empty lobby and legacy variant without randomness', () => {
    expect(buildVillagePublicView(snapshot(0)).players).toEqual([]);
    const input = snapshot(1);
    delete requireValue(input.game.players[0]).characterVariant;
    expect(buildVillagePublicView(input)).toEqual(buildVillagePublicView(input));
  });
});

describe('seat layout', () => {
  for (const count of [6, 8, 12])
    for (const viewport of [
      { width: 360, height: 800 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      it(`keeps ${count} seats bounded at ${viewport.width} × ${viewport.height}`, () => {
        const players = buildVillagePublicView(snapshot(count)).players;
        const seats = layoutVillageSeats(players, viewport);
        expect(seats).toHaveLength(count);
        expect(new Set(seats.map((seat) => `${seat.x}:${seat.y}`)).size).toBe(count);
        for (const seat of seats) {
          expect(seat.x).toBeGreaterThan(0);
          expect(seat.x).toBeLessThan(1);
          expect(seat.y).toBeGreaterThan(0);
          expect(seat.y).toBeLessThan(1);
        }
        expect(layoutVillageSeats([...players].reverse(), viewport)).toEqual(seats);
        const remaining = players.filter((player) => player.id !== 'p1');
        expect(layoutVillageSeats(remaining, viewport)).toEqual(
          seats.filter((seat) => seat.playerId !== 'p1'),
        );
      });
    }
});
