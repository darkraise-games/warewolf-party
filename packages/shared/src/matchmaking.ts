import { z } from 'zod';

const neededPlayers = z.number().int().min(1).max(12);
export const PublicQueueStatusSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('disabled'), neededPlayers }).strict(),
  z.object({ state: z.literal('idle'), neededPlayers }).strict(),
  z.object({ state: z.literal('expired'), neededPlayers }).strict(),
  z.object({ state: z.literal('waiting'), neededPlayers,
    waitingPlayers: z.number().int().nonnegative().optional(),
    expiresAt: z.number().int().nonnegative().optional(),
  }).strict(),
  z.object({ state: z.literal('assigned'), neededPlayers, gameId: z.string().uuid() }).strict(),
]);

export type PublicQueueStatus = z.infer<typeof PublicQueueStatusSchema>;
