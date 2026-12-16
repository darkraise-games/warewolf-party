import { isIP } from 'node:net';

export type RuntimeMode = 'development' | 'test' | 'production';

export function parseTrustedProxyCidrs(value: unknown): string[] {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string')
    throw new Error('TRUSTED_PROXY_CIDRS must contain explicit IP addresses or CIDR networks.');
  return [
    ...new Set(
      value.split(',').map((part) => {
        const entry = part.trim();
        const pieces = entry.split('/');
        const family = isIP(pieces[0] ?? '');
        const prefix = pieces[1];
        if (
          !family ||
          pieces.length > 2 ||
          (prefix !== undefined &&
            (!/^[1-9]\d*$/.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128)))
        ) {
          throw new Error(
            'TRUSTED_PROXY_CIDRS must contain explicit IP addresses or restricted CIDR networks; booleans, hop counts and unrestricted networks are forbidden.',
          );
        }
        return entry;
      }),
    ),
  ];
}

export function runtimeMode(value: unknown): RuntimeMode {
  if (value === undefined) return 'development';
  if (value === 'development' || value === 'test' || value === 'production') return value;
  throw new Error('NODE_ENV must be development, test or production.');
}

export function validateJwtSecrets(mode: RuntimeMode, access: unknown, refresh: unknown): void {
  if (mode !== 'production') return;
  for (const [name, value] of [
    ['JWT_SECRET', access],
    ['JWT_REFRESH_SECRET', refresh],
  ]) {
    if (
      typeof value !== 'string' ||
      value.trim().length < 32 ||
      /^(dev|test|example|local-docker)/i.test(value.trim())
    )
      throw new Error(
        `${name} must be an independent random secret of at least 32 characters in production, not a development placeholder.`,
      );
  }
  if (access === refresh)
    throw new Error('Access and refresh tokens must use different secrets in production.');
}

export function parseOrigins(value: unknown, mode: RuntimeMode): string[] {
  if (value === undefined && mode !== 'production') return ['http://localhost:17971'];
  if (typeof value !== 'string' || !value.trim())
    throw new Error(
      'CORS_ORIGINS must contain explicit HTTP(S) origins; production requires HTTPS.',
    );
  const origins = value.split(',').map((entry) => {
    const origin = entry.trim();
    try {
      if (!/^https?:\/\/[^/?#\\\s@]+\/?$/i.test(origin) || origin.includes('*')) throw new Error();
      const url = new URL(origin);
      if (url.username || url.password || (mode === 'production' && url.protocol !== 'https:'))
        throw new Error();
      return url.origin;
    } catch {
      throw new Error(
        'CORS_ORIGINS must contain exact HTTP(S) origins without wildcards, credentials, paths, queries or fragments; production requires HTTPS.',
      );
    }
  });
  return [...new Set(origins)];
}

export function originAllowed(origin: unknown, allowed: readonly string[]): boolean {
  return origin === undefined || (typeof origin === 'string' && allowed.includes(origin));
}

export function validateRuntimeConfig(values: Record<string, unknown>): Record<string, unknown> {
  const mode = runtimeMode(values.NODE_ENV);
  validateJwtSecrets(mode, values.JWT_SECRET, values.JWT_REFRESH_SECRET);
  parseTrustedProxyCidrs(values.TRUSTED_PROXY_CIDRS);
  return {
    ...values,
    NODE_ENV: mode,
    CORS_ORIGINS: parseOrigins(values.CORS_ORIGINS, mode).join(','),
  };
}
