import type { StoragePersistenceState } from './storage';

export type StorageReminderReason = 'unsupported' | 'best-effort' | 'pressure';

export const BACKUP_FRESH_MS = 14 * 24 * 60 * 60 * 1000;
export const REMINDER_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
export const STORAGE_PRESSURE_RATIO = 0.8;
export const STORAGE_REMINDER_SNOOZE_KEY = 'leviz-storage-reminder-snoozed-until';

export interface StorageReminderInput {
  persistence: StoragePersistenceState | null;
  usage: number | null;
  quota: number | null;
  lessonCount: number;
  lastBackupAt: string | null;
  snoozedUntil: number | null;
  now: number;
}

export interface StorageReminderDecision {
  show: boolean;
  reason: StorageReminderReason | null;
  usageRatio: number | null;
}

function timeValue(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function storageReminderDecision(input: StorageReminderInput): StorageReminderDecision {
  const usageRatio =
    input.usage !== null &&
    input.quota !== null &&
    Number.isFinite(input.usage) &&
    Number.isFinite(input.quota) &&
    input.quota > 0
      ? Math.max(0, input.usage / input.quota)
      : null;

  if (input.lessonCount <= 0 || input.persistence === null) {
    return { show: false, reason: null, usageRatio };
  }
  if (input.snoozedUntil !== null && input.snoozedUntil > input.now) {
    return { show: false, reason: null, usageRatio };
  }
  const lastBackup = timeValue(input.lastBackupAt);
  if (lastBackup !== null && input.now - lastBackup < BACKUP_FRESH_MS) {
    return { show: false, reason: null, usageRatio };
  }
  if (usageRatio !== null && usageRatio >= STORAGE_PRESSURE_RATIO) {
    return { show: true, reason: 'pressure', usageRatio };
  }
  if (input.persistence === 'unsupported') {
    return { show: true, reason: 'unsupported', usageRatio };
  }
  if (input.persistence === 'best-effort') {
    return { show: true, reason: 'best-effort', usageRatio };
  }
  return { show: false, reason: null, usageRatio };
}

export function readReminderSnooze(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_REMINDER_SNOOZE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeReminderSnooze(until: number): void {
  try {
    window.localStorage.setItem(STORAGE_REMINDER_SNOOZE_KEY, String(until));
  } catch {
    // Blocked storage: the reminder can return next visit; it is non-critical.
  }
}
