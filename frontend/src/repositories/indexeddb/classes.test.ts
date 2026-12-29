import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { createClassRoster } from '../../domain/classRoster';
import { createLesson } from '../../domain/lesson';
import { encodeLessonRecord } from '../../domain/schema';
import { runClassRosterRepositoryContract } from '../classRosterContract.test-utils';
import { IndexedDbClassRosterRepository } from './classes';
import { IndexedDbLessonRepository } from './index';

let dbCounter = 0;

runClassRosterRepositoryContract('IndexedDB', () => {
  dbCounter += 1;
  return new IndexedDbClassRosterRepository(`leviz-classes-test-${dbCounter}-${Date.now()}`);
});

describe('IndexedDB schema upgrades', () => {
  it('clears preview v1/v2 data when opening the current database', async () => {
    const dbName = `leviz-upgrade-test-${Date.now()}`;
    const oldDb = await openDB(dbName, 2, {
      upgrade(db) {
        const lessons = db.createObjectStore('lessons', { keyPath: 'id' });
        lessons.createIndex('by-updatedAt', 'updatedAt');
        db.createObjectStore('classes', { keyPath: 'id' }).createIndex('by-name', 'name');
      },
    });
    const lesson = createLesson('Before upgrade');
    await oldDb.put('lessons', lesson);
    const roster = createClassRoster('Period 1', []);
    await oldDb.put('classes', roster);
    oldDb.close();

    const lessonRepository = new IndexedDbLessonRepository(dbName);
    expect(await lessonRepository.getLesson(lesson.id)).toBeNull();

    const classRepository = new IndexedDbClassRosterRepository(dbName);
    expect(await classRepository.getClass(roster.id)).toBeNull();

    await classRepository.saveClass(roster);
    expect(await classRepository.getClass(roster.id)).toEqual(roster);
  });

  it('keeps current v3 records and adds the units store', async () => {
    const dbName = `leviz-upgrade-v3-test-${Date.now()}`;
    const oldDb = await openDB(dbName, 3, {
      upgrade(db) {
        const lessons = db.createObjectStore('lessons', { keyPath: 'id' });
        lessons.createIndex('by-updatedAt', 'updatedAt');
        db.createObjectStore('classes', { keyPath: 'id' }).createIndex('by-name', 'name');
      },
    });
    const lesson = createLesson('Strict schema lesson');
    await oldDb.put('lessons', encodeLessonRecord(lesson));
    oldDb.close();

    const lessonRepository = new IndexedDbLessonRepository(dbName);
    expect((await lessonRepository.getLesson(lesson.id))?.title).toBe('Strict schema lesson');

    const classRepository = new IndexedDbClassRosterRepository(dbName);
    expect(await classRepository.listClasses()).toEqual([]);
  });
});
