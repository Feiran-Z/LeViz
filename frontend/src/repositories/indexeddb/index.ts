import { totalMinutes } from '../../domain/lesson';
import { assessLessonReadiness } from '../../domain/readiness';
import type { Lesson, LessonSummary } from '../../domain/types';
import { LessonConflictError } from '../errors';
import type { LessonRepository, SaveLessonOptions } from '../types';
import { openLevizDb } from './db';

export function summarize(lesson: Lesson): LessonSummary {
  let readiness: LessonSummary['readiness'];
  try {
    const report = assessLessonReadiness(lesson, lesson.roster);
    readiness = { warnings: report.warnings, ready: report.ready };
  } catch {
    // A damaged stored record should not hide the whole lesson list.
    readiness = undefined;
  }
  return {
    id: lesson.id,
    title: lesson.title,
    lessonDate: lesson.lessonDate,
    durationMin: lesson.durationMin,
    totalMinutes: totalMinutes(lesson.segments),
    segmentCount: lesson.segments.length,
    studentCount: lesson.roster.length,
    classId: lesson.classId,
    updatedAt: lesson.updatedAt,
    ...(readiness ? { readiness } : {}),
  };
}

/** IndexedDB-backed lesson repository; the schema lives in `db.ts`. */
export class IndexedDbLessonRepository implements LessonRepository {
  private readonly dbPromise: ReturnType<typeof openLevizDb>;

  constructor(dbName = 'leviz') {
    this.dbPromise = openLevizDb(dbName);
  }

  async listLessons(): Promise<LessonSummary[]> {
    const db = await this.dbPromise;
    const lessons = await db.getAll('lessons');
    return lessons
      .map(summarize)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getLesson(id: string): Promise<Lesson | null> {
    const db = await this.dbPromise;
    return (await db.get('lessons', id)) ?? null;
  }

  async saveLesson(lesson: Lesson, options?: SaveLessonOptions): Promise<Lesson> {
    const db = await this.dbPromise;
    // The read and the put share one readwrite transaction. IndexedDB
    // serializes readwrite transactions across same-origin tabs, so the
    // compare-then-write is atomic even between two LeViz tabs.
    const tx = db.transaction('lessons', 'readwrite');
    const store = tx.objectStore('lessons');

    const conflict = (error: LessonConflictError): never => {
      void tx.done.catch(() => {});
      tx.abort();
      throw error;
    };

    const stored = (await store.get(lesson.id)) ?? null;
    if (options?.expectedUpdatedAt !== undefined) {
      if (options.expectedUpdatedAt === null) {
        // "Expect no record": creating is fine, anything present conflicts.
        if (stored) conflict(new LessonConflictError('modified', stored));
      } else if (!stored) {
        conflict(new LessonConflictError('deleted', null));
      } else if (stored.updatedAt !== options.expectedUpdatedAt) {
        conflict(new LessonConflictError('modified', stored));
      }
    }

    await store.put(structuredClone(lesson));
    await tx.done;
    return lesson;
  }

  async deleteLesson(id: string): Promise<void> {
    const db = await this.dbPromise;
    await db.delete('lessons', id);
  }
}
