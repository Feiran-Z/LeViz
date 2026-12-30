import { getLessonRepository } from '../repositories';
import { validateLessonDocument } from '../domain/validate';
import { flushEditors } from '../lib/flushRegistry';
import { readRecoveryDraft, stashRecoveryDraft } from '../lib/recoveryDraft';
import {
  currentLessonDocument,
  lessonWrites,
  shouldPersistLesson,
  useLessonStore,
  type SaveState,
} from './lessonStore';
import { useRosterStore } from './rosterStore';

/**
 * L3 session use-cases. Opening a lesson touches both the document store and
 * the roster store; only this module orchestrates that pair, so neither store
 * writes the other's state.
 */

let requestToken = 0;

function clearLessonSession(): void {
  useLessonStore.getState().hydrate(null, 'idle');
  useRosterStore.getState().load([]);
}

function exposeRecoveryDraft(lessonId: string): void {
  const draft = readRecoveryDraft(lessonId);
  if (draft) useLessonStore.getState().setRecoveryDraft(draft);
}

function isSaveFailure(state: SaveState): boolean {
  return state === 'error' || state === 'conflict';
}

export async function openLesson(id: string): Promise<void> {
  const token = ++requestToken;

  // Wait for any close-save before flipping the store to 'loading'. The save
  // job only writes while the previous session is ready, and the read below
  // must not see the pre-save record.
  await lessonWrites.idle();
  if (token !== requestToken) return;

  useLessonStore.getState().beginLoad();
  try {
    const lesson = await getLessonRepository().getLesson(id);
    if (token !== requestToken) return;
    if (!lesson) {
      useRosterStore.getState().load([]);
      useLessonStore.getState().hydrate(null, 'missing');
      exposeRecoveryDraft(id);
      return;
    }
    // Stored documents pass the same strict validator as imports. Old fields
    // receive their defaults; damaged records become a load error, never a
    // render crash.
    let normalized;
    try {
      normalized = validateLessonDocument(lesson);
    } catch (cause) {
      throw new Error(
        `This saved lesson is damaged and could not be opened: ${
          cause instanceof Error ? cause.message : 'unknown error.'
        }`,
      );
    }
    useRosterStore.getState().load(normalized.roster);
    useLessonStore.getState().hydrate(normalized, 'ready');
    exposeRecoveryDraft(normalized.id);
  } catch (cause) {
    if (token !== requestToken) return;
    useRosterStore.getState().load([]);
    useLessonStore
      .getState()
      .hydrate(null, 'error', cause instanceof Error ? cause.message : 'Could not load lesson.');
    exposeRecoveryDraft(id);
  }
}

export async function closeLesson({ save = true }: { save?: boolean } = {}): Promise<void> {
  const token = ++requestToken;
  const lessonId = useLessonStore.getState().lesson?.id ?? null;

  if (!save) {
    if (token === requestToken) clearLessonSession();
    return;
  }

  flushEditors();
  // Snapshot before the save: a superseding open may change the store before
  // this close resumes, and the draft must describe the closing session.
  const closingDocument = currentLessonDocument();
  let saveFailed = isSaveFailure(useLessonStore.getState().saveState);

  if (lessonId && shouldPersistLesson()) {
    await useLessonStore.getState().save();
    // Evaluate before the next session's beginLoad can reset saveState.
    saveFailed = isSaveFailure(useLessonStore.getState().saveState);
  }
  // No editor write may still be in flight while the session tears down.
  await lessonWrites.idle();
  if (token === requestToken) {
    saveFailed = saveFailed || isSaveFailure(useLessonStore.getState().saveState);
  }

  // Stash even when a new route already superseded this close: otherwise a
  // failed Teach/Print/lesson navigation would silently drop the edits.
  // A clean close leaves an unreviewed draft alone; restore/discard/delete
  // are the only ways a draft is retired.
  if (saveFailed) stashRecoveryDraft(closingDocument);
  if (token !== requestToken) return; // another lesson opened
  clearLessonSession();
}

export interface PrepareForReloadResult {
  ok: boolean;
  message: string;
}

/**
 * Make the current lesson safe before a page reload. Mirrors the save part of
 * closeLesson without tearing down the session; a failed or conflicted save
 * blocks the reload so the teacher can resolve it first.
 */
export async function prepareForReload(): Promise<PrepareForReloadResult> {
  flushEditors();
  if (shouldPersistLesson()) {
    await useLessonStore.getState().save();
  }
  await lessonWrites.idle();

  const state = useLessonStore.getState();
  if (state.status === 'ready') {
    if (isSaveFailure(state.saveState)) {
      return {
        ok: false,
        message:
          'LeViz could not finish saving this lesson, so it was not reloaded. Resolve the save issue first.',
      };
    }
    if (shouldPersistLesson()) {
      return {
        ok: false,
        message:
          'LeViz still has unsaved changes, so it was not reloaded. Save the lesson before updating.',
      };
    }
  }
  return { ok: true, message: '' };
}
