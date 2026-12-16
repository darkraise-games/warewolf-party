import { LessonIdSchema, LessonProgressSchema, type LessonId, type LessonProgress } from './lessons';
import { requireValue } from './required';

export interface LessonProgressStorage { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; }
export class LessonProgressRepository {
  readonly key: string;
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: LessonProgressStorage, profile: string) {
    if (!profile || profile.length > 128) throw new Error('Invalid lesson profile');
    this.key = `party-lessons-v1-${Array.from(profile, value => requireValue(value.codePointAt(0)).toString(16)).join('-')}`;
  }
  async read(): Promise<LessonProgress> {
    const value = await this.storage.get(this.key);
    return value === null ? { version: 1, completed: [], updatedAt: 0 } : LessonProgressSchema.parse(JSON.parse(value));
  }
  complete(id: LessonId, now: number): Promise<LessonProgress> {
    LessonIdSchema.parse(id);
    const work = this.serial.then(async () => {
      const current = await this.read();
      const next = LessonProgressSchema.parse({ ...current, completed: [...new Set([...current.completed, id])], updatedAt: now });
      await this.storage.set(this.key, JSON.stringify(next));
      return next;
    });
    this.serial = work.catch(() => undefined); return work;
  }
}
