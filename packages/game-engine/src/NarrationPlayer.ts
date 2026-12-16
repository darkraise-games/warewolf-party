import type { PublicCue } from '@warewolf-party/shared';

export interface NarrationOutput {
  play(clip: PublicCue['clip'], volume: number): Promise<void>;
  stop(): void;
}

export class NarrationPlayer {
  private activated = false;
  private muted = false;
  private foreground = true;
  private selected = false;
  private disposed = false;
  private cue: PublicCue | null = null;
  private seen = new Set<string>();
  private volume = 0.7;
  private generation = 0;
  error: string | null = null;

  constructor(private readonly output: NarrationOutput) {}
  activate() { if (!this.disposed) this.activated = true; }
  setVolume(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Volume must be between zero and one');
    this.volume = value;
  }
  setMuted(value: boolean) { this.muted = value; if (value) this.stop(); }
  setForeground(value: boolean) { this.foreground = value; if (!value) this.stop(); }
  private eligible() { return !this.disposed && this.activated && !this.muted && this.foreground && this.selected && this.cue !== null; }
  private stop() { this.generation++; this.output.stop(); }
  async update(cue: PublicCue | null, selected: boolean) {
    if (this.disposed) return;
    if (cue?.id !== this.cue?.id || !selected || !cue) this.stop();
    this.cue = cue; this.selected = selected;
    if (!cue || !this.eligible() || this.seen.has(cue.id)) return;
    this.seen.add(cue.id);
    if (this.seen.size > 256) this.seen.delete(this.seen.values().next().value as string);
    await this.play();
  }
  async replay() { if (this.eligible()) { this.stop(); await this.play(); } }
  private async play() {
    if (!this.cue) return;
    const generation = this.generation;
    this.error = null;
    try { await this.output.play(this.cue.clip, this.volume); }
    catch (error) { if (generation === this.generation && !this.disposed) this.error = error instanceof Error ? error.message : 'Audio unavailable. Read the caption.'; }
  }
  dispose() { if (this.disposed) return; this.disposed = true; this.stop(); this.cue = null; this.seen.clear(); }
}
