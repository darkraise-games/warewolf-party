import { readFileSync } from 'node:fs';

import { requireValue, readMatchMode, CreateMatchSchema } from '@warewolf-party/shared';
import { expect, it } from 'vitest';

import { restoreMatchAuthority } from './MatchAuthority';
import { readMatchSave } from './MatchSave';
import { QuickHuntSession } from './QuickHuntSession';

it('routes frozen unwrapped Classic saves without reassignment or mutation', () => {
  const fixtures = JSON.parse(readFileSync(new URL('./__tests__/fixtures/pre-expansion-sessions.json', import.meta.url), 'utf8'));
  for (const saved of Object.values(fixtures)) {
    const copy = JSON.stringify(saved), authority = restoreMatchAuthority(saved, () => { throw new Error('No gameplay draw during restore'); });
    expect(authority.mode).toBe('classic'); expect(JSON.stringify(saved)).toBe(copy);
    if (authority.mode !== 'classic') throw new Error('Expected Classic');
    const state = authority.session.exportState(); expect(state.game).toEqual((saved as { game: unknown }).game);
    expect(readMatchSave(authority.save()).mode).toBe('classic');
    expect(() => authority.dispatch(state.game.hostId, { mode: 'quick-hunt' }, state.lastNow)).toThrow(/another/);
  }
});
it('rejects unknown and cross-mode envelopes and incompatible creation options', () => {
  const session = new QuickHuntSession({ id: 'hunt', code: 'HUNT01', host: { id: 'host', name: 'Host' }, maxPlayers: 3, now: 0 }, () => 0.5), saved = session.exportState();
  expect(restoreMatchAuthority({ version: 1, mode: 'quick-hunt', state: saved }, () => 0.5).mode).toBe('quick-hunt');
  expect(() => readMatchSave({ version: 1, mode: 'classic', state: saved })).toThrow();
  expect(() => readMatchSave({ version: 1, mode: 'quick-hunt', state: { game: {} } })).toThrow();
  expect(() => readMatchMode({ mode: 'future' })).toThrow();
  expect(readMatchMode({ game: {} })).toBe('classic');
  for (const extra of [{ practice: true }, { deckPreset: 'classic' }, { roles: [] }, { nightDuration: 60 }, { maxPlayers: 6 }, { matchMode: 'future' }]) expect(CreateMatchSchema.safeParse({ matchMode: 'quick-hunt', maxPlayers: 3, ...extra }).success).toBe(false);
  expect(CreateMatchSchema.parse({}).matchMode).not.toBe('quick-hunt');
  expect(requireValue(session.snapshot('host').match.players[0]).id).toBe('host');
});
