import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { originAllowed, parseOrigins, parseTrustedProxyCidrs, runtimeMode } from './runtime-config';

function corsOptions(origins: readonly string[]) {
  return {
    origin: (origin: string | undefined, done: (error: Error | null, allowed?: boolean) => void) =>
      done(null, originAllowed(origin, origins)),
    credentials: true,
  };
}

export function configureNetworking(app: INestApplication): void {
  const config = app.get(ConfigService);
  const trusted = parseTrustedProxyCidrs(config.get('TRUSTED_PROXY_CIDRS'));
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', trusted.length ? trusted : false);
  const origins = parseOrigins(config.get('CORS_ORIGINS'), runtimeMode(config.get('NODE_ENV')));
  app.enableCors(corsOptions(origins));
}
