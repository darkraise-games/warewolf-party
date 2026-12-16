import { Controller, Post, Get, Body, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { LoginSchema, RegisterSchema } from '@warewolf-party/shared';
import { z } from 'zod';

import { AuthRateGuard } from './auth-rate.guard';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException(result.error.issues.map((issue) => issue.message));
  return result.data;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('guest')
  @UseGuards(AuthRateGuard)
  @ApiOperation({ summary: 'Join as a guest with a display name' })
  async guest(@Body() body: unknown) {
    const data = parseBody(z.object({ displayName: z.string().trim().min(2).max(30) }).strict(), body);
    return this.authService.createGuest(data.displayName);
  }

  @Post('register')
  @UseGuards(AuthRateGuard)
  @ApiOperation({ summary: 'Register a new user' })
  async register(@Body() body: unknown) {
    const data = parseBody(RegisterSchema, body);
    return this.authService.register(data.username, data.email, data.password);
  }

  @Post('login')
  @UseGuards(AuthRateGuard)
  @ApiOperation({ summary: 'Login with email and password' })
  async login(@Body() body: unknown) {
    const data = parseBody(LoginSchema, body);
    return this.authService.login(data.email, data.password);
  }

  @Post('refresh')
  @UseGuards(AuthRateGuard)
  @ApiOperation({ summary: 'Refresh access token' })
  async refresh(@Body() body: unknown) {
    const data = parseBody(z.object({ refreshToken: z.string().min(1).max(4096) }).strict(), body);
    return this.authService.refreshToken(data.refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile' })
  async me(@Request() req: { user: { id: string } }) {
    return this.authService.getMe(req.user.id);
  }
}
