/** Browser storage protection for the local-only lesson library. */

export type StoragePersistenceState = 'persisted' | 'best-effort' | 'unsupported';

export interface StorageUsageEstimate {
  usage: number | null;
  quota: number | null;
}

type PersistenceListener = (state: StoragePersistenceState) => void;
const persistenceListeners = new Set<PersistenceListener>();

function storageManager(): StorageManager | null {
  return typeof navigator !== 'undefined' && navigator.storage ? navigator.storage : null;
}

function announcePersistence(state: StoragePersistenceState): void {
  for (const listener of [...persistenceListeners]) {
    try {
      listener(state);
    } catch {
      // One listener must not break storage protection for the others.
    }
  }
}

export function subscribeStoragePersistence(listener: PersistenceListener): () => void {
  persistenceListeners.add(listener);
  return () => {
    persistenceListeners.delete(listener);
  };
}

export async function getStoragePersistence(): Promise<StoragePersistenceState> {
  const storage = storageManager();
  if (!storage || typeof storage.persisted !== 'function') return 'unsupported';
  try {
    return (await storage.persisted()) ? 'persisted' : 'best-effort';
  } catch {
    return 'best-effort';
  }
}

/**
 * Ask the browser not to evict IndexedDB. Best called from a user gesture
 * (the preview gate) and safe to call again later.
 */
export async function requestPersistentStorage(): Promise<StoragePersistenceState> {
  const storage = storageManager();
  if (!storage || typeof storage.persist !== 'function') return 'unsupported';
  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) {
      announcePersistence('persisted');
      return 'persisted';
    }
    const state = (await storage.persist()) ? 'persisted' : 'best-effort';
    announcePersistence(state);
    return state;
  } catch {
    announcePersistence('best-effort');
    return 'best-effort';
  }
}

/**
 * Best-effort usage/quota for the local origin. Browsers may omit or pad
 * these numbers; the reminder treats them as advisory only.
 */
export async function getStorageEstimate(): Promise<StorageUsageEstimate | null> {
  const storage = storageManager();
  if (!storage || typeof storage.estimate !== 'function') return null;
  try {
    const estimate = await storage.estimate();
    const usage =
      typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)
        ? Math.max(0, estimate.usage)
        : null;
    const quota =
      typeof estimate.quota === 'number' &&
      Number.isFinite(estimate.quota) &&
      estimate.quota > 0
        ? estimate.quota
        : null;
    if (usage === null && quota === null) return null;
    return { usage, quota };
  } catch {
    return null;
  }
}
