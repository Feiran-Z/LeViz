import { useEffect } from 'react';
import { flushEditors } from '../lib/flushRegistry';
import { shouldPersistLesson, useLessonStore } from '../stores/lessonStore';
import { useRosterStore } from '../stores/rosterStore';

const AUTOSAVE_DELAY_MS = 900;

export interface AutosaveFlushOptions {
  clearTimer: () => void;
  setPendingSave: (pending: boolean) => void;
}

/**
 * Flush editors before deciding whether to save. TipTap keeps the last 350 ms
 * of typing outside the store, so a pending store change is not the only thing
 * a pagehide must capture. Committing editor state mutates the store and
 * schedules another timer; cancel it because this save covers the edit.
 */
export function flushAutosave({ clearTimer, setPendingSave }: AutosaveFlushOptions): void {
  clearTimer();
  setPendingSave(false);

  flushEditors();
  clearTimer();
  setPendingSave(false);

  if (shouldPersistLesson()) void useLessonStore.getState().save();
}

/**
 * Debounced persistence: one save per idle burst of edits, plus a flush when
 * the tab is hidden. Persistence never blocks editing (architecture §5.2).
 */
export function useAutosave(): void {
  useEffect(() => {
    let timer: number | undefined;

    const flush = () => {
      flushAutosave({
        clearTimer: () => window.clearTimeout(timer),
        setPendingSave: (value) => useLessonStore.getState().setPendingSave(value),
      });
    };

    const schedule = () => {
      if (!shouldPersistLesson()) return;
      useLessonStore.getState().setPendingSave(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, AUTOSAVE_DELAY_MS);
    };

    const unsubscribeLesson = useLessonStore.subscribe((state, previous) => {
      if (state.status === 'ready' && state.docRevision !== previous.docRevision) schedule();
    });

    const unsubscribeRoster = useRosterStore.subscribe((state, previous) => {
      if (state.revision !== previous.revision && useLessonStore.getState().status === 'ready') schedule();
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    const onPageHide = () => flush();

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearTimeout(timer);
      unsubscribeLesson();
      unsubscribeRoster();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);
}
