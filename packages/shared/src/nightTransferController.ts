import { NightTransferOfferSchema, NightTransferAcceptanceSchema, NightTransferCommitSchema, NightTransferJournalSchema,
  type NightTransferOffer, type NightTransferAcceptance, type NightTransferCommit, type NightTransferJournal } from './nightTransfer';
import { requireValue } from './required';

export class NightTransfer {
  private side: 'source' | 'recipient';
  private hash: (value: string) => Promise<string>;
  private write: (journal: NightTransferJournal) => Promise<void>;
  private journal: NightTransferJournal | null;
  private uncertain = false;
  private publishing = false;
  private verified = false;
  private serial: Promise<unknown> = Promise.resolve();

  constructor(side: 'source' | 'recipient', hash: (value: string) => Promise<string>, write: (journal: NightTransferJournal) => Promise<void>, saved?: NightTransferJournal) {
    this.side = side; this.hash = hash; this.write = write;
    this.journal = saved ? NightTransferJournalSchema.parse(saved) : null;
    if (this.journal && this.journal.side !== side) throw new Error('Transfer journal belongs to another authority');
  }
  snapshot() { return this.journal ? NightTransferJournalSchema.parse(this.journal) : null; }
  fenced() { return this.uncertain || (this.side === 'source' && (this.publishing || (this.journal !== null && this.journal.stage !== 'aborted'))); }
  active() { return this.side === 'recipient' && this.journal?.stage === 'active' && this.verified && !this.uncertain; }
  private run<T>(work: () => Promise<T>) {
    const result = this.serial.then(() => { if (this.uncertain) throw new Error('Transfer storage outcome is uncertain. Recover its durable journal before continuing.'); return work(); });
    this.serial = result.catch(() => undefined); return result;
  }
  private async publish(next: NightTransferJournal, write = this.write) {
    const journal = NightTransferJournalSchema.parse(next);
    this.publishing = true;
    try { await write(journal); this.journal = journal; }
    catch (error) { this.uncertain = true; throw error; }
    finally { this.publishing = false; }
  }
  private async proof(journal: NightTransferJournal): Promise<NightTransferCommit> {
    const offer = journal.offer, acceptance = requireValue(journal.acceptance);
    if (acceptance.offerDigest !== await this.hash(JSON.stringify(offer))) throw new Error('Transfer acceptance does not match the offered public record');
    return NightTransferCommitSchema.parse({ version: 1, transferId: offer.transferId, nightId: offer.night.id, nextEpoch: offer.night.epoch + 1, sourceAuthorityId: offer.sourceAuthorityId,
      recipientAuthorityId: acceptance.recipientAuthorityId, recipientPartyId: acceptance.recipientPartyId, nextMatchId: acceptance.nextMatchId,
      digest: await this.hash(JSON.stringify({ offer, acceptance })),
    });
  }
  async verify() {
    const journal = this.journal;
    if (!journal) return;
    if (journal.acceptance && journal.acceptance.offerDigest !== await this.hash(JSON.stringify(journal.offer))) throw new Error('Stored transfer acceptance is damaged');
    if (journal.commit && JSON.stringify(journal.commit) !== JSON.stringify(await this.proof(journal))) throw new Error('Stored transfer commit proof is damaged');
    this.verified = true;
  }
  prepare(raw: NightTransferOffer) {
    return this.run(async () => {
      if (this.side !== 'source') throw new Error('Only the old authority can prepare transfer');
      const offer = NightTransferOfferSchema.parse(raw);
      if (this.journal && this.journal.stage !== 'aborted') {
        if (this.journal.stage === 'committed') throw new Error('Transfer already committed. Resend its commit proof.');
        if (JSON.stringify(this.journal.offer) !== JSON.stringify(offer)) throw new Error('Another transfer is already pending');
      } else await this.publish({ version: 1, side: 'source', stage: 'prepared', offer, acceptance: null, commit: null });
      return { offer, digest: await this.hash(JSON.stringify(offer)) };
    });
  }
  accept(raw: NightTransferOffer, ownPeerId: string, identity: Pick<NightTransferAcceptance, 'recipientAuthorityId' | 'recipientPartyId' | 'nextMatchId'>) {
    return this.run(async () => {
      if (this.side !== 'recipient') throw new Error('Only the recipient can accept transfer');
      const offer = NightTransferOfferSchema.parse(raw);
      if (offer.targetPeerId !== ownPeerId) throw new Error('Transfer belongs to another recipient');
      const acceptance = NightTransferAcceptanceSchema.parse({ version: 1, transferId: offer.transferId, offerDigest: await this.hash(JSON.stringify(offer)), ...identity });
      if (this.journal && this.journal.stage !== 'aborted') {
        if (JSON.stringify(this.journal.offer) !== JSON.stringify(offer)) throw new Error('Another transfer acceptance is already staged');
        if (this.journal.stage !== 'prepared') {
          if (JSON.stringify(this.journal.acceptance) !== JSON.stringify(acceptance)) throw new Error('Another transfer acceptance is already staged');
          return requireValue(this.journal.acceptance);
        }
      }
      await this.publish({ version: 1, side: 'recipient', stage: 'accepted', offer, acceptance, commit: null });
      return acceptance;
    });
  }
  stageOffer(raw: NightTransferOffer, ownPeerId: string) {
    return this.run(async () => {
      if (this.side !== 'recipient') throw new Error('Only the recipient can stage an offer');
      const offer = NightTransferOfferSchema.parse(raw);
      if (offer.targetPeerId !== ownPeerId) throw new Error('Transfer belongs to another recipient');
      if (this.journal && this.journal.stage !== 'aborted') {
        if (JSON.stringify(this.journal.offer) !== JSON.stringify(offer)) throw new Error('Another transfer is already staged');
        return this.snapshot();
      }
      await this.publish({ version: 1, side: 'recipient', stage: 'prepared', offer, acceptance: null, commit: null });
      return this.snapshot();
    });
  }
  acceptance(raw: NightTransferAcceptance) {
    return this.run(async () => {
      if (this.side !== 'source' || !this.journal || this.journal.stage === 'aborted') throw new Error('No source transfer is awaiting acceptance');
      const acceptance = NightTransferAcceptanceSchema.parse(raw);
      if (acceptance.transferId !== this.journal.offer.transferId || acceptance.offerDigest !== await this.hash(JSON.stringify(this.journal.offer))) throw new Error('Acceptance belongs to another transfer');
      if (this.journal.acceptance) {
        if (JSON.stringify(this.journal.acceptance) !== JSON.stringify(acceptance)) throw new Error('Transfer acceptance identity changed');
        return this.snapshot();
      }
      await this.publish({ ...this.journal, stage: 'accepted', acceptance });
      return this.snapshot();
    });
  }
  commit() {
    return this.run(async () => {
      if (this.side !== 'source' || !this.journal || !['accepted', 'committed'].includes(this.journal.stage)) throw new Error('The recipient must accept before commitment');
      const proof = await this.proof(this.journal);
      if (this.journal.stage === 'committed') { await this.verify(); return requireValue(this.journal.commit); }
      await this.publish({ ...this.journal, stage: 'committed', commit: proof });
      return proof;
    });
  }
  activate(raw: NightTransferCommit, activate: (journal: NightTransferJournal) => Promise<void>) {
    return this.run(async () => {
      if (this.side !== 'recipient' || !this.journal || !['accepted', 'active'].includes(this.journal.stage)) throw new Error('No accepted transfer can activate');
      const proof = NightTransferCommitSchema.parse(raw);
      if (JSON.stringify(proof) !== JSON.stringify(await this.proof(this.journal))) throw new Error('Commit proof does not match the accepted transfer');
      this.verified = true;
      if (this.journal.stage === 'active') return this.snapshot();
      await this.publish({ ...this.journal, stage: 'active', commit: proof }, activate);
      return this.snapshot();
    });
  }
  abort() {
    return this.run(async () => {
      if (this.side !== 'source' || !this.journal) throw new Error('Only the source can abort a prepared transfer');
      if (this.journal.stage === 'committed') throw new Error('Committed transfer cannot reactivate the old authority');
      if (this.journal.stage !== 'aborted') await this.publish({ ...this.journal, stage: 'aborted' });
      return this.snapshot();
    });
  }
  sourceAborted(transferId: string) {
    return this.run(async () => {
      if (this.side !== 'recipient' || !this.journal || this.journal.offer.transferId !== transferId) throw new Error('Abort belongs to another transfer');
      if (this.journal.stage === 'active') throw new Error('Active authority cannot be undone by an old abort');
      if (this.journal.stage !== 'aborted') await this.publish({ ...this.journal, stage: 'aborted' });
      return this.snapshot();
    });
  }
}
