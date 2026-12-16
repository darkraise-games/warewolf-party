import { createHmac, randomBytes } from 'node:crypto';

import { Controller, Get, Module, Request, UseGuards, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtStrategy } from '../auth/jwt.strategy';

import { configureNetworking } from './http';
import { validateRuntimeConfig } from './runtime-config';

const allowedOrigin = 'https://game.example.com';
const settings = validateRuntimeConfig({
  NODE_ENV: 'production',
  JWT_SECRET: randomBytes(48).toString('hex'),
  JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
  CORS_ORIGINS: allowedOrigin,
});
const config = { get: (key: string) => settings[key] };
const jwt = new JwtService();
let protectedReads = 0;

@Controller('review')
class ReviewController {
  @Get() read() {
    return { ok: true };
  }

  @Get('protected')
  @UseGuards(JwtAuthGuard)
  readProtected(@Request() request: { user: { id: string } }) {
    protectedReads++;
    return { id: request.user.id };
  }
}

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  controllers: [ReviewController],
  providers: [
    JwtStrategy,
    JwtAuthGuard,
    { provide: ConfigService, useValue: config },
    { provide: JwtService, useValue: jwt },
  ],
})
class ReviewModule {}

describe('account HTTP access and CORS', () => {
  let app: INestApplication;
  let base: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    protectedReads = 0;
    app = await NestFactory.create(ReviewModule, { logger: false });
    configureNetworking(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  });

  afterEach(async () => {
    await app.close();
  });

  const token = (purpose = 'access', expiresIn = 3600) =>
    jwt.sign(
      { sub: 'fixture-user', purpose },
      { secret: settings.JWT_SECRET as string, algorithm: 'HS256', expiresIn },
    );

  function rawToken(payload: string, key = settings.JWT_SECRET as string, algorithm = 'HS256') {
    const header = Buffer.from(JSON.stringify({ alg: algorithm, typ: 'JWT' })).toString(
      'base64url',
    );
    const content = `${header}.${Buffer.from(payload).toString('base64url')}`;
    return `${content}.${createHmac(algorithm === 'HS512' ? 'sha512' : 'sha256', key)
      .update(content)
      .digest('base64url')}`;
  }

  async function httpStatus(access: string) {
    const response = await fetch(`${base}/review/protected`, {
      headers: { Authorization: `Bearer ${access}` },
      signal: AbortSignal.timeout(2000),
    });
    await response.text();
    return response.status;
  }

  it('shares exact HTTP CORS headers while native requests without Origin still work', async () => {
    for (const origin of [allowedOrigin, 'https://unapproved.invalid', undefined]) {
      const response = await fetch(`${base}/review`, {
        headers: origin ? { Origin: origin } : {},
        signal: AbortSignal.timeout(2000),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('access-control-allow-origin')).toBe(
        origin === allowedOrigin ? allowedOrigin : null,
      );
      await response.text();
    }
    const response = await fetch(`${base}/review`, {
      method: 'OPTIONS',
      headers: { Origin: allowedOrigin, 'Access-Control-Request-Method': 'GET' },
      signal: AbortSignal.timeout(2000),
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
  }, 10000);

  it.each([
    ['expired', 'access', -1],
    ['refresh', 'refresh', 3600],
  ] as const)('rejects %s credentials', async (_label, purpose, expiry) => {
    expect(await httpStatus(token(purpose, expiry))).toBe(401);
    expect(protectedReads).toBe(0);
  });

  it.each([
    ['missing expiry', '{"sub":"fixture-user","purpose":"access"}'],
    ['overflow seconds', '{"sub":"fixture-user","purpose":"access","exp":1e309}'],
    ['overflow milliseconds', '{"sub":"fixture-user","purpose":"access","exp":1e308}'],
    ['null payload', 'null'],
    ['scalar payload', '"invalid"'],
    ['array payload', '[]'],
    ['undecodable payload', '{'],
    ['missing subject', '{"purpose":"access","exp":9999999999}'],
    ['empty subject', '{"sub":"","purpose":"access","exp":9999999999}'],
    ['wrong purpose', '{"sub":"fixture-user","purpose":"refresh","exp":9999999999}'],
    ['string expiry', '{"sub":"fixture-user","purpose":"access","exp":"9999999999"}'],
    ['null expiry', '{"sub":"fixture-user","purpose":"access","exp":null}'],
  ])(
    'rejects %s consistently without protected controller access',
    async (_label, payload) => {
      const access = rawToken(payload);
      const http = await httpStatus(access);
      expect({ http, protectedReads }).toEqual({
        http: 401,
        protectedReads: 0,
      });
    },
    10000,
  );

  it.each(['wrong key', 'disallowed algorithm', 'future not-before'])(
    'still verifies %s after structural decoding',
    async (kind) => {
      const payload = JSON.stringify({
        sub: 'fixture-user',
        purpose: 'access',
        exp: Math.floor(Date.now() / 1000) + 3600,
        ...(kind === 'future not-before' && { nbf: Math.floor(Date.now() / 1000) + 1800 }),
      });
      const access = rawToken(
        payload,
        kind === 'wrong key' ? randomBytes(48).toString('hex') : (settings.JWT_SECRET as string),
        kind === 'disallowed algorithm' ? 'HS512' : 'HS256',
      );
      expect(await httpStatus(access)).toBe(401);
      expect(protectedReads).toBe(0);
    },
    10000,
  );

  it('admits normal access tokens through the HTTP guard', async () => {
    const access = token();
    const response = await fetch(`${base}/review/protected`, {
      headers: { Authorization: `Bearer ${access}` },
      signal: AbortSignal.timeout(2000),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 'fixture-user' });
    expect(protectedReads).toBe(1);
  }, 10000);

  it('does not disguise an unexpected decoder failure as an authentication rejection', async () => {
    const decoding = jest.spyOn(jwt, 'decode').mockImplementation(() => {
      throw new Error('Fixture decoder failure');
    });
    try {
      expect(await httpStatus(token())).toBe(500);
      expect(protectedReads).toBe(0);
    } finally {
      decoding.mockRestore();
    }
  }, 10000);
});
