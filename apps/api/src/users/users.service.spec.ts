import { NotFoundException } from '@nestjs/common';
import { createCharacterLook } from '@warewolf-party/shared';

import type { PrismaService } from '../prisma/prisma.service';

import { UsersService } from './users.service';

it('locks the profile before reading and merging preset settings in one transaction', async () => {
  const events: string[] = [],
    legacy = createCharacterLook();
  const tx = {
    $queryRaw: jest.fn(async () => {
      events.push('lock');
      return [{ id: 'me' }];
    }),
    user: {
      findUnique: jest.fn(async () => {
        events.push('read');
        return { settings: { language: 'en', volume: 30, characterLook: legacy } };
      }),
      update: jest.fn(async () => {
        events.push('write');
        return {};
      }),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  };
  const service = new UsersService(prisma as unknown as PrismaService);
  const characterPreset = {
    presetId: 'matriarch',
    style: 'anime',
    skin: 'festival',
    personality: 'reserved',
  } as const;
  await service.updateProfile('me', { settings: { characterPreset } });
  expect(events).toEqual(['lock', 'read', 'write']);
  expect(tx.user.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: { settings: { language: 'en', volume: 30, characterLook: legacy, characterPreset } },
    }),
  );
  expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 10000 });
});
it('rejects a missing profile before any write', async () => {
  const tx = {
    $queryRaw: jest.fn(async () => []),
    user: { findUnique: jest.fn(async () => null), update: jest.fn() },
  };
  const service = new UsersService({
    $transaction: async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  } as unknown as PrismaService);
  await expect(
    service.updateProfile('missing', { settings: { volume: 50 } }),
  ).rejects.toBeInstanceOf(NotFoundException);
  expect(tx.user.update).not.toHaveBeenCalled();
});
