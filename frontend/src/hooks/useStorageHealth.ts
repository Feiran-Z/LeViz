import { useEffect, useMemo, useState } from 'react';
import {
  readLastBackupAt,
  subscribeLastBackupAt,
} from '../lib/backup';
import {
  getStorageEstimate,
  getStoragePersistence,
  subscribeStoragePersistence,
  type StoragePersistenceState,
  type StorageUsageEstimate,
} from '../lib/storage';
import {
  readReminderSnooze,
  REMINDER_SNOOZE_MS,
  storageReminderDecision,
  writeReminderSnooze,
  type StorageReminderDecision,
} from '../lib/storageHealth';

interface StorageHealthSnapshot {
  persistence: StoragePersistenceState | null;
  estimate: StorageUsageEstimate | null;
  lastBackupAt: string | null;
  snoozedUntil: number | null;
}

const EMPTY_SNAPSHOT: StorageHealthSnapshot = {
  persistence: null,
  estimate: null,
  lastBackupAt: null,
  snoozedUntil: null,
};

export function useStorageHealth(lessonCount: number): {
  reminder: StorageReminderDecision;
  snooze: () => void;
} {
  const [snapshot, setSnapshot] = useState<StorageHealthSnapshot>(EMPTY_SNAPSHOT);

  useEffect(() => {
    let alive = true;
    const read = async () => {
      const [persistence, estimate] = await Promise.all([
        getStoragePersistence(),
        getStorageEstimate(),
      ]);
      if (!alive) return;
      setSnapshot({
        persistence,
        estimate,
        lastBackupAt: readLastBackupAt(),
        snoozedUntil: readReminderSnooze(),
      });
    };
    void read();
    const unsubscribePersistence = subscribeStoragePersistence(() => void read());
    const unsubscribeBackup = subscribeLastBackupAt(() => {
      if (alive) {
        setSnapshot((current) => ({ ...current, lastBackupAt: readLastBackupAt() }));
      }
    });
    const onFocus = () => void read();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void read();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      unsubscribePersistence();
      unsubscribeBackup();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const reminder = useMemo(
    () =>
      storageReminderDecision({
        persistence: snapshot.persistence,
        usage: snapshot.estimate?.usage ?? null,
        quota: snapshot.estimate?.quota ?? null,
        lessonCount,
        lastBackupAt: snapshot.lastBackupAt,
        snoozedUntil: snapshot.snoozedUntil,
        now: Date.now(),
      }),
    [lessonCount, snapshot],
  );

  const snooze = () => {
    const until = Date.now() + REMINDER_SNOOZE_MS;
    writeReminderSnooze(until);
    setSnapshot((current) => ({ ...current, snoozedUntil: until }));
  };

  return { reminder, snooze };
}
