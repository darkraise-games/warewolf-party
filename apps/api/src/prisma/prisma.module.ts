import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { PrismaUnavailableFilter } from './prisma-unavailable.filter';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, { provide: APP_FILTER, useClass: PrismaUnavailableFilter }],
  exports: [PrismaService],
})
export class PrismaModule {}
