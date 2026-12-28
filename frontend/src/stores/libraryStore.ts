import { create } from 'zustand';
import { buildLessonFromBrief } from '../domain/authoring/buildLessonFromBrief';
import { createLesson } from '../domain/lesson';
import { newLessonFrom, type NewLessonFromOptions } from '../domain/lessonCopy';
import { parseLesson } from '../domain/serialize';
import type { Lesson, LessonSummary } from '../domain/types';
import { publishLessonEvent } from '../lib/lessonChannel';
import { clearRecoveryDraft } from '../lib/recoveryDraft';
import { getLessonRepository } from '../repositories';

interface LibraryState {
  summaries: LessonSummary[] | null;
  error: string | null;
  refresh: () => Promise<void>;
  create: () => Promise<Lesson>;
  remove: (id: string) => Promise<void>;
  getDocument: (id: string) => Promise<Lesson | null>;
  importFromJson: (json: string) => Promise<Lesson>;
  importFromBrief: (json: string) => Promise<Lesson>;
  newFromDocument: (source: Lesson, options: NewLessonFromOptions) => Promise<Lesson>;
}

/**
 * L3 — the lesson library (list-level operations). Pages read this store
 * instead of touching LessonRepository directly (architecture §3 layer rule).
 */
export const useLibraryStore = create<LibraryState>()((set, get) => ({
  summaries: null,
  error: null,

  refresh: async () => {
    try {
      set({ summaries: await getLessonRepository().listLessons(), error: null });
    } catch (cause) {
      set({
        summaries: [],
        error: cause instanceof Error ? cause.message : 'Could not read saved lessons.',
      });
    }
  },

  create: async () => {
    const lesson = createLesson();
    await getLessonRepository().saveLesson(lesson);
    publishLessonEvent({ type: 'saved', lessonId: lesson.id, updatedAt: lesson.updatedAt });
    return lesson;
  },

  remove: async (id) => {
    await getLessonRepository().deleteLesson(id);
    clearRecoveryDraft(id);
    publishLessonEvent({ type: 'deleted', lessonId: id });
  },

  getDocument: (id) => getLessonRepository().getLesson(id),

  importFromJson: async (json) => {
    const lesson = parseLesson(json);
    await getLessonRepository().saveLesson(lesson);
    publishLessonEvent({ type: 'saved', lessonId: lesson.id, updatedAt: lesson.updatedAt });
    return lesson;
  },

  importFromBrief: async (json) => {
    const lesson = buildLessonFromBrief(json);
    await getLessonRepository().saveLesson(lesson);
    publishLessonEvent({ type: 'saved', lessonId: lesson.id, updatedAt: lesson.updatedAt });
    return lesson;
  },

  newFromDocument: async (source, options) => {
    const lesson = newLessonFrom(source, options);
    await getLessonRepository().saveLesson(lesson);
    publishLessonEvent({ type: 'saved', lessonId: lesson.id, updatedAt: lesson.updatedAt });
    await get().refresh();
    return lesson;
  },
}));
