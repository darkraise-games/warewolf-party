import { QuickHuntSavedSchema, readMatchMode } from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';

export type MatchSavedState = { version: 1; mode: 'classic'; state: SessionSavedState } | { version: 1; mode: 'quick-hunt'; state: ReturnType<typeof QuickHuntSavedSchema.parse> };
export function readMatchSave(value: unknown): MatchSavedState {
  if (!value || typeof value !== 'object') throw new Error('Saved match must be an object');
  if ('game' in value && !('mode' in value)) return { version: 1, mode: 'classic', state: value as SessionSavedState };
  const mode = readMatchMode(value);
  if (!('version' in value) || value.version !== 1 || !('state' in value) || Object.keys(value).some(key => !['version', 'mode', 'state'].includes(key))) throw new Error('Unsupported saved-match envelope');
  if (mode === 'quick-hunt') return { version: 1, mode, state: QuickHuntSavedSchema.parse(value.state) };
  if (!value.state || typeof value.state !== 'object' || !('game' in value.state) || 'mode' in value.state) throw new Error('Classic envelope contains another mode');
  return { version: 1, mode, state: value.state as SessionSavedState };
}
