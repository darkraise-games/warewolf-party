import { Controller, Get, Module, Request, UseGuards, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type Redis from 'ioredis';

import { AuthRateGuard } from '../auth/auth-rate.guard';
import { RedisService } from '../redis/redis.service';

import { configureNetworking } from './http';

const counters = new Map<string, number>();
const settings: Record<string, unknown> = { NODE_ENV: 'test' };
const config = { get: (key: string) => settings[key] };
const redis = new RedisService({
  disconnect() {},
  eval: async (_script: string, _keys: number, key: string) => {
    const count = (counters.get(key) ?? 0) + 1;
    counters.set(key, count);
    return count;
  },
} as unknown as Redis);

@Controller('quota')
class QuotaController {
  @Get() @UseGuards(AuthRateGuard) read(@Request() request: { ip: string; ips: string[] }) {
    return { ip: request.ip, ips: request.ips };
  }
}
@Module({
  controllers: [QuotaController],
  providers: [
    AuthRateGuard,
    { provide: RedisService, useValue: redis },
    { provide: ConfigService, useValue: config },
  ],
})
class QuotaModule {}

describe('configured proxy sign-in quotas through real HTTP', () => {
  let app: INestApplication;
  afterEach(async () => {
    await app?.close();
  });
  it.each([
    [undefined, '192.0.2.1', '192.0.2.2', 429],
    ['192.0.2.0/24', '192.0.2.1', '192.0.2.2', 429],
    ['127.0.0.1/32', '192.0.2.1', '192.0.2.2', 200],
    ['127.0.0.1/32', '198.51.100.1, 192.0.2.5', '198.51.100.2, 192.0.2.5', 429],
  ])(
    'trust=%s retains the nearest untrusted client quota',
    async (trust, first, second, expected) => {
      counters.clear();
      settings.TRUSTED_PROXY_CIDRS = trust;
      app = await NestFactory.create(QuotaModule, { logger: false });
      configureNetworking(app);
      await app.listen(0, '127.0.0.1');
      const origin = `http://127.0.0.1:${app.getHttpServer().address().port}/quota`;
      const request = async (forwarded: string) => {
        const response = await fetch(origin, {
          headers: { 'X-Forwarded-For': forwarded },
          signal: AbortSignal.timeout(2000),
        });
        await response.json();
        return response.status;
      };
      for (let attempt = 0; attempt < 30; attempt++) expect(await request(first)).toBe(200);
      expect(await request(second)).toBe(expected);
      expect(await request(first)).toBe(429);
    },
  );
});
