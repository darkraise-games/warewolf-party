import type { ConfigService } from '@nestjs/config';

import { runtimeMode, validateJwtSecrets } from '../config/runtime-config';

export function jwtSecret(config: ConfigService, purpose: 'access' | 'refresh'): string {
  const name = purpose === 'access' ? 'JWT_SECRET' : 'JWT_REFRESH_SECRET';
  const secret = config.get<string>(name);
  validateJwtSecrets(
    runtimeMode(config.get('NODE_ENV')),
    config.get('JWT_SECRET'),
    config.get('JWT_REFRESH_SECRET'),
  );
  return (
    secret ?? (purpose === 'access' ? 'dev-secret-change-in-production' : 'dev-refresh-secret')
  );
}
