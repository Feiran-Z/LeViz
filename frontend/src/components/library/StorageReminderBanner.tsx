import type { StorageReminderDecision } from '../../lib/storageHealth';
import { Icon } from '../ui/Icons';

function messageFor(reminder: StorageReminderDecision): string {
  if (reminder.reason === 'pressure') {
    const percent = reminder.usageRatio === null
      ? null
      : Math.round(Math.min(1, reminder.usageRatio) * 100);
    return percent === null
      ? 'Browser storage is getting full. Back up your lessons to keep them safe.'
      : `Browser storage is ${percent}% full. Back up your lessons to keep them safe.`;
  }
  if (reminder.reason === 'unsupported') {
    return 'This browser cannot protect saved lessons from automatic cleanup. Back up your lessons.';
  }
  return 'Your browser may clear saved lessons to free space. Back up your lessons.';
}

export function StorageReminderBanner({
  reminder,
  onBackup,
  onLater,
}: {
  reminder: StorageReminderDecision;
  onBackup: () => void;
  onLater: () => void;
}) {
  if (!reminder.show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-warning/30 bg-warning/5 print:hidden"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2 text-[11px] text-primary">
        <Icon name="warning" size={13} className="shrink-0 text-warning" />
        <span className="min-w-0 flex-1">{messageFor(reminder)}</span>
        <button
          type="button"
          className="font-medium text-primary underline underline-offset-2 hover:text-accent"
          onClick={onBackup}
        >
          Back up all
        </button>
        <button
          type="button"
          className="font-medium text-secondary underline underline-offset-2 hover:text-accent"
          onClick={onLater}
        >
          Later
        </button>
      </div>
    </div>
  );
}
