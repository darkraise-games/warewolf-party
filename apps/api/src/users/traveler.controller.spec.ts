import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service';

import { TravelerController } from './traveler.controller';

const caller = { user: { id: 'me' } };
const profile = {
  name: 'Aster',
  skin: 2,
  played: 3,
  won: 1,
  chapter: 1,
  mastery: { Seer: 1 },
  awards: ['First light'],
  seals: ['The broken bell'],
};
function setup() {
  const account = { settings: { volume: 50 } };
  const tx = {
    $queryRaw: jest.fn(),
    user: {
      findUnique: jest.fn(async () => account),
      update: jest.fn(async ({ data }) => Object.assign(account, data)),
    },
  };
  const controller = new TravelerController({
    ...tx,
    $transaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as PrismaService);
  return { controller, tx, account };
}

it('preserves preferences and reads only the authenticated traveler', async () => {
  const { controller, tx, account } = setup();
  expect(await controller.get(caller)).toEqual({ revision: 0, profile: null, savedAt: null });
  const saved = await controller.put(caller, { revision: 0, profile });
  expect(saved.revision).toBe(1);
  expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
    tx.user.update.mock.invocationCallOrder[0] ?? 0,
  );
  expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'me' } }));
  expect(account.settings.volume).toBe(50);
  expect(await controller.get(caller)).toEqual(saved);
  await expect(controller.put(caller, { revision: 0, profile })).rejects.toThrow(ConflictException);
  expect(tx.user.update).toHaveBeenCalledTimes(1);
});

it('saves thirty completed pages and rejects inconsistent star records', async () => {
  const { controller } = setup();
  const full = { ...profile, chapter: 30, stars: Array(30).fill(3), won: 30, played: 31 };
  const result = await controller.put(caller, { revision: 0, profile: full });
  expect(result.profile.stars).toEqual(full.stars);
  for (const stars of [[1], Array(30).fill(4), Array(30).fill(0), Array(30).fill(1.5)])
    await expect(
      controller.put(caller, { revision: 1, profile: { ...full, stars } }),
    ).rejects.toThrow(BadRequestException);
});

it('syncs witness choices and verifies the final page against campaign progress', async () => {
  const { controller } = setup();
  const voices = Array(5).fill('recorded');
  const full = {
    ...profile,
    chapter: 30,
    stars: Array(30).fill(1),
    firelight: { voices, ending: 'dawn' },
  };
  const saved = await controller.put(caller, { revision: 0, profile: full });
  expect(saved.profile.firelight).toEqual(full.firelight);
  for (const [chapter, choices, ending] of [
    [4, ['recorded', '', '', '', ''], ''],
    [30, ['recorded'], 'witness'],
    [30, ['lie', '', '', '', ''], ''],
    [29, voices, 'hunt'],
    [30, ['sealed', ...voices.slice(1)], 'dawn'],
  ] as const) {
    const bad = {
      ...full,
      chapter,
      stars: Array(chapter).fill(1),
      firelight: { voices: choices, ending },
    };
    await expect(controller.put(caller, { revision: 1, profile: bad })).rejects.toThrow(
      BadRequestException,
    );
  }
});

it('rejects extra private fields, impossible counts and invalid appearances', async () => {
  const { controller, tx } = setup();
  for (const bad of [{ address: 'host' }, { won: 4 }, { skin: 12 }, { chapter: -1 }, { notes: {} }])
    await expect(
      controller.put(caller, { revision: 0, profile: { ...profile, ...bad } }),
    ).rejects.toThrow(BadRequestException);
  expect(tx.user.update).not.toHaveBeenCalled();
});

