import { sessionCommandSchema, type SessionIdentity, type PublicPresentationState } from '@warewolf-party/shared';

import { GameSession } from './GameSession';
import { readMatchSave, type MatchSavedState } from './MatchSave';
import { QuickHuntSession } from './QuickHuntSession';

export class ClassicMatchAuthority {
  readonly mode = 'classic' as const;
  constructor(readonly session: GameSession) {}
  admit(identity: SessionIdentity, now: number) { return this.session.admit(identity, now); }
  dispatch(actor: string, command: unknown, now: number) {
    if (command && typeof command === 'object' && 'mode' in command && command.mode !== 'classic') throw new Error('Command belongs to another match mode');
    return this.session.dispatch(actor, sessionCommandSchema.parse(command), now);
  }
  tick(now: number) { return this.session.tick(now); }
  snapshot(actor: string, now: number) { return this.session.snapshotFor(actor, now); }
  publicPresentation(previous?: PublicPresentationState, speaker?: 'host' | 'display' | 'none') { return this.session.publicPresentation(previous, speaker); }
  save(): MatchSavedState { return { version: 1, mode: 'classic', state: this.session.exportState() }; }
}
export class QuickHuntMatchAuthority {
  readonly mode = 'quick-hunt' as const;
  constructor(readonly session: QuickHuntSession) {}
  admit(identity: { id: string; name: string; isBot?: boolean }, now: number) { return this.session.admit(identity, now); }
  dispatch(actor: string, command: unknown, now: number) { return this.session.dispatch(actor, command, now); }
  tick(now: number) { return this.session.tick(now); }
  snapshot(actor: string) { return this.session.snapshot(actor); }
  publicPresentation(previous?: PublicPresentationState, speaker?: 'host' | 'display' | 'none') { return this.session.publicPresentation(previous, speaker); }
  save(): MatchSavedState { return { version: 1, mode: 'quick-hunt', state: this.session.exportState() }; }
}
export type MatchAuthority = ClassicMatchAuthority | QuickHuntMatchAuthority;
export function restoreMatchAuthority(saved: unknown, random: () => number): MatchAuthority {
  const envelope = readMatchSave(saved);
  return envelope.mode === 'classic' ? new ClassicMatchAuthority(GameSession.restore(envelope.state, random, random)) : new QuickHuntMatchAuthority(QuickHuntSession.restore(envelope.state, random));
}
