import { useState } from 'react';
import { serializeLesson } from '../../domain/serialize';
import { downloadText } from '../../lib/download';
import { slugify } from '../../lib/format';
import { currentLessonDocument, useLessonStore } from '../../stores/lessonStore';
import { Icon } from '../ui/Icons';

/**
 * Persistent save-failure recovery. The in-memory document is still usable even
 * when IndexedDB writes fail, so the teacher can retry or keep a JSON copy.
 */
export function SaveFailureBanner() {
  const saveState = useLessonStore((state) => state.saveState);
  const saveError = useLessonStore((state) => state.saveError);
  const save = useLessonStore((state) => state.save);
  const [recovery, setRecovery] = useState<string | null>(null);

  if (saveState !== 'error') return null;

  const downloadRecovery = () => {
    try {
      const lesson = currentLessonDocument();
      if (!lesson) {
        setRecovery('No lesson is open to copy.');
        return;
      }
      downloadText(
        `${slugify(lesson.title || 'lesson')}-recovery.leviz.json`,
        serializeLesson(lesson),
      );
      setRecovery('Recovery copy downloaded.');
    } catch (cause) {
      setRecovery(cause instanceof Error ? cause.message : 'Could not create a recovery copy.');
    }
  };

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-danger/30 bg-danger/5 px-4 py-2 text-[11px] text-danger print:hidden"
    >
      <Icon name="warning" size={13} />
      <span className="font-medium">Autosave failed. Your changes are still in this tab.</span>
      <span className="min-w-0 flex-1 truncate text-secondary" title={saveError ?? 'Save failed'}>
        {saveError ?? 'Save failed.'}
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void save()}>
        Retry
      </button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={downloadRecovery}>
        Download a copy
      </button>
      {recovery ? <span className="text-secondary">{recovery}</span> : null}
    </div>
  );
}
