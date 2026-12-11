import type { Lesson } from '../domain/types';

/** A guarded write found that the stored copy no longer matches its base. */
export class LessonConflictError extends Error {
  constructor(
    readonly reason: 'modified' | 'deleted',
    readonly stored: Lesson | null,
  ) {
    super(`Lesson was ${reason} by another writer.`);
    this.name = 'LessonConflictError';
  }
}
