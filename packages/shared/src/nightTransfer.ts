import { z } from 'zod';

import { PartyNightSchema } from './partyNight';

const secretId = z.string().regex(/^[a-f0-9]{64}$/), id = z.string().min(1).max(128);
export const NightTransferOfferSchema = z.object({ version: z.literal(1), transferId: secretId, sourceAuthorityId: id, sourcePartyId: secretId, targetPeerId: id, night: PartyNightSchema }).strict().superRefine((offer, context) => {
  if (offer.night.transport !== 'nearby' || offer.night.status !== 'open' || !offer.night.queue.length || !offer.night.results.some(result => result.matchId === offer.night.currentMatchId) || offer.night.epoch >= Number.MAX_SAFE_INTEGER)
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Transfer requires a completed nearby night match and a queued next recipe' });
});
export type NightTransferOffer = z.infer<typeof NightTransferOfferSchema>;
export const NightTransferAcceptanceSchema = z.object({ version: z.literal(1), transferId: secretId, offerDigest: secretId, recipientAuthorityId: secretId, recipientPartyId: secretId, nextMatchId: secretId }).strict();
export type NightTransferAcceptance = z.infer<typeof NightTransferAcceptanceSchema>;
export const NightTransferCommitSchema = z.object({ version: z.literal(1), transferId: secretId, nightId: id, nextEpoch: z.number().int().positive().safe(), sourceAuthorityId: id, recipientAuthorityId: secretId, recipientPartyId: secretId, nextMatchId: secretId, digest: secretId }).strict();
export type NightTransferCommit = z.infer<typeof NightTransferCommitSchema>;
export const NightTransferJournalSchema = z.object({ version: z.literal(1), side: z.enum(['source', 'recipient']), stage: z.enum(['prepared', 'accepted', 'committed', 'active', 'aborted']), offer: NightTransferOfferSchema, acceptance: NightTransferAcceptanceSchema.nullable(), commit: NightTransferCommitSchema.nullable() }).strict().superRefine((journal, context) => {
  const bad = () => context.addIssue({ code: z.ZodIssueCode.custom, message: 'Inconsistent transfer journal' });
  if (journal.side === 'source' ? journal.stage === 'active' : journal.stage === 'committed') bad();
  if (['accepted', 'committed', 'active'].includes(journal.stage) && !journal.acceptance) bad();
  if (['committed', 'active'].includes(journal.stage) && !journal.commit) bad();
  if (!['committed', 'active'].includes(journal.stage) && journal.commit !== null) bad();
  if (journal.stage === 'prepared' && journal.acceptance !== null) bad();
  if (journal.acceptance && journal.acceptance.transferId !== journal.offer.transferId) bad();
  if (journal.commit && (journal.commit.transferId !== journal.offer.transferId || journal.commit.nightId !== journal.offer.night.id || journal.commit.nextEpoch !== journal.offer.night.epoch + 1 || journal.commit.sourceAuthorityId !== journal.offer.sourceAuthorityId || journal.commit.recipientAuthorityId !== journal.acceptance?.recipientAuthorityId || journal.commit.recipientPartyId !== journal.acceptance?.recipientPartyId || journal.commit.nextMatchId !== journal.acceptance?.nextMatchId)) bad();
});
export type NightTransferJournal = z.infer<typeof NightTransferJournalSchema>;
