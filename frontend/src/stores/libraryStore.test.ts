import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLesson } from '../domain/lesson';
import type { Lesson, LessonSummary } from '../domain/types';
import { memoryStorage } from '../lib/memoryStorage.test-utils';
import { readRecoveryDraft, stashRecoveryDraft } from '../lib/recoveryDraft';
import { setLessonRepository } from '../repositories';
import type { LessonRepository } from '../repositories/types';
import { useLibraryStore } from './libraryStore';

const summary: LessonSummary = {
  id: 'lesson_new',
  title: 'Section 2',
  lessonDate: null,
  durationMin: 70,
  totalMinutes: 0,
  segmentCount: 0,
  studentCount: 0,
  classId: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
};

let saved: Lesson[] = [];

function repository(overrides: Partial<LessonRepository> = {}): LessonRepository {
  return {
    listLessons: async () => [summary],
    getLesson: async () => null,
    saveLesson: async (lesson) => {
      saved.push(lesson);
      return lesson;
    },
    deleteLesson: async () => {},
    ...overrides,
  };
}

beforeEach(() => {
  saved = [];
  setLessonRepository(repository());
  useLibraryStore.setState({ summaries: null, error: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('libraryStore.remove', () => {
  it('deletes the lesson and clears its recovery draft', async () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const lesson = createLesson('Delete me');
    stashRecoveryDraft(lesson, storage);

    await useLibraryStore.getState().remove(lesson.id);

    expect(readRecoveryDraft(lesson.id, storage)).toBeNull();
  });
});

describe('libraryStore.importFromBrief', () => {
  it('builds, validates, and saves an AI lesson draft', async () => {
    const lesson = await useLibraryStore.getState().importFromBrief(
      JSON.stringify({
        kind: 'leviz-lesson-brief',
        briefVersion: 1,
        title: 'AI draft',
        durationMin: 50,
        classSize: 20,
        segments: [
          {
            kind: 'text',
            template: 'do-now',
            durationMin: 5,
            content: '## Warm-up\n\nWhat do you notice?',
          },
        ],
      }),
    );

    expect(lesson.title).toBe('AI draft');
    expect(lesson.segments).toHaveLength(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.id).toBe(lesson.id);
  });

  it('surfaces an invalid draft without saving', async () => {
    await expect(useLibraryStore.getState().importFromBrief('{}')).rejects.toThrow(
      /Invalid AI lesson draft/,
    );
    expect(saved).toHaveLength(0);
  });
});

describe('libraryStore.newFromDocument', () => {
  it('saves a copied lesson and refreshes the summaries', async () => {
    const source = createLesson('Original');
    const copy = await useLibraryStore
      .getState()
      .newFromDocument(source, { title: 'Section 2', includeRoster: true });

    expect(copy.id).not.toBe(source.id);
    expect(copy.title).toBe('Section 2');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.id).toBe(copy.id);
    expect(useLibraryStore.getState().summaries).toEqual([summary]);
  });

  it('surfaces save failures without refreshing', async () => {
    setLessonRepository(
      repository({
        saveLesson: async () => {
          throw new Error('Disk full');
        },
      }),
    );
    const source = createLesson('Original');

    await expect(
      useLibraryStore
        .getState()
        .newFromDocument(source, { title: 'Section 2', includeRoster: true }),
    ).rejects.toThrow('Disk full');
    expect(useLibraryStore.getState().summaries).toBeNull();
  });
});
