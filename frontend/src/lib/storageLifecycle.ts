export type StorageLifecycleIssue = 'blocked' | 'blocking' | 'terminated';

const listeners = new Set<(issue: StorageLifecycleIssue) => void>();

/** Called by the IndexedDB connection's lifecycle callbacks. */
export function notifyStorageLifecycle(issue: StorageLifecycleIssue): void {
  for (const listener of [...listeners]) {
    try {
      listener(issue);
    } catch {
      // A broken banner must not affect the database callbacks.
    }
  }
}

export function subscribeStorageLifecycle(
  listener: (issue: StorageLifecycleIssue) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
