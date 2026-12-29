import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createClassRoster } from '../../domain/classRoster';
import { createLesson } from '../../domain/lesson';
import { createLessonUnit } from '../../domain/unit';
import { IndexedDbWorkspaceRepository } from './workspace';

let dbCounter = 0;

function repository(): IndexedDbWorkspaceRepository {
  dbCounter += 1;
  return new IndexedDbWorkspaceRepository(`leviz-workspace-test-${dbCounter}-${Date.now()}`);
}

describe('IndexedDbWorkspaceRepository', () => {
  it('saves and reads all lessons, classes and units', async () => {
    const repo = repository();
    const first = createLesson('Motion');
    const second = createLesson('Forces');
    const roster = createClassRoster('Period 3', []);
    const unit = createLessonUnit('Motion unit');

    await repo.saveAll({ lessons: [first, second], classes: [roster], units: [unit] });
    const contents = await repo.readAll();

    expect(contents.lessons.map((lesson) => lesson.title).sort()).toEqual(['Forces', 'Motion']);
    expect(contents.classes.map((item) => item.name)).toEqual(['Period 3']);
    expect(contents.units.map((item) => item.name)).toEqual(['Motion unit']);
  });

  it('overwrites existing records with matching ids', async () => {
    const repo = repository();
    const lesson = createLesson('Before');
    await repo.saveAll({ lessons: [lesson], classes: [], units: [] });

    await repo.saveAll({ lessons: [{ ...lesson, title: 'After' }], classes: [], units: [] });

    const contents = await repo.readAll();
    expect(contents.lessons).toHaveLength(1);
    expect(contents.lessons[0]?.title).toBe('After');
  });
});
