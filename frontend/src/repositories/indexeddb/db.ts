import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { StoredRecord } from '../../domain/schema';
import type { ClassRoster, Lesson, LessonUnit } from '../../domain/types';
import { notifyStorageLifecycle } from '../../lib/storageLifecycle';

export interface LevizDB extends DBSchema {
  lessons: {
    key: string;
    value: StoredRecord<Lesson>;
    indexes: { 'by-updatedAt': string };
  };
  classes: {
    key: string;
    value: StoredRecord<ClassRoster>;
    indexes: { 'by-name': string };
  };
  units: {
    key: string;
    value: StoredRecord<LessonUnit>;
    indexes: { 'by-name': string };
  };
}

/**
 * v3 is the strict-schema preview reset; v4 adds the unit planning library.
 * Records carry their own document schemaVersion, independent of this version.
 */
export const DB_VERSION = 4;

/**
 * The one IndexedDB schema in the app. All repositories open the same database.
 * Older preview data is cleared when composing with the schema baseline's
 * reset; a v3 database keeps its lessons/classes and only gains the units store.
 */
export function openLevizDb(dbName = 'leviz'): Promise<IDBPDatabase<LevizDB>> {
  return openDB<LevizDB>(dbName, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion > 0 && oldVersion < 3) {
        if (db.objectStoreNames.contains('lessons')) db.deleteObjectStore('lessons');
        if (db.objectStoreNames.contains('classes')) db.deleteObjectStore('classes');
        if (db.objectStoreNames.contains('units')) db.deleteObjectStore('units');
      }
      if (!db.objectStoreNames.contains('lessons')) {
        const lessons = db.createObjectStore('lessons', { keyPath: 'id' });
        lessons.createIndex('by-updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('classes')) {
        const classes = db.createObjectStore('classes', { keyPath: 'id' });
        classes.createIndex('by-name', 'name');
      }
      if (!db.objectStoreNames.contains('units')) {
        const units = db.createObjectStore('units', { keyPath: 'id' });
        units.createIndex('by-name', 'name');
      }
    },
    blocked() {
      // This tab's upgrade is waiting on another open connection.
      notifyStorageLifecycle('blocked');
    },
    blocking(_currentVersion, _blockedVersion, event) {
      // Another tab wants to upgrade; release this connection and ask for a
      // reload rather than holding the upgrade hostage. The versionchange
      // event's target is this tab's IDBDatabase.
      (event.target as IDBDatabase | null)?.close();
      notifyStorageLifecycle('blocking');
    },
    terminated() {
      notifyStorageLifecycle('terminated');
    },
  });
}
