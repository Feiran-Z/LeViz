/** Shared timestamp record for the last workspace backup in this browser. */

export const LAST_BACKUP_KEY = 'leviz-last-workspace-backup';

type BackupListener = () => void;
const backupListeners = new Set<BackupListener>();

function notifyBackup(): void {
  for (const listener of [...backupListeners]) {
    try {
      listener();
    } catch {
      // Listener isolation is enough for this tiny UI notification bus.
    }
  }
}

export function readLastBackupAt(): string | null {
  try {
    return window.localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

export function writeLastBackupAt(value: string): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, value);
  } catch {
    // Blocked storage: the timestamp just won't survive a reload.
  }
  notifyBackup();
}

export function subscribeLastBackupAt(listener: BackupListener): () => void {
  backupListeners.add(listener);
  return () => {
    backupListeners.delete(listener);
  };
}
