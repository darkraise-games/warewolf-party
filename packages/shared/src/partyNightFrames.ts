import { z } from 'zod';

import { NightTransferOfferSchema, type NightTransferOffer } from './nightTransfer';
import { PartyNightSchema, type PartyNight } from './partyNight';

export const NightChunkSchema = z.object({ v: z.literal(1), type: z.literal('night-chunk'), requestId: z.string().min(1).max(128), index: z.number().int().min(0).max(299), count: z.number().int().min(1).max(300), total: z.number().int().min(1).max(700000), digest: z.string().regex(/^[a-f0-9]{64}$/), content: z.string().max(2400) }).strict();
export type NightChunk = z.infer<typeof NightChunkSchema>;
export const TransferChunkSchema = NightChunkSchema.extend({ type: z.literal('transfer-chunk') });
export type TransferChunk = z.infer<typeof TransferChunkSchema>;
async function chunks(value: unknown, requestId: string, hash: (value: string) => Promise<string>, type: 'night-chunk' | 'transfer-chunk') {
  const text = JSON.stringify(value);
  if (text.length > 700000) throw new Error('Party-night response exceeds its storage limit');
  const count = Math.ceil(text.length / 2400), digest = await hash(text);
  return Array.from({ length: count }, (_, index) => ({ v: 1 as const, type, requestId, index, count, total: text.length, digest, content: text.slice(index * 2400, (index + 1) * 2400) }));
}
export async function nightChunks(night: PartyNight, requestId: string, hash: (value: string) => Promise<string>): Promise<NightChunk[]> {
  return (await chunks(PartyNightSchema.parse(night), requestId, hash, 'night-chunk')).map(chunk => NightChunkSchema.parse(chunk));
}
export async function transferChunks(offer: NightTransferOffer, hash: (value: string) => Promise<string>): Promise<TransferChunk[]> {
  return (await chunks(NightTransferOfferSchema.parse(offer), offer.transferId, hash, 'transfer-chunk')).map(chunk => TransferChunkSchema.parse(chunk));
}
class RecordAssembly<T> {
  private chunks = new Map<number, string>();
  private header: Pick<NightChunk, 'count' | 'total' | 'digest'> | null = null;
  private complete = false;
  private readonly requestId: string;
  constructor(requestId: string, private type: 'night-chunk' | 'transfer-chunk', private decode: (value: unknown) => T) { this.requestId = requestId; }
  async accept(raw: NightChunk | TransferChunk, hash: (value: string) => Promise<string>): Promise<T | null> {
    const chunk = this.type === 'night-chunk' ? NightChunkSchema.parse(raw) : TransferChunkSchema.parse(raw);
    if (this.complete || chunk.requestId !== this.requestId || chunk.index >= chunk.count) throw new Error('Night chunk belongs to another request');
    const header = { count: chunk.count, total: chunk.total, digest: chunk.digest };
    if (this.header && JSON.stringify(header) !== JSON.stringify(this.header)) throw new Error('Night snapshot changed during transfer');
    this.header = header;
    if (this.chunks.has(chunk.index) && this.chunks.get(chunk.index) !== chunk.content) throw new Error('Conflicting night chunk');
    this.chunks.set(chunk.index, chunk.content);
    if (this.chunks.size !== chunk.count) return null;
    const text = Array.from({ length: chunk.count }, (_, index) => this.chunks.get(index)).join('');
    if (text.length !== chunk.total || await hash(text) !== chunk.digest) throw new Error('Night snapshot is incomplete or damaged');
    this.complete = true; this.chunks.clear();
    return this.decode(JSON.parse(text));
  }
}
export class NightAssembly extends RecordAssembly<PartyNight> {
  constructor(requestId: string) { super(requestId, 'night-chunk', value => PartyNightSchema.parse(value)); }
}
export class TransferAssembly extends RecordAssembly<NightTransferOffer> {
  constructor(requestId: string) { super(requestId, 'transfer-chunk', value => NightTransferOfferSchema.parse(value)); }
}
