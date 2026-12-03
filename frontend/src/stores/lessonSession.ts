import { getLessonRepository } from '../repositories';
import { validateLessonDocument } from '../domain/validate';
import { hasUnsavedLessonChanges, useLessonStore } from './lessonStore';
import { useRosterStore } from './rosterStore';

/**
 * L3 session use-cases. Opening a lesson touches both the document store and
 * the roster store; only this module orchestrates that pair, so neither store
 * writes the other's state.
 */

let requestToken = 0;

export async function openLesson(id: string): Promise<void> {
  const token = ++requestToken;
  useLessonStore.getState().beginLoad();
  try {
    const lesson = await getLessonRepository().getLesson(id);
    if (token !== requestToken) return;
    if (!lesson) {
      useRosterStore.getState().load([]);
      useLessonStore.getState().hydrate(null, 'missing');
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
  } catch (cause) {
    if (token !== requestToken) return;
    useRosterStore.getState().load([]);
    useLessonStore
      .getState()
      .hydrate(null, 'error', cause instanceof Error ? cause.message : 'Could not load lesson.');
  }
}

export function closeLesson({ save = true }: { save?: boolean } = {}): void {
  const token = ++requestToken;
  const state = useLessonStore.getState();
  if (save && state.status === 'ready' && (state.saveState === 'error' || hasUnsavedLessonChanges())) {
    void state.save();
  }

  // Defer clearing by one task: child editors flush debounced content in their
  // own unmount cleanup, which React runs after this parent cleanup. The second
  // save captures that late flush. If another lesson opens first, the token
  // changes and the old state is simply replaced by hydrate. Read-only pages
  // (teach mode) pass save: false so entering or leaving never writes.
  setTimeout(() => {
    if (token !== requestToken) return;
    const latest = useLessonStore.getState();
    if (
      save &&
      latest.status === 'ready' &&
      (latest.saveState === 'error' || hasUnsavedLessonChanges())
    ) {
      void latest.save();
    }
    latest.hydrate(null, 'idle');
    useRosterStore.getState().load([]);
  }, 0);
}
