import { useEffect, useState } from 'react';
import {
  subscribeStorageLifecycle,
  type StorageLifecycleIssue,
} from '../../lib/storageLifecycle';
import { Icon } from '../ui/Icons';

const MESSAGES: Record<StorageLifecycleIssue, string> = {
  blocked:
    'Another LeViz tab is blocking a database upgrade. Close the other LeViz tabs, then reload.',
  blocking: 'LeViz was updated in another tab. Reload to continue.',
  terminated: 'The local database connection was closed. Reload to continue.',
};

/**
 * Once the IndexedDB connection is closed or terminated it cannot be reopened
 * in-process, so the only recovery is a reload. Say that, instead of inviting a
 * retry that is guaranteed to fail.
 */
export function StorageLifecycleBanner() {
  const [issue, setIssue] = useState<StorageLifecycleIssue | null>(null);

  useEffect(() => subscribeStorageLifecycle(setIssue), []);

  if (!issue) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-danger/30 bg-danger/5 px-4 py-2 text-[11px] text-danger print:hidden"
    >
      <Icon name="warning" size={13} />
      <span className="min-w-0 flex-1 font-medium">{MESSAGES[issue]}</span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => window.location.reload()}
      >
        Reload
      </button>
    </div>
  );
}
