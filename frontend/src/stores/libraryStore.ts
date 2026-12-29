import { create } from 'zustand';
import { buildLessonFromBrief } from '../domain/authoring/buildLessonFromBrief';
import { createLesson } from '../domain/lesson';
import { newLessonFrom, type NewLessonFromOptions } from '../domain/lessonCopy';
import { normalizeStandards, normalizeTags } from '../domain/planningMetadata';
import { parseLesson } from '../domain/serialize';
import type { Lesson, LessonSummary } from '../domain/types';
import { validateLessonDocument } from '../domain/validate';
import { publishLessonEvent } from '../lib/lessonChannel';
import { clearRecoveryDraft } from '../lib/recoveryDraft';
import { nextUpdatedAt } from '../lib/time';
import { getLessonRepository } from '../repositories';
import { LessonConflictError } from '../repositories/errors';

export interface LessonMetadataPatch {
  title?: string;
  lessonDate?: string | null;
  unitId?: string | null;
  tags?: readonly string[];
  standards?: readonly string[];
}

interface LibraryState {
  summaries: LessonSummary[] | null;
  error: string | null;
  refresh: () => Promise<void>;
  create: (unitId?: string | null) => Promise<Lesson>;
  remove: (id: string) => Promise<void>;
  getDocument: (id: string) => Promise<Lesson | null>;
  importFromJson: (json: string) => Promise<Lesson>;
  importFromBrief: (json: string) => Promise<Lesson>;
  newFromDocument: (source: Lesson, options: NewLessonFromOptions) => Promise<Lesson>;
  patchLessonMetadata: (id: string, patch: LessonMetadataPatch) => Promise<Lesson>;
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

  create: async (unitId = null) => {
    const lesson = createLesson();
    if (unitId && unitId.trim()) lesson.unitId = unitId;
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

  patchLessonMetadata: async (id, patch) => {
    const repository = getLessonRepository();
    const fresh = await repository.getLesson(id);
    if (!fresh) {
      await get().refresh();
      throw new LessonConflictError('deleted', null);
    }
    const applied: Lesson = {
      ...fresh,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.lessonDate !== undefined ? { lessonDate: patch.lessonDate } : {}),
      ...(patch.unitId !== undefined
        ? { unitId: patch.unitId !== null && patch.unitId.trim() ? patch.unitId.trim() : null }
        : {}),
      ...(patch.tags !== undefined ? { tags: normalizeTags(patch.tags) } : {}),
      ...(patch.standards !== undefined
        ? { standards: normalizeStandards(patch.standards) }
        : {}),
      updatedAt: nextUpdatedAt([fresh.updatedAt]),
    };
    const canonical = validateLessonDocument(applied);
    let saved: Lesson;
    try {
      saved = await repository.saveLesson(canonical, {
        expectedUpdatedAt: fresh.updatedAt,
      });
    } catch (cause) {
      if (cause instanceof LessonConflictError) await get().refresh();
      throw cause;
    }
    publishLessonEvent({ type: 'saved', lessonId: saved.id, updatedAt: saved.updatedAt });
    await get().refresh();
    return saved;
  },
}));
