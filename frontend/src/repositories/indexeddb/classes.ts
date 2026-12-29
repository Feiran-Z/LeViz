import type { IDBPDatabase } from 'idb';
import { decodeClassRecord, encodeClassRecord } from '../../domain/schema';
import type { ClassRoster } from '../../domain/types';
import type { ClassRosterRepository } from '../types';
import { openLevizDb, type LevizDB } from './db';

/** IndexedDB-backed class roster library. */
export class IndexedDbClassRosterRepository implements ClassRosterRepository {
  private readonly dbPromise: Promise<IDBPDatabase<LevizDB>>;

  constructor(dbName = 'leviz') {
    this.dbPromise = openLevizDb(dbName);
  }

  async listClasses(): Promise<ClassRoster[]> {
    const db = await this.dbPromise;
    const rows = await db.getAllFromIndex('classes', 'by-name');
    return rows.map(decodeClassRecord);
  }

  async getClass(id: string): Promise<ClassRoster | null> {
    const db = await this.dbPromise;
    const raw = await db.get('classes', id);
    return raw ? decodeClassRecord(raw) : null;
  }

  async saveClass(classRoster: ClassRoster): Promise<ClassRoster> {
    const db = await this.dbPromise;
    const encoded = encodeClassRecord(classRoster);
    const tx = db.transaction('classes', 'readwrite');
    const store = tx.objectStore('classes');
    const existing = await store.get(classRoster.id);
    if (existing) decodeClassRecord(existing);
    await store.put(encoded);
    await tx.done;
    const { schemaVersion: _schemaVersion, ...canonical } = encoded;
    return canonical;
  }

  async deleteClass(id: string): Promise<void> {
    const db = await this.dbPromise;
    await db.delete('classes', id);
  }
}
