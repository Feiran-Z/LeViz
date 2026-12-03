import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createLayoutSegment, createLesson } from '../../domain/lesson';
import { runLessonRepositoryContract } from '../contract.test-utils';
import { IndexedDbLessonRepository } from './index';

let dbCounter = 0;

function repository(): IndexedDbLessonRepository {
  dbCounter += 1;
  return new IndexedDbLessonRepository(`leviz-test-${dbCounter}-${Date.now()}`);
}

runLessonRepositoryContract('IndexedDB', repository);

describe('IndexedDB readiness summaries', () => {
  it('includes readiness counts from listLessons', async () => {
    const repo = repository();
    const lesson = createLesson('Needs review');
    lesson.segments = [createLayoutSegment('custom')];
    await repo.saveLesson(lesson);

    const [summary] = await repo.listLessons();
    expect(summary?.readiness).toEqual({ warnings: 2, ready: false });
  });
});
