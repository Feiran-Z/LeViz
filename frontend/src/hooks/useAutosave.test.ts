import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLesson } from '../domain/lesson';
import { registerFlush } from '../lib/flushRegistry';
import { setLessonRepository } from '../repositories';
import type { LessonRepository } from '../repositories/types';
import { lessonWrites, useLessonStore } from '../stores/lessonStore';
import { useRosterStore } from '../stores/rosterStore';
import { flushAutosave } from './useAutosave';

let titles: string[] = [];

const repository: LessonRepository = {
  listLessons: async () => [],
  getLesson: async () => null,
  saveLesson: async (lesson) => {
    titles.push(lesson.title);
    return lesson;
  },
  deleteLesson: async () => {},
};

beforeEach(() => {
  titles = [];
  setLessonRepository(repository);
  useRosterStore.getState().load([]);
  useLessonStore.getState().hydrate(createLesson('Initial'), 'ready');
});

afterEach(async () => {
  await lessonWrites.idle();
});

describe('flushAutosave', () => {
  it('saves editor state that never reached the store before the flush', async () => {
    const unregister = registerFlush(() => {
      useLessonStore.getState().setTitle('Typed in the last 350 ms');
    });

    flushAutosave({ clearTimer: () => {}, setPendingSave: () => {} });
    await lessonWrites.idle();
    unregister();
    await Promise.resolve();

    expect(titles).toEqual(['Typed in the last 350 ms']);
    expect(useLessonStore.getState().saveState).toBe('saved');
  });

  it('does not save when nothing changed', async () => {
    flushAutosave({ clearTimer: () => {}, setPendingSave: () => {} });
    await lessonWrites.idle();

    expect(titles).toEqual([]);
  });
});
