import { describe, expect, it } from 'vitest';
import {
  BACKUP_FRESH_MS,
  REMINDER_SNOOZE_MS,
  storageReminderDecision,
  type StorageReminderInput,
} from './storageHealth';

const NOW = Date.parse('2026-12-30T12:00:00.000Z');

function input(overrides: Partial<StorageReminderInput> = {}): StorageReminderInput {
  return {
    persistence: 'best-effort',
    usage: 10,
    quota: 100,
    lessonCount: 1,
    lastBackupAt: null,
    snoozedUntil: null,
    now: NOW,
    ...overrides,
  };
}

describe('storageReminderDecision', () => {
  it('never reminds with no lessons, even when storage is at risk', () => {
    expect(storageReminderDecision(input({ lessonCount: 0 })).show).toBe(false);
    expect(
      storageReminderDecision(input({ lessonCount: 0, usage: 99, quota: 100 })).show,
    ).toBe(false);
  });

  it('is quiet for persisted storage with comfortable usage', () => {
    const decision = storageReminderDecision(input({ persistence: 'persisted', usage: 10 }));
    expect(decision.show).toBe(false);
    expect(decision.reason).toBeNull();
    expect(decision.usageRatio).toBe(0.1);
  });

  it('explains unsupported storage', () => {
    const decision = storageReminderDecision(input({ persistence: 'unsupported' }));
    expect(decision.show).toBe(true);
    expect(decision.reason).toBe('unsupported');
  });

  it('explains best-effort storage', () => {
    const decision = storageReminderDecision(input());
    expect(decision.show).toBe(true);
    expect(decision.reason).toBe('best-effort');
  });

  it('prioritizes pressure at or above 80% even when persistence is granted', () => {
    const decision = storageReminderDecision(
      input({ persistence: 'persisted', usage: 800, quota: 1000 }),
    );
    expect(decision.show).toBe(true);
    expect(decision.reason).toBe('pressure');
    expect(decision.usageRatio).toBe(0.8);
  });

  it('treats missing or invalid estimates as advisory only', () => {
    expect(
      storageReminderDecision(input({ persistence: 'persisted', usage: null, quota: null })),
    ).toMatchObject({ show: false, usageRatio: null });
    expect(
      storageReminderDecision(
        input({ persistence: 'persisted', usage: Number.NaN, quota: -1 }),
      ),
    ).toMatchObject({ show: false, usageRatio: null });
    expect(
      storageReminderDecision(input({ usage: 50, quota: 0 })),
    ).toMatchObject({ show: true, reason: 'best-effort' });
  });

  it('suppresses reminders for 14 days after a backup', () => {
    const fresh = new Date(NOW - BACKUP_FRESH_MS + 1).toISOString();
    expect(storageReminderDecision(input({ lastBackupAt: fresh })).show).toBe(false);
    const stale = new Date(NOW - BACKUP_FRESH_MS).toISOString();
    expect(storageReminderDecision(input({ lastBackupAt: stale })).show).toBe(true);
  });

  it('treats an invalid backup timestamp as absent', () => {
    expect(storageReminderDecision(input({ lastBackupAt: 'not-a-date' })).show).toBe(true);
  });

  it('honors a future snooze but not an expired or invalid one', () => {
    expect(storageReminderDecision(input({ snoozedUntil: NOW + 1 })).show).toBe(false);
    expect(storageReminderDecision(input({ snoozedUntil: NOW })).show).toBe(true);
    expect(storageReminderDecision(input({ snoozedUntil: Number.NaN })).show).toBe(true);
    expect(REMINDER_SNOOZE_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
