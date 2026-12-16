import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createCharacterLook } from '@warewolf-party/shared';

import { UsersController } from './users.controller';
import type { UsersService } from './users.service';

describe('private profile preference update', () => {
  const updateProfile = jest.fn();
  const controller = new UsersController({ updateProfile } as unknown as UsersService);
  beforeEach(() => updateProfile.mockReset());
  it('accepts validated complete presets and rejects unknown identifiers', async () => {
    const characterPreset = {
      presetId: 'innkeeper',
      style: 'anime',
      skin: 'festival',
      personality: 'cheerful',
    };
    await controller.updateUser('me', { settings: { characterPreset } }, { user: { id: 'me' } });
    expect(updateProfile).toHaveBeenCalledWith('me', { settings: { characterPreset } });
    await expect(
      controller.updateUser(
        'me',
        { settings: { characterPreset: { presetId: 'missing', style: 'game' } } },
        { user: { id: 'me' } },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it('validates and passes character looks to private preference persistence', async () => {
    const characterLook = {
      ...createCharacterLook(),
      style: 'anime' as const,
      faceShape: 'long' as const,
    };
    await controller.updateUser('me', { settings: { characterLook } }, { user: { id: 'me' } });
    expect(updateProfile).toHaveBeenCalledWith('me', { settings: { characterLook } });
    updateProfile.mockClear();
    await expect(
      controller.updateUser(
        'me',
        { settings: { characterLook: { ...characterLook, shoes: 'invalid' } } },
        { user: { id: 'me' } },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(updateProfile).not.toHaveBeenCalled();
  });
  it('forbids editing another profile', async () => {
    await expect(
      controller.updateUser('other', { settings: { gender: 'male' } }, { user: { id: 'me' } }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(updateProfile).not.toHaveBeenCalled();
  });
  it('rejects invalid gender with a bad request', async () => {
    await expect(
      controller.updateUser('me', { settings: { gender: 'unknown' } }, { user: { id: 'me' } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(updateProfile).not.toHaveBeenCalled();
  });
  it('passes a validated private preference to persistence', async () => {
    await controller.updateUser(
      'me',
      { settings: { gender: 'prefer-not-to-say' } },
      { user: { id: 'me' } },
    );
    expect(updateProfile).toHaveBeenCalledWith('me', { settings: { gender: 'prefer-not-to-say' } });
  });
});
