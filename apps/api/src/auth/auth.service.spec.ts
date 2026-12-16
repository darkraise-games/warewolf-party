import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type Redis from 'ioredis';

import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

import { AuthService } from './auth.service';
import { jwtSecret } from './jwt-secret';

const runtimeConfig = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as ConfigService;

describe('guest entry and token boundaries', () => {
  const user = { id: 'user-1' };
  const prisma = { user: { create: jest.fn(), findUnique: jest.fn() } };
  const redisClient = { set: jest.fn() };
  const redis = new RedisService(redisClient as unknown as Redis);
  const set = jest.spyOn(redis, 'set');
  const jwt = { signAsync: jest.fn(), verify: jest.fn(), decode: jest.fn() };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    jwt as unknown as JwtService,
    new ConfigService({ NODE_ENV: 'test' }),
    redis as unknown as RedisService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.create.mockResolvedValue(user);
    prisma.user.findUnique.mockResolvedValue(user);
    jwt.signAsync.mockImplementation(async (payload: { purpose: string }) => payload.purpose);
    jwt.verify.mockReturnValue({
      sub: user.id,
      purpose: 'refresh',
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    jwt.decode.mockReturnValue({
      sub: user.id,
      purpose: 'refresh',
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    redisClient.set.mockResolvedValue('OK');
  });

  it('creates a named guest without a reusable password or email dependency', async () => {
    await expect(service.createGuest('  Night Owl  ')).resolves.toMatchObject({
      accessToken: 'access',
    });
    const { data } = prisma.user.create.mock.calls[0][0];
    expect(data.displayName).toBe('Night Owl');
    expect(data.username).toMatch(/^guest-/);
    expect(data.email).toMatch(/@guest\.invalid$/);
    expect(data.passwordHash).toBe('!guest');
    expect(set).not.toHaveBeenCalled();
  });

  it.each(['', 'a', 'x'.repeat(31)])('rejects an invalid guest name: %s', async (name) => {
    await expect(service.createGuest(name)).rejects.toThrow();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('allows only one refresh when the same token races', async () => {
    redisClient.set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);
    const results = await Promise.allSettled([
      service.refreshToken('token'),
      service.refreshToken('token'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(redisClient.set.mock.calls[0][0]).toMatch(/^auth:used-refresh:[a-f0-9]{64}$/);
    expect(redisClient.set.mock.calls[0].slice(-1)).toEqual(['NX']);
  });

  it('rejects an access token at the refresh endpoint', async () => {
    jwt.verify.mockReturnValue({ sub: user.id, purpose: 'access' });
    await expect(service.refreshToken('token')).rejects.toThrow('Invalid refresh token');
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('returns a service failure when the refresh replay store is unavailable', async () => {
    redisClient.set.mockRejectedValueOnce(new Error('Redis connection closed'));
    await expect(service.refreshToken('token')).rejects.toMatchObject({ status: 503 });
  });

  it('does not disguise database failure as an invalid refresh token', async () => {
    prisma.user.findUnique.mockRejectedValueOnce(new Error('Database unavailable'));
    await expect(service.refreshToken('token')).rejects.toThrow('Database unavailable');
  });

  it.each([
    ['JsonWebTokenError', 401],
    ['TokenExpiredError', 401],
    ['NotBeforeError', 401],
    ['Error', undefined],
  ])('classifies only expected verifier failure %s', async (name, status) => {
    const error = new Error('Verifier failure');
    error.name = name;
    jwt.verify.mockImplementationOnce(() => {
      throw error;
    });
    if (status) await expect(service.refreshToken('token')).rejects.toMatchObject({ status });
    else await expect(service.refreshToken('token')).rejects.toBe(error);
  });

  it('screens signed-null refresh payloads before verifier dereference', async () => {
    jwt.decode.mockReturnValueOnce(null);
    await expect(service.refreshToken('token')).rejects.toMatchObject({ status: 401 });
  });

  it.each([null, {}, { sub: 'user-1', purpose: 'refresh', exp: Infinity }])(
    'rejects malformed refresh claims without consuming replay state',
    async (payload) => {
      jwt.verify.mockReturnValueOnce(payload);
      await expect(service.refreshToken('token')).rejects.toMatchObject({ status: 401 });
    },
  );

  it('requires independent non-development production secrets', () => {
    const config = (values: Record<string, string>) =>
      ({ get: (key: string) => values[key] }) as ConfigService;
    expect(() => jwtSecret(config({ NODE_ENV: 'production' }), 'access')).toThrow();
    expect(() =>
      jwtSecret(
        config({
          NODE_ENV: 'production',
          JWT_SECRET: 'x'.repeat(40),
          JWT_REFRESH_SECRET: 'x'.repeat(40),
        }),
        'refresh',
      ),
    ).toThrow();
    expect(
      jwtSecret(
        config({
          NODE_ENV: 'production',
          JWT_SECRET: 'a'.repeat(40),
          JWT_REFRESH_SECRET: 'b'.repeat(40),
        }),
        'access',
      ),
    ).toBe('a'.repeat(40));
  });

  it.each(['access', 'refresh'] as const)(
    'rejects published local development %s keys in production',
    (purpose) => {
      const values = {
        NODE_ENV: 'production',
        JWT_SECRET: 'local-docker-access-secret-for-development-only',
        JWT_REFRESH_SECRET: 'local-docker-refresh-secret-for-development-only',
      };
      expect(() => jwtSecret(runtimeConfig(values), purpose)).toThrow();
    },
  );

  it('rejects whitespace-only production keys without exposing the value', () => {
    const values = {
      NODE_ENV: 'production',
      JWT_SECRET: ' '.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
    };
    expect(() => jwtSecret(runtimeConfig(values), 'access')).toThrow('JWT_SECRET');
  });

  it('rejects an unknown runtime mode instead of using development keys', () => {
    expect(() => jwtSecret(runtimeConfig({ NODE_ENV: 'Production' }), 'access')).toThrow(
      'NODE_ENV',
    );
  });
});
