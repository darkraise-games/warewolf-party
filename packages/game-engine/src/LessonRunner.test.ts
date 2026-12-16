import { GamePhase, Role, Team, requireValue } from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { LessonRunner } from './LessonRunner';

describe('offline deterministic lessons', () => {
  it('requires discreet reveal before acknowledgement and resets the exact checkpoint', () => {
    const runner = new LessonRunner('discreet-reveal');
    const initial = runner.snapshot();
    expect(initial.revealed).toBe(false); expect(initial.complete).toBe(false);
    expect(runner.submit({ type: 'acknowledge' }).accepted).toBe(false);
    expect(runner.snapshot().step).toBe(0);
    expect(runner.submit({ type: 'reveal' }).accepted).toBe(true);
    expect(runner.submit({ type: 'acknowledge' }).accepted).toBe(true);
    expect(runner.snapshot().complete).toBe(true);
    runner.resetCheckpoint(); expect(runner.snapshot()).toEqual(initial);
    runner.dispose(); expect(() => runner.submit({ type: 'reveal' })).toThrow(/closed/i);
  });
  it('validates real targets, requires receipt acknowledgement and exposes only the actor finding', () => {
    const runner = new LessonRunner('seer-finding'); runner.submit({ type: 'reveal' });
    const actor = requireValue(runner.snapshot().session.myPlayer);
    const before = runner.snapshot().session.revision;
    expect(runner.submit({ type: 'choose-target', targetId: actor.id }).accepted).toBe(false);
    expect(runner.snapshot().session.revision).toBe(before);
    const target = requireValue(runner.snapshot().session.legalTargetIds[0]);
    expect(runner.submit({ type: 'choose-target', targetId: target }).accepted).toBe(true);
    expect(runner.snapshot().receipt?.ok).toBe(true);
    expect(runner.submit({ type: 'wait' }).accepted).toBe(false);
    runner.submit({ type: 'acknowledge' }); runner.submit({ type: 'wait' });
    const view = runner.snapshot(); expect(view.session.myRole).toBe(Role.SEER);
    expect(view.session.privateResults.length).toBeGreaterThan(0);
    expect(view.session.game.phase).toBe(GamePhase.DAY_DISCUSSION);
    runner.submit({ type: 'acknowledge' }); expect(runner.snapshot().complete).toBe(true);
    runner.resetCheckpoint(); expect(runner.snapshot().session.privateResults).toEqual([]);
    runner.dispose();
  });
  it('accepts abstention through actual Classic validation', () => {
    const runner = new LessonRunner('village-vote'); runner.submit({ type: 'reveal' });
    expect(runner.snapshot().session.game.phase).toBe(GamePhase.DAY_VOTING);
    expect(runner.submit({ type: 'vote', targetId: 'unknown-player' }).accepted).toBe(false);
    expect(runner.submit({ type: 'vote', targetId: null }).accepted).toBe(true);
    runner.submit({ type: 'acknowledge' }); expect(runner.snapshot().complete).toBe(true);
    runner.dispose();
  });
  it('demonstrates equal-number wolf victory from lawful choices and deadline advancement', () => {
    const runner = new LessonRunner('wolf-parity'); runner.submit({ type: 'reveal' });
    const view = runner.snapshot(); expect(view.session.myTeam).toBe(Team.WEREWOLF);
    const target = requireValue(view.session.game.players.find(player => player.isAlive && player.id !== requireValue(view.session.myPlayer).id && !view.session.werewolfPlayerIds.includes(player.id)));
    expect(runner.submit({ type: 'vote', targetId: target.id }).accepted).toBe(true);
    runner.submit({ type: 'acknowledge' }); runner.submit({ type: 'wait' });
    const result = runner.snapshot(); expect(result.session.winResult?.winningTeam).toBe(Team.WEREWOLF);
    expect(result.session.alivePlayerIds).toHaveLength(4);
    runner.submit({ type: 'acknowledge' }); expect(runner.snapshot().complete).toBe(true);
    runner.dispose();
  });
});
