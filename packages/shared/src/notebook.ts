import { z } from 'zod';

import { Role } from './enums';
import { QuickHuntRoleSchema } from './quickHunt';
import { requireValue } from './required';
import { roleLabel } from './roleCatalog';

const id = z.string().min(1).max(128);
export const NotebookScopeSchema = z.object({ profileId: id, seatId: id, matchId: id }).strict();
export type NotebookScope = z.infer<typeof NotebookScopeSchema>;
export const NotebookRecordSchema = z.object({
  version: z.literal(1), scope: NotebookScopeSchema, retainOnCompletion: z.boolean(),
  entries: z.array(z.object({ playerId: id, guess: z.union([z.nativeEnum(Role), QuickHuntRoleSchema]).nullable(), note: z.string().max(500) }).strict()).max(12),
}).strict().refine(record => new Set(record.entries.map(entry => entry.playerId)).size === record.entries.length, 'Repeated notebook player');
export type NotebookRecord = z.infer<typeof NotebookRecordSchema>;
export type NotebookGuess = NotebookRecord['entries'][number]['guess'];
export function notebookGuessLabel(guess: NonNullable<NotebookGuess>) { return QuickHuntRoleSchema.safeParse(guess).success ? guess[0]?.toUpperCase() + guess.slice(1) : roleLabel(guess as Role); }
export class NotebookRepository {
  readonly key: string;
  readonly scope: NotebookScope;
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> }, scope: NotebookScope) {
    this.scope = NotebookScopeSchema.parse(scope);
    this.key = `party-notebook-v1-${[scope.profileId, scope.seatId, scope.matchId].map(value => Array.from(value, part => requireValue(part.codePointAt(0)).toString(16)).join('-')).join('--')}`;
  }
  private empty(): NotebookRecord { return { version: 1, scope: { ...this.scope }, retainOnCompletion: false, entries: [] }; }
  private validate(input: unknown): NotebookRecord {
    const record = NotebookRecordSchema.parse(input);
    if (JSON.stringify(record.scope) !== JSON.stringify(this.scope)) throw new Error('Notebook belongs to another profile, seat or match');
    return record;
  }
  private async load() {
    const value = await this.storage.get(this.key);
    return value === null ? this.empty() : this.validate(JSON.parse(value));
  }
  async read(): Promise<NotebookRecord> { await this.serial; return this.load(); }
  private run<T>(work: () => Promise<T>) {
    const operation = this.serial.then(work); this.serial = operation.catch(() => undefined); return operation;
  }
  write(input: NotebookRecord): Promise<NotebookRecord> {
    const record = this.validate(input);
    return this.run(async () => { await this.load(); await this.storage.set(this.key, JSON.stringify(record)); return record; });
  }
  clear(): Promise<NotebookRecord> {
    return this.run(async () => { const next = this.empty(); await this.storage.set(this.key, JSON.stringify(next)); return next; });
  }
  finish(): Promise<NotebookRecord> {
    return this.run(async () => {
      const record = await this.load();
      if (record.retainOnCompletion) return record;
      const next = this.empty(); await this.storage.set(this.key, JSON.stringify(next)); return next;
    });
  }
}
