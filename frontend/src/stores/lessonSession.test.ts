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
  useRosterStore.getState().load([]);
  useLessonStore.getState().hydrate(createLesson('Teach close'), 'ready');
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

  it('never saves on close when asked not to, even with edits', async () => {
    useLessonStore.getState().setTitle('Edited');
    closeLesson({ save: false });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('does not save when the lesson was opened and closed without edits', async () => {
    closeLesson();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveCount).toBe(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('saves when the lesson was edited', async () => {
    useLessonStore.getState().setTitle('Edited');
    closeLesson();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveCount).toBeGreaterThan(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });

  it('saves roster-only edits', async () => {
    useRosterStore.getState().addStudent('Ada');
    closeLesson();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(saveCount).toBeGreaterThan(0);
    expect(useLessonStore.getState().lesson).toBeNull();
  });
});
