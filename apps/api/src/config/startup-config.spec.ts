import type { ConfigModuleOptions } from '@nestjs/config';

describe('application configuration loading', () => {
  it('installs validation on the actual AppModule without reading fixture environment files', () => {
    let options: ConfigModuleOptions | undefined;
    jest.isolateModules(() => {
      const { ConfigModule } = require('@nestjs/config');
      const loaded = jest.spyOn(ConfigModule, 'forRoot').mockImplementation((input) => {
        options = input as ConfigModuleOptions;
        return Promise.resolve({ module: ConfigModule });
      });
      try {
        require('../app.module');
      } finally {
        loaded.mockRestore();
      }
    });
    expect(options?.validate).toEqual(expect.any(Function));
    expect(options?.ignoreEnvFile).toBe(true);
    const validate = options?.validate;
    if (!validate) throw new Error('Configuration validation hook is missing');
    expect(() => validate({ NODE_ENV: 'Production' })).toThrow('NODE_ENV');
    expect(() => validate({ NODE_ENV: 'production' })).toThrow('JWT_SECRET');
  });
});
