import { Controller, Get, Patch, Param, Body, UseGuards, Request, ForbiddenException, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UpdateProfileSchema } from '@warewolf-party/shared';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { UsersService } from './users.service';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get user public profile' })
  async getUser(@Param('id') id: string) {
    return this.usersService.getById(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update user profile' })
  async updateUser(
    @Param('id') id: string,
    @Body() body: unknown,
    @Request() req: { user: { id: string } },
  ) {
    if (req.user.id !== id) {
      throw new ForbiddenException('Cannot update another user\'s profile');
    }
    const data = UpdateProfileSchema.safeParse(body);
    if (!data.success) throw new BadRequestException('Invalid profile settings');
    return this.usersService.updateProfile(id, data.data);
  }
}
