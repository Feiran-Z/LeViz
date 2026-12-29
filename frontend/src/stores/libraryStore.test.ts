import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLesson } from '../domain/lesson';
import type { Lesson, LessonSummary } from '../domain/types';
import { memoryStorage } from '../lib/memoryStorage.test-utils';
import { readRecoveryDraft, stashRecoveryDraft } from '../lib/recoveryDraft';
import { setLessonRepository } from '../repositories';
import { LessonConflictError } from '../repositories/errors';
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
  unitId: null,
  tags: [],
  standards: [],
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

  it('gives an AI-imported lesson empty planning metadata', async () => {
    const lesson = await useLibraryStore.getState().importFromBrief(
      JSON.stringify({
        kind: 'leviz-lesson-brief',
        briefVersion: 1,
        title: 'AI planning fields',
        durationMin: 50,
        classSize: 20,
        segments: [
          {
            kind: 'text',
            template: 'do-now',
            durationMin: 5,
            content: 'Warm-up',
          },
        ],
      }),
    );
    expect(lesson.unitId).toBeNull();
    expect(lesson.tags).toEqual([]);
    expect(lesson.standards).toEqual([]);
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

describe('libraryStore.create', () => {
  it('assigns a default unit when creating under a unit filter', async () => {
    const lesson = await useLibraryStore.getState().create('unit_default');
    expect(lesson.unitId).toBe('unit_default');
    expect(saved).toHaveLength(1);
  });
});

describe('libraryStore.patchLessonMetadata', () => {
  it('applies metadata with a fresh read and expectedUpdatedAt guard', async () => {
    const stored = createLesson('Original');
    stored.updatedAt = '2026-12-01T10:00:00.000Z';
    const calls: Array<{ lesson: Lesson; expected: string | null | undefined }> = [];
    setLessonRepository(
      repository({
        getLesson: async () => structuredClone(stored),
        saveLesson: async (lesson, options) => {
          calls.push({ lesson: lesson, expected: options?.expectedUpdatedAt });
          Object.assign(stored, lesson);
          return lesson;
        },
      }),
    );

    const savedLesson = await useLibraryStore.getState().patchLessonMetadata(stored.id, {
      title: 'Planning updated',
      lessonDate: '2026-12-30',
      unitId: ' unit_alpha ',
      tags: ['  Math ', 'math', 'Geometry'],
      standards: [' CCSS ', 'ccss'],
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.expected).toBe('2026-12-01T10:00:00.000Z');
    expect(savedLesson.unitId).toBe('unit_alpha');
    expect(savedLesson.tags).toEqual(['Math', 'Geometry']);
    expect(savedLesson.standards).toEqual(['CCSS']);
    expect(savedLesson.lessonDate).toBe('2026-12-30');
    expect(savedLesson.updatedAt > '2026-12-01T10:00:00.000Z').toBe(true);
    expect(useLibraryStore.getState().summaries).toEqual([summary]);
  });

  it('refreshes summaries and rethrows a repository conflict', async () => {
    const stored = createLesson('Conflict');
    setLessonRepository(
      repository({
        getLesson: async () => stored,
        saveLesson: async () => {
          throw new LessonConflictError('modified', null);
        },
      }),
    );

    await expect(
      useLibraryStore.getState().patchLessonMetadata(stored.id, { title: 'Mine' }),
    ).rejects.toBeInstanceOf(LessonConflictError);
    expect(useLibraryStore.getState().summaries).toEqual([summary]);
  });

  it('reports a deleted lesson without attempting a write', async () => {
    const save = vi.fn();
    setLessonRepository(
      repository({
        getLesson: async () => null,
        saveLesson: save,
      }),
    );

    await expect(
      useLibraryStore.getState().patchLessonMetadata('lesson_missing', { title: 'Mine' }),
    ).rejects.toMatchObject({ name: 'LessonConflictError', reason: 'deleted' });
    expect(save).not.toHaveBeenCalled();
    expect(useLibraryStore.getState().summaries).toEqual([summary]);
  });
});
