import { describe, expect, it, vi } from 'vitest';

import { NarrationPlayer } from './NarrationPlayer';

describe('optional public narration', () => {
  it('requires activation and selection, deduplicates cues and allows explicit replay', async () => {
    const play = vi.fn(async () => undefined), stop = vi.fn();
    const player = new NarrationPlayer({ play, stop });
    const cue = { id: 'room:2:night', clip: 'night' as const, caption: 'Night begins.' };
    await player.update(cue, true);
    expect(play).not.toHaveBeenCalled();
    player.activate(); await player.update(cue, false); expect(play).not.toHaveBeenCalled();
    await player.update(cue, true); await player.update(cue, true);
    expect(play).toHaveBeenCalledTimes(1);
    await player.replay(); expect(play).toHaveBeenCalledTimes(2);
    player.setMuted(true); await player.replay(); expect(play).toHaveBeenCalledTimes(2);
    player.dispose(); expect(stop).toHaveBeenCalled();
  });
  it('stops on pause/background and suppresses stale asynchronous loads', async () => {
    let finish!: () => void;
    const stop = vi.fn(), play = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const player = new NarrationPlayer({ play, stop });
    player.activate();
    const first = player.update({ id: 'room:1', clip: 'opening', caption: 'Check privately.' }, true);
    player.setForeground(false); finish(); await first;
    expect(stop).toHaveBeenCalled();
    await player.update(null, true); expect(play).toHaveBeenCalledTimes(1);
    player.dispose();
  });
  it('keeps failed playback retryable without an automatic retry loop', async () => {
    const play = vi.fn().mockRejectedValueOnce(new Error('Decode failed')).mockResolvedValue(undefined);
    const player = new NarrationPlayer({ play, stop: vi.fn() }); player.activate();
    const cue = { id: 'room:1', clip: 'opening' as const, caption: 'Check privately.' };
    await player.update(cue, true); expect(player.error).toContain('Decode');
    await player.update(cue, true); expect(play).toHaveBeenCalledTimes(1);
    await player.replay(); expect(play).toHaveBeenCalledTimes(2); expect(player.error).toBeNull();
    player.dispose();
  });
});
