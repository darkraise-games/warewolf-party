import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { originAllowed, parseOrigins, runtimeMode, validateRuntimeConfig } from './runtime-config';

const production = {
  NODE_ENV: 'production',
  JWT_SECRET: 'access-key-for-isolated-fixtures-0123456789',
  JWT_REFRESH_SECRET: 'refresh-key-for-isolated-fixtures-9876543210',
  CORS_ORIGINS: 'https://game.example.com',
};

describe('runtime configuration', () => {
  it.each([
    'true',
    'false',
    '1',
    'loopback',
    '0.0.0.0/0',
    '::/0',
    '127.0.0.1/33',
    '::1/129',
    '192.0.2.1,',
    'https://proxy.example.com',
  ])('rejects unsafe trusted-proxy input: %s', (value) => {
    expect(() => validateRuntimeConfig({ ...production, TRUSTED_PROXY_CIDRS: value })).toThrow(
      'TRUSTED_PROXY_CIDRS',
    );
  });
  it('retains development defaults and independent production inputs', () => {
    expect(validateRuntimeConfig({})).toMatchObject({
      NODE_ENV: 'development',
      CORS_ORIGINS: 'http://localhost:17971',
    });
    expect(validateRuntimeConfig(production)).toEqual(production);
    expect(validateRuntimeConfig({ NODE_ENV: 'test' })).toMatchObject({ NODE_ENV: 'test' });
  });

  it.each(['Production', '', 'staging', null, true])(
    'rejects an unrecognized mode: %s',
    (value) => {
      expect(() => runtimeMode(value)).toThrow('NODE_ENV');
    },
  );

  it.each([
    undefined,
    '',
    'short',
    ' '.repeat(40),
    ' '.repeat(40) + 'short',
    'dev-' + 'a'.repeat(40),
    'test-' + 'b'.repeat(40),
    'example-' + 'c'.repeat(40),
    'local-docker-' + 'd'.repeat(40),
    '  local-docker-' + 'e'.repeat(40),
  ])('rejects unsafe production keys without including their value: %s', (value) => {
    for (const name of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
      try {
        validateRuntimeConfig({ ...production, [name]: value });
        throw new Error('Unsafe key accepted');
      } catch (error) {
        expect((error as Error).message).toContain(name);
        if (value) expect((error as Error).message).not.toContain(value);
      }
    }
  });

  it('rejects identical production keys', () => {
    expect(() =>
      validateRuntimeConfig({ ...production, JWT_REFRESH_SECRET: production.JWT_SECRET }),
    ).toThrow('different');
  });

  it('canonicalizes CSV origins and compares complete serialized origins', () => {
    const origins = parseOrigins(
      ' HTTPS://GAME.EXAMPLE.COM:443/ ,https://game.example.com, https://other.example.com ',
      'production',
    );
    expect(origins).toEqual(['https://game.example.com', 'https://other.example.com']);
    expect(originAllowed(undefined, origins)).toBe(true);
    expect(originAllowed('https://game.example.com', origins)).toBe(true);
    for (const origin of [
      'https://game.example.com.attacker.invalid',
      'http://game.example.com',
      'https://game.example.com:8443',
      'https://game.example.com/',
      'null',
      '',
      ['https://game.example.com'],
    ])
      expect(originAllowed(origin, origins)).toBe(false);
  });

  it.each([
    undefined,
    '',
    ' ',
    '*',
    'null',
    'https://*.example.com',
    'https://user:password@game.example.com',
    'https://game.example.com/path',
    'https://game.example.com/../',
    'https://game.example.com?',
    'https://game.example.com#',
    'ftp://game.example.com',
    'http://game.example.com',
    'https://game.example.com,',
    ',https://game.example.com',
    'https://game. example.com',
    'https://game.example.com:99999',
    'https://@game.example.com',
    'https://game.example.com\\path',
    'https://game.example.com\\',
  ])('rejects invalid production origin input: %s', (value) => {
    expect(() => parseOrigins(value, 'production')).toThrow('CORS_ORIGINS');
  });

  it('permits explicit HTTP development/test origins without accepting malformed lists', () => {
    expect(
      parseOrigins('http://localhost:17971,http://127.0.0.1:8081', 'development'),
    ).toHaveLength(2);
    expect(parseOrigins(undefined, 'test')).toEqual(['http://localhost:17971']);
    expect(() => parseOrigins('', 'test')).toThrow('CORS_ORIGINS');
  });

  it('rejects invalid configuration before any dependency factory or connection hook runs', async () => {
    const factory = jest.fn(() => ({ onModuleInit: jest.fn() }));
    const configuration = ConfigModule.forRoot({
      ignoreEnvFile: true,
      ignoreEnvVars: true,
      validate: (input) =>
        validateRuntimeConfig({ ...input, ...production, JWT_SECRET: undefined }),
    });
    await expect(
      Test.createTestingModule({
        imports: [configuration],
        providers: [{ provide: 'DEPENDENCY', useFactory: factory }],
      }).compile(),
    ).rejects.toThrow('JWT_SECRET');
    expect(factory).not.toHaveBeenCalled();
  });
});
