import { createServer, type Socket } from 'node:net';

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { requireValue } from '@warewolf-party/shared';
import type Redis from 'ioredis';

import { RedisModule } from './redis.module';

it('routes Redis connection errors through the application logger', async () => {
  const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const providers = Reflect.getMetadata('providers', RedisModule) as Array<{
    useFactory?: (config: ConfigService) => Promise<Redis>;
  }>;
  const redis = await requireValue(requireValue(providers[0]).useFactory)(new ConfigService());
  const failure = new Error('Connection closed before Redis became ready');
  try {
    expect(() => redis.emit('error', failure)).not.toThrow();
    expect(logged).toHaveBeenCalledWith('Redis connection error', failure.stack);
  } finally {
    redis.disconnect();
    logged.mockRestore();
  }
});

it('bounds a command while the cache connection never becomes ready', async () => {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const providers = Reflect.getMetadata('providers', RedisModule) as Array<{
    useFactory?: (config: ConfigService) => Promise<Redis>;
  }>;
  const redis = await requireValue(requireValue(providers[0]).useFactory)(
    new ConfigService({
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: (server.address() as { port: number }).port,
    }),
  );
  redis.on('error', () => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const outcome = await Promise.race([
      redis.get('auth:attempts:fixture').then(
        () => 'allowed',
        () => 'unavailable',
      ),
      new Promise<string>((resolve) => {
        timer = setTimeout(() => resolve('deadline exceeded'), 2600);
      }),
    ]);
    expect(outcome).toBe('unavailable');
  } finally {
    clearTimeout(timer);
    redis.disconnect();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 5000);
