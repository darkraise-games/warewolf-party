import { UnauthorizedException } from '@nestjs/common';

import { accessTokenClaims, isClaimObject } from './access-token-claims';

const now = 1_000_000;
const valid = { sub: 'fixture-user', purpose: 'access', exp: 1060 };

describe('verified access-token claims', () => {
  it('extracts identity and finite expiration without changing extra claims', () => {
    const payload = Object.freeze({ ...valid, iat: 1000, jti: 'fixture-token', extra: true });
    expect(accessTokenClaims(payload, now)).toEqual({
      subject: 'fixture-user',
      expiresAt: 1_060_000,
    });
    expect(payload).toMatchObject({ jti: 'fixture-token', extra: true });
  });

  it('accepts fractional NumericDate seconds', () => {
    expect(accessTokenClaims({ ...valid, exp: 1000.5 }, now).expiresAt).toBe(1_000_500);
  });

  it.each([undefined, null, [], 'payload', 1, true])(
    'rejects malformed claim shape: %s',
    (payload) => {
      expect(isClaimObject(payload)).toBe(false);
      expect(() => accessTokenClaims(payload, now)).toThrow(UnauthorizedException);
    },
  );

  it.each([undefined, null, '', 1, false])('rejects invalid subject: %s', (sub) => {
    expect(() => accessTokenClaims({ ...valid, sub }, now)).toThrow('Invalid access token');
  });

  it.each([undefined, null, 'refresh', 'Access', true])(
    'rejects invalid purpose: %s',
    (purpose) => {
      expect(() => accessTokenClaims({ ...valid, purpose }, now)).toThrow(UnauthorizedException);
    },
  );

  it.each([undefined, null, '1060', true, NaN, Infinity, -Infinity, 1e308, 999.999, 1000, -1])(
    'rejects missing, invalid or nonfuture expiry: %s',
    (exp) => {
      expect(() => accessTokenClaims({ ...valid, exp }, now)).toThrow(UnauthorizedException);
    },
  );

  it('permits a finite expiry strictly after the exact millisecond boundary', () => {
    expect(accessTokenClaims({ ...valid, exp: 1001 }, 1_000_999)).toMatchObject({
      expiresAt: 1_001_000,
    });
    expect(() => accessTokenClaims({ ...valid, exp: 1001 }, 1_001_000)).toThrow(
      UnauthorizedException,
    );
  });
});
