import type { ExecutionContext } from '@nestjs/common';
import type Redis from 'ioredis';

import { RedisService } from '../redis/redis.service';

import { AuthRateGuard } from './auth-rate.guard';

describe('sign-in quota availability', () => {
  const evalCommand = jest.fn();
  const guard = new AuthRateGuard(new RedisService({ eval: evalCommand } as unknown as Redis));
  const context = {
    switchToHttp: () => ({ getRequest: () => ({ ip: '192.0.2.1' }) }),
  } as ExecutionContext;

  it('fails closed with a service status when the quota store fails', async () => {
    evalCommand.mockRejectedValueOnce(new Error('Connection lost'));
    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 503 });
  });

  it.each([
    [30, true],
    [31, false],
  ])('retains the quota boundary at %s attempts', async (count, allowed) => {
    evalCommand.mockResolvedValueOnce(count);
    if (allowed) await expect(guard.canActivate(context)).resolves.toBe(true);
    else await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 429 });
  });
});
