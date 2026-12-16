import { Team } from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { resolvePairFinding, resolveSeerFinding } from '../SessionInvestigations';

describe('authority investigation shielding', () => {
  const village = { id: 'a', team: Team.VILLAGE },
    wolf = { id: 'b', team: Team.WEREWOLF };
  it.each([village, wolf])(
    'returns no Seer faction information for a shielded $team target',
    (target) => {
      expect(resolveSeerFinding(target, new Set([target.id]))).toBeNull();
      expect(resolveSeerFinding(target, new Set())).toBe(target.team);
    },
  );
  it.each(['a', 'b'])('returns the same generic pair outcome when %s is shielded', (id) => {
    expect(resolvePairFinding([village, wolf], new Set([id]))).toBe('unavailable');
    expect(resolvePairFinding([village, { id: 'b', team: Team.VILLAGE }], new Set([id]))).toBe(
      'unavailable',
    );
  });
  it('retains ordinary pair findings without shields', () => {
    expect(resolvePairFinding([village, wolf], new Set())).toBe('different');
    expect(resolvePairFinding([village, { id: 'b', team: Team.VILLAGE }], new Set())).toBe('same');
  });
});
