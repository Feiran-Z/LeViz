import type { IDBPDatabase } from 'idb';
import { decodeUnitRecord, encodeUnitRecord } from '../../domain/schema';
import type { LessonUnit } from '../../domain/types';
import type { UnitRepository } from '../types';
import { openLevizDb, type LevizDB } from './db';

/** IndexedDB-backed unit planning library. */
export class IndexedDbUnitRepository implements UnitRepository {
  private readonly dbPromise: Promise<IDBPDatabase<LevizDB>>;

  constructor(dbName = 'leviz') {
    this.dbPromise = openLevizDb(dbName);
  }

  async listUnits(): Promise<LessonUnit[]> {
    const db = await this.dbPromise;
    const rows = await db.getAllFromIndex('units', 'by-name');
    return rows.map(decodeUnitRecord);
  }

  async saveUnit(unit: LessonUnit): Promise<LessonUnit> {
    const db = await this.dbPromise;
    const encoded = encodeUnitRecord(unit);
    const tx = db.transaction('units', 'readwrite');
    const store = tx.objectStore('units');
    const existing = await store.get(unit.id);
    if (existing) decodeUnitRecord(existing);
    await store.put(encoded);
    await tx.done;
    const { schemaVersion: _schemaVersion, ...canonical } = encoded;
    return canonical;
  }

  async deleteUnit(id: string): Promise<void> {
    const db = await this.dbPromise;
    await db.delete('units', id);
  }
}
