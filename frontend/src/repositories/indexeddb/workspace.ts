import type { IDBPDatabase } from 'idb';
import {
  decodeClassRecord,
  decodeLessonRecord,
  decodeUnitRecord,
  encodeClassRecord,
  encodeLessonRecord,
  encodeUnitRecord,
} from '../../domain/schema';
import type { WorkspaceContents, WorkspaceRepository } from '../types';
import { openLevizDb, type LevizDB } from './db';

/**
 * Whole-workspace access over the lessons, classes, and units stores. The
 * restore write runs in one IndexedDB transaction so it is all-or-nothing.
 */
export class IndexedDbWorkspaceRepository implements WorkspaceRepository {
  private readonly dbPromise: Promise<IDBPDatabase<LevizDB>>;

  constructor(dbName = 'leviz') {
    this.dbPromise = openLevizDb(dbName);
  }

  async readAll(): Promise<WorkspaceContents> {
    const db = await this.dbPromise;
    const tx = db.transaction(['lessons', 'classes', 'units'], 'readonly');
    const lessons = await tx.objectStore('lessons').getAll();
    const classes = await tx.objectStore('classes').index('by-name').getAll();
    const units = await tx.objectStore('units').index('by-name').getAll();
    await tx.done;
    return {
      lessons: lessons.map(decodeLessonRecord),
      classes: classes.map(decodeClassRecord),
      units: units.map(decodeUnitRecord),
    };
  }

  async saveAll({ lessons, classes, units }: WorkspaceContents): Promise<void> {
    // Validate/encode everything before opening the write transaction so an
    // invalid incoming document cannot leave a partial restore behind.
    const encodedLessons = lessons.map(encodeLessonRecord);
    const encodedClasses = classes.map(encodeClassRecord);
    const encodedUnits = units.map(encodeUnitRecord);

    const db = await this.dbPromise;
    const tx = db.transaction(['lessons', 'classes', 'units'], 'readwrite');
    const lessonStore = tx.objectStore('lessons');
    const classStore = tx.objectStore('classes');
    const unitStore = tx.objectStore('units');

    // Refuse to overwrite malformed or future-version records. All guards run
    // before the first put; a failure leaves the existing workspace intact.
    for (const lesson of encodedLessons) {
      const existing = await lessonStore.get(lesson.id);
      if (existing) decodeLessonRecord(existing);
    }
    for (const roster of encodedClasses) {
      const existing = await classStore.get(roster.id);
      if (existing) decodeClassRecord(existing);
    }
    for (const unit of encodedUnits) {
      const existing = await unitStore.get(unit.id);
      if (existing) decodeUnitRecord(existing);
    }

    for (const lesson of encodedLessons) await lessonStore.put(lesson);
    for (const roster of encodedClasses) await classStore.put(roster);
    for (const unit of encodedUnits) await unitStore.put(unit);
    await tx.done;
  }
}
