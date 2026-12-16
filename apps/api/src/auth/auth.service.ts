import { createHash, randomUUID } from 'node:crypto';

import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthTokens } from '@warewolf-party/shared';
import * as bcrypt from 'bcrypt';

import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

import { jwtSecret } from './jwt-secret';

type RefreshClaims = { sub: string; purpose: 'refresh'; exp: number };
function isRefreshClaims(payload: unknown): payload is RefreshClaims {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const claims = payload as Record<string, unknown>;
  return (
    claims.purpose === 'refresh' &&
    typeof claims.sub === 'string' &&
    !!claims.sub.trim() &&
    typeof claims.exp === 'number' &&
    Number.isFinite(claims.exp * 1000) &&
    claims.exp * 1000 > Date.now()
  );
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  async createGuest(displayName: string): Promise<AuthTokens> {
    const name = displayName.trim();
    if (name.length < 2 || name.length > 30 || /[\u0000-\u001f]/.test(name)) {
      throw new BadRequestException('Choose a name between 2 and 30 characters.');
    }
    const identity = randomUUID();
    const user = await this.prisma.user.create({
      data: {
        username: `guest-${identity}`,
        email: `${identity}@guest.invalid`,
        passwordHash: '!guest',
        displayName: name,
        settings: { guest: true },
      },
    });
    return this.generateTokens(user.id);
  }

  async register(username: string, email: string, password: string): Promise<AuthTokens> {
    // Check existing user
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
    });

    if (existing) {
      throw new ConflictException(
        existing.email === email ? 'Email already registered' : 'Username already taken',
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await this.prisma.user.create({
      data: {
        username,
        email,
        passwordHash,
        stats: {
          gamesPlayed: 0,
          gamesWon: 0,
          winRate: 0,
          favoriteRole: null,
          totalKills: 0,
          totalSaves: 0,
          longestStreak: 0,
        },
        settings: {
          language: 'en',
          volume: 80,
          textSize: 'medium',
          colorblindMode: false,
          notifications: true,
          soundEnabled: true,
        },
      },
    });

    return this.generateTokens(user.id);
  }

  async login(email: string, password: string): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || user.passwordHash === '!guest') {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.generateTokens(user.id);
  }

  async refreshToken(refreshToken: string): Promise<AuthTokens> {
    let payload;
    try {
      if (!isRefreshClaims(this.jwtService.decode(refreshToken)))
        throw new UnauthorizedException('Invalid refresh token');
      payload = this.jwtService.verify(refreshToken, {
        secret: jwtSecret(this.configService, 'refresh'),
        algorithms: ['HS256'],
      });
    } catch (error) {
      if (
        error instanceof SyntaxError ||
        (error instanceof Error &&
          ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name))
      ) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      throw error;
    }
    if (!isRefreshClaims(payload)) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    const digest = createHash('sha256').update(refreshToken).digest('hex');
    const consumed = await this.redisService.execute((client) =>
      client.set(
        `auth:used-refresh:${digest}`,
        '1',
        'EX',
        Math.max(1, Math.ceil(payload.exp - Date.now() / 1000)),
        'NX',
      ),
    );
    if (!consumed) throw new UnauthorizedException('Token has already been used');
    return this.generateTokens(payload.sub);
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        displayName: true,
        avatar: true,
        stats: true,
        settings: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return user;
  }

  private async generateTokens(userId: string): Promise<AuthTokens> {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { sub: userId, purpose: 'access', jti: randomUUID() },
        {
          secret: jwtSecret(this.configService, 'access'),
          algorithm: 'HS256',
          expiresIn: '1h',
        },
      ),
      this.jwtService.signAsync(
        { sub: userId, purpose: 'refresh', jti: randomUUID() },
        {
          secret: jwtSecret(this.configService, 'refresh'),
          algorithm: 'HS256',
          expiresIn: '7d',
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
      expiresIn: 3600,
    };
  }
}
