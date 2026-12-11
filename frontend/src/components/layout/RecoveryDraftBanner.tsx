import { useState } from 'react';
import { downloadText } from '../../lib/download';
import { slugify } from '../../lib/format';
import { useLessonStore } from '../../stores/lessonStore';
import { useUiStore } from '../../stores/uiStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icons';

/**
 * A failed close left the latest document in localStorage. Restoring writes
 * it back as an explicit overwrite; discarding retires the draft.
 */
export function RecoveryDraftBanner() {
  const draft = useLessonStore((state) => state.recoveryDraft);
  const restoreDraft = useLessonStore((state) => state.restoreRecoveryDraft);
  const discardDraft = useLessonStore((state) => state.discardRecoveryDraft);
  const notify = useUiStore((state) => state.notify);
  const [busy, setBusy] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);

  if (!draft) return null;

  const download = () => {
    downloadText(
      `${slugify(draft.title || 'lesson')}-recovery.leviz.json`,
      draft.documentJson,
    );
  };

  const restore = async () => {
    setBusy(true);
    try {
      const restored = await restoreDraft();
      if (restored) {
        notify('Recovery draft restored.', 'success');
      } else {
        notify('The draft could not be saved; it is still available.', 'error');
      }
    } catch (cause) {
      notify(
        cause instanceof Error ? cause.message : 'Could not restore the recovery draft.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    discardDraft();
    notify('Recovery draft discarded.', 'info');
  };

  return (
    <>
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/30 bg-warning/5 px-4 py-2 text-[11px] text-warning print:hidden"
      >
        <Icon name="warning" size={13} />
        <span className="font-medium">
          A recovery draft from an earlier failed save is available.
        </span>
        <span className="min-w-0 flex-1 truncate text-secondary">
          It may contain edits that never reached this browser’s storage. Restoring replaces the
          copy saved here.
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy}
          onClick={() => setConfirmRestore(true)}
        >
          Restore
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={download}>
          Download
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={discard}>
          Discard
        </button>
      </div>
      <ConfirmDialog
        open={confirmRestore}
        title="Restore this recovery draft?"
        message="It will replace the copy saved in this browser. Download the current copy first if you need it."
        confirmLabel="Restore draft"
        danger
        onConfirm={() => {
          setConfirmRestore(false);
          void restore();
        }}
        onCancel={() => setConfirmRestore(false)}
      />
    </>
  );
}
