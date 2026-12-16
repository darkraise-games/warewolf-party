import { UnauthorizedException } from '@nestjs/common';

export function isClaimObject(payload: unknown): payload is Record<string, unknown> {
  return typeof payload === 'object' && payload !== null && !Array.isArray(payload);
}

export function accessTokenClaims(
  payload: unknown,
  now = Date.now(),
): { subject: string; expiresAt: number } {
  if (
    !isClaimObject(payload) ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.purpose !== 'access' ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp)
  )
    throw new UnauthorizedException('Invalid access token');
  const expiresAt = payload.exp * 1000;
  if (!Number.isFinite(expiresAt) || expiresAt <= now)
    throw new UnauthorizedException('Invalid access token');
  return { subject: payload.sub, expiresAt };
}
