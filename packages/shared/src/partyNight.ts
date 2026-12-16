import { z } from 'zod';

import { DeckDefinitionSchema } from './deckDefinition';
import { Team, TieBreakRule } from './enums';
import { requireValue } from './required';

const id = z.string().min(1).max(128), revision = z.number().int().positive().safe();
const ClassicNightRecipeSchema = z.object({ id, mode: z.literal('classic'), deck: DeckDefinitionSchema,
  settings: z.object({ nightDuration: z.number().int().min(30).max(300), dayDiscussionDuration: z.number().int().min(60).max(600), dayVotingDuration: z.number().int().min(30).max(300), tieBreakRule: z.nativeEnum(TieBreakRule), revealRoleOnDeath: z.boolean() }).strict(),
}).strict();
const QuickNightRecipeSchema = z.object({ id, mode: z.literal('quick-hunt'), deck: z.object({ name: z.literal('Quick Hunt'), seats: z.number().int().min(3).max(5) }).strict(),
  settings: z.object({ nightDuration: z.literal(30), dayDiscussionDuration: z.literal(120), dayVotingDuration: z.literal(30) }).strict(),
}).strict();
export const NightRecipeSchema = z.discriminatedUnion('mode', [ClassicNightRecipeSchema, QuickNightRecipeSchema]);
export type NightRecipe = z.infer<typeof NightRecipeSchema>;
export const NightResultSchema = z.object({ matchId: id, mode: z.enum(['classic', 'quick-hunt']), finishedAt: z.number().int().nonnegative().safe(), rounds: z.number().int().nonnegative(), winningTeam: z.nativeEnum(Team), reason: z.string().min(1).max(2000), players: z.array(z.object({ id, name: z.string().max(128), isBot: z.boolean() }).strict()).max(12) }).strict();
export type NightResult = z.infer<typeof NightResultSchema>;
export const PartyNightSchema = z.object({ version: z.literal(1), id, epoch: revision, facilitatorId: id, transport: z.enum(['online', 'nearby']), revision,
  status: z.enum(['open', 'ended']), currentMatchId: id, queue: z.array(NightRecipeSchema).max(10), results: z.array(NightResultSchema).max(20),
  facilitatorProposal: z.object({ targetId: id, accepted: z.boolean() }).strict().nullable(),
}).strict().superRefine((night, context) => {
  for (const [values, label] of [[night.queue.map(recipe => recipe.id), 'queue recipe'], [night.results.map(result => result.matchId), 'result match']] as const)
    if (new Set(values).size !== values.length) context.addIssue({ code: z.ZodIssueCode.custom, message: `Repeated ${label}` });
});
export type PartyNight = z.infer<typeof PartyNightSchema>;
const envelope = { version: z.literal(1), requestId: id, nightId: id, expectedRevision: revision };
export const NightRequestSchema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('queue'), queue: z.array(NightRecipeSchema).max(10) }).strict(),
  z.object({ ...envelope, type: z.literal('advance'), omitBotIds: z.array(id).max(12).refine(values => new Set(values).size === values.length, 'Repeated bot seat').optional() }).strict(),
  z.object({ ...envelope, type: z.literal('end') }).strict(),
  z.object({ ...envelope, type: z.literal('propose-facilitator'), targetId: id }).strict(),
  z.object({ ...envelope, type: z.literal('respond-facilitator'), accept: z.boolean() }).strict(),
]);
export type NightRequest = z.infer<typeof NightRequestSchema>;
const receiptSchema = z.object({ actorId: id, requestId: id, payloadHash: z.string().regex(/^[a-f0-9]{64}$/), appliedRevision: revision, nextMatchId: id.nullable() }).strict();
export const NightAuthorityRecordSchema = z.object({ version: z.literal(1), night: PartyNightSchema, receipts: z.array(receiptSchema).max(128) }).strict().refine(record => new Set(record.receipts.map(receipt => JSON.stringify([receipt.actorId, receipt.requestId]))).size === record.receipts.length, 'Repeated night receipt');
export type NightAuthorityRecord = z.infer<typeof NightAuthorityRecordSchema>;
export function createPartyNight(input: { id: string; facilitatorId: string; transport: PartyNight['transport']; currentMatchId: string; queue: NightRecipe[] }): PartyNight {
  return PartyNightSchema.parse({ ...input, version: 1, epoch: 1, revision: 1, status: 'open', results: [], facilitatorProposal: null });
}
export function appendNightResult(input: PartyNight, raw: NightResult): PartyNight {
  const night = PartyNightSchema.parse(input), result = NightResultSchema.parse(raw);
  const existing = night.results.find(item => item.matchId === result.matchId);
  if (existing) return night;
  if (result.matchId !== night.currentMatchId) throw new Error('Result belongs to another current match');
  if (night.results.length >= 20) throw new Error('This night has twenty results. Start another night.');
  return PartyNightSchema.parse({ ...night, results: [...night.results, result], revision: night.revision + 1 });
}
export function inspectNightRequest(input: NightAuthorityRecord, raw: NightRequest, actor: string, payloadHash: string, betweenMatches: boolean) {
  const record = NightAuthorityRecordSchema.parse(input), request = NightRequestSchema.parse(raw);
  if (request.nightId !== record.night.id) throw new Error('Request belongs to another night');
  const previous = record.receipts.find(receipt => receipt.actorId === actor && receipt.requestId === request.requestId);
  if (previous) { if (previous.payloadHash !== payloadHash) throw new Error('Request identity was reused with a different payload'); return previous; }
  if (!/^[a-f0-9]{64}$/.test(payloadHash)) throw new Error('Invalid night payload hash');
  if (record.night.status !== 'open') throw new Error('This night has ended');
  if (record.night.revision !== request.expectedRevision) throw new Error('Night changed. Refresh before retrying with a new request.');
  if (!betweenMatches) throw new Error('Night changes are allowed only between matches');
  if (request.type === 'respond-facilitator' ? record.night.facilitatorProposal?.targetId !== actor : record.night.facilitatorId !== actor) throw new Error('Only the current facilitator or proposed recipient can make this change');
  if (record.receipts.length >= (request.type === 'end' ? 128 : 127)) throw new Error('Night retry storage is full. End this night and start another.');
  if (request.type === 'advance' && (!record.night.queue.length || record.night.results.length >= 20)) throw new Error('Queue is empty or the night has twenty results. Add a recipe or start another night.');
  if (request.type === 'advance' && !record.night.results.some(result => result.matchId === record.night.currentMatchId)) throw new Error('Finish the current match before advancing the night');
  if (request.type === 'advance' && record.night.facilitatorProposal && !record.night.facilitatorProposal.accepted) throw new Error('The proposed facilitator must accept or decline first');
  return null;
}
export function applyNightRequest(input: NightAuthorityRecord, raw: NightRequest, actor: string, payloadHash: string, context: { betweenMatches: boolean; nextMatchId?: string }) {
  const record = NightAuthorityRecordSchema.parse(input), request = NightRequestSchema.parse(raw);
  const duplicate = inspectNightRequest(record, request, actor, payloadHash, context.betweenMatches);
  if (duplicate) return { record, duplicate: true, receipt: duplicate };
  let night = record.night;
  switch (request.type) {
    case 'queue': night = { ...night, queue: request.queue }; break;
    case 'end': night = { ...night, status: 'ended', facilitatorProposal: null }; break;
    case 'propose-facilitator': night = { ...night, facilitatorProposal: { targetId: request.targetId, accepted: false } }; break;
    case 'respond-facilitator': night = { ...night, facilitatorProposal: request.accept ? { targetId: actor, accepted: true } : null }; break;
    case 'advance':
      if (night.facilitatorProposal && !night.facilitatorProposal.accepted) throw new Error('The proposed facilitator must accept or decline first');
      night = { ...night, currentMatchId: requireValue(context.nextMatchId), queue: night.queue.slice(1), facilitatorId: night.facilitatorProposal?.targetId ?? night.facilitatorId, facilitatorProposal: null };
      break;
  }
  night = PartyNightSchema.parse({ ...night, revision: night.revision + 1 });
  const receipt = receiptSchema.parse({ actorId: actor, requestId: request.requestId, payloadHash, appliedRevision: night.revision, nextMatchId: request.type === 'advance' ? night.currentMatchId : null });
  return { record: NightAuthorityRecordSchema.parse({ ...record, night, receipts: [...record.receipts, receipt] }), duplicate: false, receipt };
}
