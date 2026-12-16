import { z } from 'zod';

export const MatchModeSchema = z.enum(['classic', 'quick-hunt']);
export type MatchMode = z.infer<typeof MatchModeSchema>;
export function readMatchMode(value: unknown): MatchMode {
  if (!value || typeof value !== 'object') throw new Error('Saved match must be an object');
  return MatchModeSchema.parse('mode' in value ? value.mode : 'classic');
}
