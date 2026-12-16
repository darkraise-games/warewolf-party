import {
  DeckPresetSchema,
  GameStatus,
  deckMinimumSeats,
  requireValue,
} from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { chooseBotCommand } from '../BotPolicy';
import { GameSession } from '../GameSession';
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const cases = DeckPresetSchema.options.flatMap((preset) =>
  [6, 7, 8, 9, 10, 11, 12]
    .filter((seats) => seats >= deckMinimumSeats(preset))
    .flatMap((seats) => [37, 491].map((seed) => ({ preset, seats, seed }))),
);
it.each(cases)(
  'completes $preset at $seats seats with seed $seed through restored permitted bot decisions',
  ({ preset, seats, seed }) => {
    const rng = random(seed);
    let session = new GameSession(
      {
        id: 'simulation',
        code: 'ABCDEF',
        host: { id: 'host', username: 'Learner' },
        now: 0,
        config: { deckPreset: preset, maxPlayers: seats, practice: true },
      },
      rng,
      rng,
    );
    for (let index = 1; index < seats; index++)
      session.addBot({ id: `bot-${index}`, username: `Bot ${index}` }, 0);
    expect(
      session.dispatch(
        'host',
        { type: 'ready', ready: true, commandId: 'ready', matchId: 'simulation', phaseRevision: 0 },
        0,
      ).ok,
    ).toBe(true);
    expect(
      session.dispatch(
        'host',
        { type: 'start', commandId: 'start', matchId: 'simulation', phaseRevision: 0 },
        0,
      ).ok,
    ).toBe(true);
    const assignments = session.exportState().initialAssignments;
    for (
      let phase = 0;
      phase < 400 && session.exportState().game.status === GameStatus.IN_PROGRESS;
      phase++
    ) {
      const now = session.exportState().lastNow;
      expect(session.runBots(now).every((result) => result.ok)).toBe(true);
      for (let decision = 0; decision < 2; decision++) {
        const view = session.snapshotFor('host', now);
        requireValue(view.myPlayer).isBot = true;
        const command = chooseBotCommand(view, rng);
        if (!command) break;
        expect(session.dispatch('host', command, now).ok).toBe(true);
      }
      if (phase % 3 === 0) session = GameSession.restore(session.exportState(), rng, rng);
      if (session.exportState().deadlineAt !== null)
        session.tick(requireValue(session.exportState().deadlineAt));
    }
    expect(session.exportState().game.status).toBe(GameStatus.COMPLETED);
    expect(session.exportState().initialAssignments).toEqual(assignments);
    expect(() => GameSession.restore(session.exportState(), rng, rng)).not.toThrow();
    const page = session.timelineFor('host', null, 10);
    expect(JSON.stringify(page).length).toBeLessThan(18000);
  },
);
