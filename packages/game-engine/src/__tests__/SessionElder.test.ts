import { describe, expect, it } from 'vitest';

import { resolvePackDamage } from '../SessionElder';

describe('ordinary pack damage ordering', () => {
  it('incoming protection preserves an Elder life', () => {
    expect(
      resolvePackDamage({
        attackedId: 'elder',
        blockedIds: new Set(['elder']),
        healed: false,
        elderId: 'elder',
      }),
    ).toEqual({ victimId: null, elderLifeUsed: false });
  });
  it('healing preserves life while an unprevented attack spends it', () => {
    const damage = { attackedId: 'elder', blockedIds: new Set<string>(), elderId: 'elder' };
    expect(resolvePackDamage({ ...damage, healed: true })).toEqual({
      victimId: null,
      elderLifeUsed: false,
    });
    expect(resolvePackDamage({ ...damage, healed: false })).toEqual({
      victimId: null,
      elderLifeUsed: true,
    });
    expect(resolvePackDamage({ ...damage, healed: false, elderId: null })).toEqual({
      victimId: 'elder',
      elderLifeUsed: false,
    });
  });
  it('a different protected player or extra life does not absorb an ordinary victim', () => {
    expect(
      resolvePackDamage({
        attackedId: 'villager',
        blockedIds: new Set(['elder']),
        healed: false,
        elderId: 'elder',
      }),
    ).toEqual({ victimId: 'villager', elderLifeUsed: false });
    expect(
      resolvePackDamage({
        attackedId: null,
        blockedIds: new Set(),
        healed: false,
        elderId: 'elder',
      }),
    ).toEqual({ victimId: null, elderLifeUsed: false });
  });
});
