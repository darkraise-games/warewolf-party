import { createHash } from 'node:crypto';

import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';

import { RedisService } from '../redis/redis.service';

@Injectable()
export class AuthRateGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ ip?: string }>();
    const clientKey = createHash('sha256')
      .update(request.ip ?? 'unknown')
      .digest('hex');
    const count = Number(
      await this.redis.execute((client) =>
        client.eval(
          "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 600) end; return n",
          1,
          `auth:attempts:${clientKey}`,
        ),
      ),
    );
    if (count > 30)
      throw new HttpException('Too many sign-in attempts. Try again in ten minutes.', 429);
    return true;
  }
}
