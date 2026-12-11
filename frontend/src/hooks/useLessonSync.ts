import { useEffect } from 'react';
import { subscribeLessonEvents } from '../lib/lessonChannel';
import { useLessonStore } from '../stores/lessonStore';

/**
 * Thin React wiring for cross-tab awareness. The decision logic lives in the
 * store action so it is testable without a DOM; this hook only subscribes and
 * runs the visibility fallback for missed channel messages.
 */
export function useLessonSync(lessonId: string | undefined): void {
  useEffect(() => {
    if (!lessonId) return undefined;

    const unsubscribe = subscribeLessonEvents((event) => {
      useLessonStore.getState().applyLessonEvent(event);
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void useLessonStore.getState().checkRemoteUpdate(lessonId);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [lessonId]);
}
