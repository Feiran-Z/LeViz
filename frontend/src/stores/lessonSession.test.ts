import { beforeEach, describe, expect, it } from 'vitest';
import { createLesson } from '../domain/lesson';
import type { Lesson } from '../domain/types';
import { setLessonRepository } from '../repositories';
import type { LessonRepository } from '../repositories/types';
import { closeLesson, openLesson } from './lessonSession';
import { useLessonStore } from './lessonStore';
import { useRosterStore } from './rosterStore';

let saveCount = 0;

const repository: LessonRepository = {
  listLessons: async () => [],
  getLesson: async () => null,
  saveLesson: async (lesson) => {
    saveCount += 1;
    return lesson;
  },
  deleteLesson: async () => {},
};

beforeEach(() => {
  saveCount = 0;
  setLessonRepository(repository);
  useLessonStore.getState().hydrate(createLesson('Teach close'), 'ready');
  useRosterStore.getState().load([]);
});

describe('openLesson', () => {
  it('turns a corrupt stored lesson into a load error', async () => {
    const corrupt = {
      ...createLesson('Corrupt'),
      segments: [{ id: 'broken' }],
    } as unknown as Lesson;
    setLessonRepository({ ...repository, getLesson: async () => corrupt });

    await openLesson(corrupt.id);

    expect(useLessonStore.getState().status).toBe('error');
    expect(useLessonStore.getState().saveError).toMatch(/damaged/);
  });
});

describe('closeLesson', () => {
  it('can close without saving', async () => {
    closeLesson({ save: false });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('saves by default', async () => {
    closeLesson();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveCount).toBeGreaterThan(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });
});