it('does not write a save when the account is gone', async () => {
  const { controller, tx } = setup();
  tx.user.findUnique.mockResolvedValue(null as never);
  await expect(controller.get(caller)).rejects.toThrow(NotFoundException);
  await expect(controller.put(caller, { revision: 0, profile })).rejects.toThrow(NotFoundException);
  expect(tx.user.update).not.toHaveBeenCalled();
});
it('issues a short-lived ranked pass bound to this connection without private save data', async () => {
  const previous = process.env.VILLAGE_RANK_KEY;
  try {
    const { controller, account } = setup();
    Object.assign(account, { username: 'Aster' });
    const challenge = '1'.repeat(32);
    delete process.env.VILLAGE_RANK_KEY;
    await expect(controller.ranked(caller, { challenge })).rejects.toThrow('disabled');
    process.env.VILLAGE_RANK_KEY = 'test-only'.repeat(5);
    await expect(controller.ranked(caller, { challenge: 'wrong' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const { pass } = await controller.ranked(caller, { challenge });
    const [body, signature] = pass.split('.');
    expect(signature).toHaveLength(43);
    const claims = JSON.parse(Buffer.from(body ?? '', 'base64url').toString()) as Record<
      string,
      unknown
    >;
    expect(claims).toEqual({
      name: 'Aster',
      challenge,
      id: expect.stringMatching(/^[a-f0-9]{64}$/),
      until: expect.any(Number),
    });
    expect(claims.until).toBeGreaterThan(Date.now());
  } finally {
    if (previous === undefined) delete process.env.VILLAGE_RANK_KEY;
    else process.env.VILLAGE_RANK_KEY = previous;
  }
});

it('saves independent wardrobe selections and rejects missing palette entries', async () => {
  const { controller } = setup();
  const appearance = { skin: 11, look: 95, outfit: 5, accessory: 3 };
  const next = { ...profile, ...appearance, favorites: [null, appearance] };
  for (const invalid of [
    { outfit: 6 },
    { accessory: -1 },
    { favorites: [null, null, null, null] },
    { favorites: [{ ...appearance, accessory: 4 }] },
    { favorites: [{ ...appearance, address: 'local' }] },
  ]) {
    await expect(
      controller.put(caller, { revision: 0, profile: { ...next, ...invalid } }),
    ).rejects.toBeInstanceOf(BadRequestException);
  }
  await expect(
    controller.put(caller, { revision: 0, profile: { ...next, look: 96 } }),
  ).rejects.toBeInstanceOf(BadRequestException);
  await controller.put(caller, { revision: 0, profile: next });
  expect((await controller.get(caller)).profile).toEqual(next);
});

const party = {
  name: 'Moonlight',
  roles: ['WOLF_CUB', 'BELLKEEPER', 'MEDIUM', 'VILLAGER', 'VILLAGER', 'SEER'],
  difficulty: 2,
  turnSeconds: 45,
  explore: true,
};

it('keeps private game sets independent of progress and rejects stale edits', async () => {
  const { controller, tx, account } = setup();
  expect(await controller.getSets(caller)).toEqual({ revision: 0, sets: [] });
  expect(tx.user.findUnique).toHaveBeenCalledWith({
    where: { id: 'me' },
    select: { settings: true },
  });
  const saved = await controller.putSets(caller, { revision: 0, sets: [party] });
  expect(saved).toEqual({ revision: 1, sets: [party] });
  expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
    tx.user.update.mock.invocationCallOrder[0] ?? 0,
  );
  expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'me' } }));
  const progress = await controller.put(caller, { revision: 0, profile });
  expect(await controller.getSets(caller)).toEqual(saved);
  await expect(controller.putSets(caller, { revision: 0, sets: [] })).rejects.toThrow(
    ConflictException,
  );
  await controller.putSets(caller, { revision: 1, sets: [{ ...party, explore: false }] });
  expect(await controller.putSets(caller, { revision: 2, sets: [] })).toEqual({
    revision: 3,
    sets: [],
  });
  expect(await controller.get(caller)).toEqual(progress);
  expect(account.settings.volume).toBe(50);
});

it('rejects incompatible sets, duplicate names, and impossible compositions', async () => {
  const { controller, tx } = setup();
  for (const sets of [
    [party, { ...party, name: ' moonLIGHT ' }],
    Array.from({ length: 31 }, (_, i) => ({ ...party, name: String(i) })),
    ...[
      { name: ' ' },
      { turnSeconds: 16 },
      { difficulty: 3 },
      { explore: 'yes' },
      { username: 'other' },
      { roles: party.roles.slice(0, 5) },
      { roles: [...party.roles, 'MEDIUM'] },
      { roles: [...party.roles, 'SCOUT'] },
      { roles: [...party.roles, 'SEER'] },
      { roles: Array(6).fill('VILLAGER') },
      { roles: [...party.roles, ...Array(11).fill('VILLAGER')] },
      { roles: [...party.roles.slice(0, 4), 'WHITE_WEREWOLF', 'WEREWOLF'] },
    ].map((bad) => [{ ...party, ...bad }]),
  ]) {
    await expect(controller.putSets(caller, { revision: 0, sets })).rejects.toThrow(
      BadRequestException,
    );
  }
  expect(tx.user.update).not.toHaveBeenCalled();
});
