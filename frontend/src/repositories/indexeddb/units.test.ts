import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { UnsupportedSchemaVersionError } from '../../domain/schema';
import { createLessonUnit } from '../../domain/unit';
import type { LessonUnit } from '../../domain/types';
import { IndexedDbUnitRepository } from './units';

let dbCounter = 0;

function dbName(): string {
  dbCounter += 1;
  return `leviz-units-test-${dbCounter}-${Date.now()}`;
}

describe('IndexedDbUnitRepository', () => {
  it('saves, lists by name, updates and deletes units', async () => {
    const repo = new IndexedDbUnitRepository(dbName());
    const writing = createLessonUnit('Writing');
    const algebra = createLessonUnit('Algebra');
    await repo.saveUnit(writing);
    await repo.saveUnit(algebra);

    expect((await repo.listUnits()).map((unit) => unit.name)).toEqual(['Algebra', 'Writing']);
    expect(await repo.saveUnit({ ...writing, name: 'Writing workshop' })).toMatchObject({
      id: writing.id,
      name: 'Writing workshop',
    });
    await repo.deleteUnit(algebra.id);
    expect((await repo.listUnits()).map((unit) => unit.name)).toEqual(['Writing workshop']);
  });

  it('refuses to read or overwrite a future-version record', async () => {
    const name = dbName();
    const future = createLessonUnit('Future unit');
    const raw = { ...future, schemaVersion: 3 };
    const setup = await openDB(name, 4, {
      upgrade(db) {
        db.createObjectStore('units', { keyPath: 'id' }).createIndex('by-name', 'name');
      },
    });
    await setup.put('units', raw as LessonUnit);
    setup.close();

    const repo = new IndexedDbUnitRepository(name);
    await expect(repo.listUnits()).rejects.toBeInstanceOf(UnsupportedSchemaVersionError);
    await expect(repo.saveUnit(future)).rejects.toBeInstanceOf(UnsupportedSchemaVersionError);
    await expect(repo.saveUnit(future)).rejects.toThrow(/newer than this app supports/);
  });
});
