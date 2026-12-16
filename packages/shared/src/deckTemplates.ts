import { z } from 'zod';

import {
  DeckDefinitionSchema,
  normalizeDeckDefinition,
  type DeckDefinition,
} from './deckDefinition';

export const SavedDeckTemplateSchema = z
  .object({
    id: z.string().min(1).max(128),
    definition: DeckDefinitionSchema.refine(
      (value) => value.source === 'custom',
      'Only custom decks can be saved',
    ),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type SavedDeckTemplate = z.infer<typeof SavedDeckTemplateSchema>;
const envelope = z
  .object({ version: z.literal(1), templates: z.array(z.unknown()).max(30) })
  .strict();
export function parseDeckTemplates(input: unknown) {
  const data = envelope.parse(input);
  const templates: SavedDeckTemplate[] = [],
    invalid: Array<{ id: string; index: number; error: string }> = [];
  const ids = new Set<string>();
  for (const [index, item] of data.templates.entries()) {
    const id =
      typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string'
        ? item.id
        : `corrupt-index-${index}`;
    const parsed = SavedDeckTemplateSchema.safeParse(item);
    if (!parsed.success || ids.has(id))
      invalid.push({
        id,
        index,
        error: parsed.success
          ? 'Duplicate template identity'
          : parsed.error.issues.map((issue) => issue.message).join('; '),
      });
    else templates.push(parsed.data);
    ids.add(id);
  }
  return { templates, invalid };
}
type TemplateValues = { get(): Promise<string | null>; set(value: string): Promise<void> };
export class DeckTemplateRepository {
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: TemplateValues) {}
  private async read() {
    const text = await this.storage.get();
    return text === null
      ? { version: 1 as const, templates: [] as unknown[] }
      : envelope.parse(JSON.parse(text));
  }
  private key(item: unknown, index: number): string {
    return typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string'
      ? item.id
      : `corrupt-index-${index}`;
  }
  async list() {
    await this.serial;
    return parseDeckTemplates(await this.read());
  }
  async select(id: string): Promise<DeckDefinition> {
    const template = (await this.list()).templates.find((entry) => entry.id === id);
    if (!template)
      throw new Error('Saved deck is missing or invalid. Edit or remove that template.');
    return normalizeDeckDefinition(template.definition);
  }
  private mutate(work: (items: unknown[]) => unknown[]) {
    const task = this.serial.then(async () => {
      const current = await this.read();
      const next = envelope.parse({ version: 1, templates: work(current.templates) });
      await this.storage.set(JSON.stringify(next));
    });
    this.serial = task.catch(() => undefined);
    return task;
  }
  async save(id: string, definition: DeckDefinition, updatedAt: string) {
    const template = SavedDeckTemplateSchema.parse({ id, definition, updatedAt });
    return this.mutate((items) => {
      const index = items.findIndex((item, position) => this.key(item, position) === id);
      if (index < 0 && items.length >= 30)
        throw new Error('You can save up to 30 decks. Remove a template first.');
      return index < 0
        ? [...items, template]
        : items.map((item, position) => (position === index ? template : item));
    });
  }
  rename(id: string, name: string, updatedAt: string) {
    return this.mutate((items) => {
      const index = items.findIndex((item, position) => this.key(item, position) === id);
      if (index < 0) throw new Error('Saved deck was not found.');
      const current = SavedDeckTemplateSchema.parse(items[index]);
      const next = SavedDeckTemplateSchema.parse({
        ...current,
        definition: { ...current.definition, name },
        updatedAt,
      });
      return items.map((item, position) => (position === index ? next : item));
    });
  }
  remove(id: string) {
    return this.mutate((items) => {
      const index = items.findIndex((item, position) => this.key(item, position) === id);
      return items.filter((_item, position) => position !== index);
    });
  }
  removeInvalid(index: number, id: string) {
    return this.mutate((items) => {
      const invalid = parseDeckTemplates({ version: 1, templates: items }).invalid.find(
        (entry) => entry.index === index && entry.id === id,
      );
      if (!invalid)
        throw new Error('The invalid template changed. Reload the saved decks before removing it.');
      return items.filter((_item, position) => position !== index);
    });
  }
}
