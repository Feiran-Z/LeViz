import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ClassRoster, Lesson } from '../../domain/types';
import { notifyStorageLifecycle } from '../../lib/storageLifecycle';

export interface LevizDB extends DBSchema {
  lessons: {
    key: string;
    value: Lesson;
    indexes: { 'by-updatedAt': string };
  };
  classes: {
    key: string;
    value: ClassRoster;
    indexes: { 'by-name': string };
  };
}

/** v2 adds the reusable class roster store beside lessons. */
export const DB_VERSION = 2;

/**
 * The one IndexedDB schema in the app. Both repositories open the same
 * database so the v1 → v2 upgrade runs once and keeps existing lessons.
 */
export function openLevizDb(dbName = 'leviz'): Promise<IDBPDatabase<LevizDB>> {
  return openDB<LevizDB>(dbName, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('lessons')) {
        const lessons = db.createObjectStore('lessons', { keyPath: 'id' });
        lessons.createIndex('by-updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('classes')) {
        const classes = db.createObjectStore('classes', { keyPath: 'id' });
        classes.createIndex('by-name', 'name');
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
