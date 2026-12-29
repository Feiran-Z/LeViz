import { useEffect, useId, useState, type ReactNode } from 'react';
import type { ClassRoster, Student } from '../../domain/types';
import { Icon } from '../ui/Icons';
import { ClassEditor } from './ClassEditor';

export function ClassEditorDialog({
  open,
  onClose,
  title = 'New class',
  initialName = '',
  initialStudents = [],
  note,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  initialName?: string;
  initialStudents?: Student[];
  note?: ReactNode;
  onCreated?: (classRoster: ClassRoster) => void | Promise<void>;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setBusy(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
      <div
        className="absolute inset-0 bg-black/25"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="relative flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg border border-default bg-elevated p-5 shadow-xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={id} className="text-lg font-semibold">
            {title}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close class editor"
          >
            <Icon name="x" />
          </button>
        </div>
        {note ? (
          <div className="mb-3 rounded-md border border-default bg-page px-3 py-2 text-xs text-secondary">
            {note}
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <ClassEditor
            initialName={initialName}
            initialStudents={initialStudents}
            autoFocus
            onBusyChange={setBusy}
            onCancel={onClose}
            onSaved={async (roster) => {
              await onCreated?.(roster);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
