import { useState } from 'react';
import { useLessonStore } from '../../stores/lessonStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icons';

/**
 * Another tab saved or deleted this lesson. Never apply it silently: reload
 * re-reads the stored copy at click time, and dismissing leaves the local
 * document free to produce a proper conflict on its next save.
 */
export function RemoteUpdateBanner() {
  const remoteUpdate = useLessonStore((state) => state.remoteUpdate);
  const setRemoteUpdate = useLessonStore((state) => state.setRemoteUpdate);
  const reloadStoredLesson = useLessonStore((state) => state.reloadStoredLesson);
  const [confirmReload, setConfirmReload] = useState(false);

  if (!remoteUpdate) return null;

  const deleted = remoteUpdate.kind === 'deleted';

  return (
    <>
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent/5 px-4 py-2 text-[11px] text-accent print:hidden"
      >
        <Icon name="warning" size={13} />
        <span className="font-medium">
          {deleted
            ? 'This lesson was deleted in another tab.'
            : 'This lesson was changed in another tab.'}
        </span>
        <span className="min-w-0 flex-1 truncate text-secondary">
          {deleted
            ? 'Reload to see the current state.'
            : 'Reload to see the other version. Your edits here stay until you do.'}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => (deleted ? void reloadStoredLesson() : setConfirmReload(true))}
        >
          Reload
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setRemoteUpdate(null)}
        >
          Dismiss
        </button>
      </div>
      <ConfirmDialog
        open={confirmReload}
        title="Reload the other version?"
        message="Your edits in this tab will be discarded. Download a copy first if you need them."
        confirmLabel="Discard mine and reload"
        danger
        onConfirm={() => {
          setConfirmReload(false);
          void reloadStoredLesson();
        }}
        onCancel={() => setConfirmReload(false)}
      />
    </>
  );
}
