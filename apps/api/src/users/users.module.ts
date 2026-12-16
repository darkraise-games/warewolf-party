import { Module } from '@nestjs/common';

import { TravelerController } from './traveler.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController, TravelerController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
