import { useState } from 'react';
import { serializeLesson } from '../../domain/serialize';
import { downloadText } from '../../lib/download';
import { slugify } from '../../lib/format';
import { currentLessonDocument, useLessonStore } from '../../stores/lessonStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icons';

/**
 * The stored copy changed or was deleted elsewhere. The in-memory document is
 * still intact, so the teacher chooses: reload the other version, keep theirs
 * (explicit CAS rebase), or take a copy first.
 */
export function SaveConflictBanner() {
  const conflict = useLessonStore((state) => state.conflict);
  const saveState = useLessonStore((state) => state.saveState);
  const resolveConflict = useLessonStore((state) => state.resolveConflict);
  const [confirmReload, setConfirmReload] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);

  if (!conflict) return null;

  const deleted = conflict.reason === 'deleted';
  const busy = saveState === 'saving';

  const downloadRecovery = () => {
    try {
      const lesson = currentLessonDocument();
      if (!lesson) {
        setRecovery('No lesson is open to copy.');
        return;
      }
      downloadText(
        `${slugify(lesson.title || 'lesson')}-conflict.leviz.json`,
        serializeLesson(lesson),
      );
      setRecovery('Your copy was downloaded.');
    } catch (cause) {
      setRecovery(cause instanceof Error ? cause.message : 'Could not create a copy.');
    }
  };

  return (
    <>
      <div
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/30 bg-warning/5 px-4 py-2 text-[11px] text-warning print:hidden"
      >
        <Icon name="warning" size={13} />
        <span className="font-medium">
          {deleted
            ? 'This lesson was deleted in another tab.'
            : 'This lesson was changed in another tab.'}
        </span>
        <span className="min-w-0 flex-1 truncate text-secondary">
          {deleted
            ? 'Your edits are still in this tab. Recreate the lesson, or download your copy.'
            : 'Your edits are still in this tab. Reload the other version, or keep yours.'}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy}
          onClick={() => setConfirmReload(true)}
        >
          Reload other version
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy}
          onClick={() => void resolveConflict('overwrite')}
        >
          {deleted ? 'Keep mine and recreate' : 'Keep mine and overwrite'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={downloadRecovery}>
          Download my copy
        </button>
        {recovery ? <span className="text-secondary">{recovery}</span> : null}
      </div>
      <ConfirmDialog
        open={confirmReload}
        title="Reload the other version?"
        message="Your edits in this tab will be discarded. Download a copy first if you need them."
        confirmLabel="Discard mine and reload"
        danger
        onConfirm={() => {
          setConfirmReload(false);
          void resolveConflict('reload');
        }}
        onCancel={() => setConfirmReload(false)}
      />
    </>
  );
}
