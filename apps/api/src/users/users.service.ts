import { Injectable, NotFoundException } from '@nestjs/common';
import type { UpdateProfileInput } from '@warewolf-party/shared';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        stats: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateProfile(id: string, data: UpdateProfileInput) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
        const user = await tx.user.findUnique({ where: { id } });

        if (!user) {
          throw new NotFoundException('User not found');
        }

        return tx.user.update({
          where: { id },
          data: {
            ...(data.displayName !== undefined && { displayName: data.displayName }),
            ...(data.avatar !== undefined && { avatar: data.avatar }),
            ...(data.settings !== undefined && {
              settings: { ...(user.settings as Record<string, unknown>), ...data.settings },
            }),
          },
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
            settings: true,
            updatedAt: true,
          },
        });
      },
      { timeout: 10000 },
    );
  }
}
