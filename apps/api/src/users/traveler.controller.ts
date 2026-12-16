import { createHmac } from 'node:crypto';

import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Put,
  Post,
  ServiceUnavailableException,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import { isWolfNature, MAX_DECK_SEATS, Role } from '@warewolf-party/shared';
import { z } from 'zod';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

type Caller = { user: { id: string } };
const count = z.number().int().min(0).max(10_000_000);
const label = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\u0000-\u001f\u007f]+$/);
const outfit = z.number().int().min(0).max(5);
const accessory = z.number().int().min(0).max(3);
const skin = z.number().int().min(0).max(11);
const look = z.number().int().min(-1).max(95);
const favorite = z.object({ skin, look, outfit, accessory }).strict();
const progress = z
  .object({
    name: label.max(14),
    skin,
    look: look.optional(),
    outfit: outfit.optional(),
    accessory: accessory.optional(),
    favorites: z.array(favorite.nullable()).max(3).optional(),
    won: count,
    played: count,
    chapter: z.number().int().min(0).max(30),
    stars: z.array(z.number().int().min(1).max(3)).max(30).optional(),
    firelight: z
      .object({
        voices: z.array(z.enum(['', 'recorded', 'sealed'])).length(5),
        ending: z.enum(['', 'witness', 'ashes', 'hunt', 'dawn']),
      })
      .strict()
      .optional(),
    mastery: z.record(label, count).refine((value) => Object.keys(value).length <= 64),
    seals: z.array(label).max(6),
    awards: z.array(label).max(32),
  })
  .strict()
  .refine(
    (value) =>
      value.won <= value.played &&
      (value.stars ? value.stars.length === value.chapter : value.chapter <= 6) &&
      new Set(value.seals).size === value.seals.length &&
      value.seals.length <= value.chapter &&
      (!value.firelight ||
        (value.firelight.voices.every((choice, i) => !choice || value.chapter >= (i + 1) * 5) &&
          (!value.firelight.ending || value.chapter === 30) &&
          (value.firelight.ending !== 'dawn' ||
            value.firelight.voices.every((choice) => choice === 'recorded')))),
  );
const upload = z.object({ revision: count, profile: progress }).strict();
const stored = upload.extend({ savedAt: z.string().datetime() });

// The four Godot clue roles occupy village seats in the shared engine.
const card = z.union([
  z.nativeEnum(Role),
  z.enum(['BELLKEEPER', 'MEDIUM', 'CARTOGRAPHER', 'ARCHIVIST']),
]);
const gameSet = z
  .object({
    name: label.max(32),
    roles: z
      .array(card)
      .min(6)
      .max(MAX_DECK_SEATS)
      .refine((roles) => {
        const wolves = roles.filter((id) => isWolfNature(id as Role)).length;
        const unique = roles.filter((id) => id !== Role.WEREWOLF && id !== Role.VILLAGER);
        return wolves > 0 && 2 * wolves < roles.length && new Set(unique).size === unique.length;
      }),
    turnSeconds: z.union([
      z.literal(15),
      z.literal(30),
      z.literal(45),
      z.literal(60),
      z.literal(90),
      z.literal(120),
      z.literal(180),
      z.literal(300),
    ]),
    difficulty: z.number().int().min(0).max(2),
    explore: z.boolean(),
  })
  .strict();
const library = z
  .object({
    revision: count,
    sets: z
      .array(gameSet)
      .max(30)
      .refine(
        (sets) => new Set(sets.map((entry) => entry.name.toLowerCase())).size === sets.length,
      ),
  })
  .strict();

function readSets(settings: Prisma.JsonValue) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) || !settings.villageSets)
    return { revision: 0, sets: [] };
  return library.parse(settings.villageSets);
}

function readSave(settings: Prisma.JsonValue) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) || !settings.villageSave)
    return { revision: 0, profile: null, savedAt: null };
  return stored.parse(settings.villageSave);
}

// This is a private, casual save. Never use client-reported totals to award
// rankings or update the game service's authoritative statistics.
@ApiTags('traveler')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('traveler')
export class TravelerController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async get(@Request() caller: Caller) {
    const user = await this.prisma.user.findUnique({
      where: { id: caller.user.id },
      select: { settings: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return readSave(user.settings);
  }

  @Get('sets')
  @Header('Cache-Control', 'no-store')
  async getSets(@Request() caller: Caller) {
    const user = await this.prisma.user.findUnique({
      where: { id: caller.user.id },
      select: { settings: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return readSets(user.settings);
  }

  @Put('sets')
  @Header('Cache-Control', 'no-store')
  async putSets(@Request() caller: Caller, @Body() body: unknown) {
    const parsed = library.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid game sets.');
    const id = caller.user.id;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id }, select: { settings: true } });
      if (!user) throw new NotFoundException('User not found');
      const { sets, revision } = parsed.data;
      if (readSets(user.settings).revision !== revision)
        throw new ConflictException('Refresh your game sets before saving.');
      const villageSets = { sets, revision: revision + 1 };
      await tx.user.update({
        where: { id },
        data: { settings: { ...(user.settings as Prisma.JsonObject), villageSets } },
        select: { id: true },
      });
      return villageSets;
    });
  }

  @Post('ranked')
  @Header('Cache-Control', 'no-store')
  async ranked(@Request() caller: Caller, @Body() body: unknown) {
    const key = process.env.VILLAGE_RANK_KEY;
    if (!key || key.length < 32) throw new ServiceUnavailableException('Ranked play is disabled.');
    const parsed = z
      .object({ challenge: z.string().regex(/^[a-f0-9]{32}$/) })
      .strict()
      .safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid match request.');
    const user = await this.prisma.user.findUnique({
      where: { id: caller.user.id },
      select: { username: true },
    });
    if (!user) throw new NotFoundException('User not found');
    const id = createHmac('sha256', key)
      .update('player:' + caller.user.id)
      .digest('hex');
    const payload = Buffer.from(
      JSON.stringify({
        id,
        name: user.username,
        challenge: parsed.data.challenge,
        until: Date.now() + 60000,
      }),
    ).toString('base64url');
    return { pass: payload + '.' + createHmac('sha256', key).update(payload).digest('base64url') };
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  async put(@Request() caller: Caller, @Body() body: unknown) {
    const parsed = upload.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid traveler progress.');
    const id = caller.user.id;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id }, select: { settings: true } });
      if (!user) throw new NotFoundException('User not found');
      const { revision, profile } = parsed.data;
      if (readSave(user.settings).revision !== revision)
        throw new ConflictException(
          'Another device saved progress. Refresh and compare before saving.',
        );
      const villageSave = { profile, revision: revision + 1, savedAt: new Date().toISOString() };
      await tx.user.update({
        where: { id },
        data: { settings: { ...(user.settings as Prisma.JsonObject), villageSave } },
        select: { id: true },
      });
      return villageSave;
    });
  }
}
