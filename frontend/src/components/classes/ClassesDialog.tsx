import { useEffect, useState } from 'react';
import type { ClassRoster } from '../../domain/types';
import { formatTimestamp } from '../../lib/format';
import { useClassRosterStore } from '../../stores/classRosterStore';
import { useUiStore } from '../../stores/uiStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icons';
import { ClassEditor } from './ClassEditor';

/** Create, edit, and delete reusable classes. Lessons keep their own roster snapshots. */
export function ClassesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const classes = useClassRosterStore((state) => state.classes);
  const status = useClassRosterStore((state) => state.status);
  const error = useClassRosterStore((state) => state.error);
  const refresh = useClassRosterStore((state) => state.refresh);
  const remove = useClassRosterStore((state) => state.remove);
  const notify = useUiStore((state) => state.notify);

  const [editing, setEditing] = useState<ClassRoster | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<ClassRoster | null>(null);

  useEffect(() => {
    if (!open) {
      setBusy(false);
      return;
    }
    void refresh();
    setEditing(null);
    setFormKey((key) => key + 1);
    setDeleting(null);
    setBusy(false);
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && !deleting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, deleting, onClose]);

  if (!open) return null;

  function startCreate() {
    setEditing(null);
    setFormKey((key) => key + 1);
  }

  function startEdit(classRoster: ClassRoster) {
    setEditing(classRoster);
    setFormKey((key) => key + 1);
  }

  return (
    <>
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
          aria-labelledby="classes-dialog-title"
          className="relative flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg border border-default bg-elevated p-5 shadow-xl"
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 id="classes-dialog-title" className="text-lg font-semibold">
                Classes
              </h2>
              <p className="text-xs text-secondary">
                Reusable rosters. Lessons keep a snapshot; refresh them from the Roster tab.
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              disabled={busy}
              aria-label="Close classes"
            >
              <Icon name="x" />
            </button>
          </div>

          <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[1fr_1.25fr]">
            <div className="min-h-0 overflow-y-auto">
              {status === 'loading' && classes === null ? (
                <p className="py-4 text-sm text-secondary">Loading classes…</p>
              ) : classes && classes.length === 0 ? (
                <p className="py-4 text-sm text-secondary">
                  No classes yet. Create one to reuse its roster across lessons.
                </p>
              ) : (
                <ul>
                  {classes?.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 border-b border-default py-2 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <p className="text-[11px] text-secondary">
                          {item.students.length}{' '}
                          {item.students.length === 1 ? 'student' : 'students'} · updated{' '}
                          {formatTimestamp(item.updatedAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          className="icon-btn h-6 w-6"
                          aria-label={`Edit ${item.name}`}
                          title="Edit class"
                          disabled={busy}
                          onClick={() => startEdit(item)}
                        >
                          <Icon name="pencil" size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn h-6 w-6 hover:text-danger"
                          aria-label={`Delete ${item.name}`}
                          title="Delete class"
                          disabled={busy}
                          onClick={() => setDeleting(item)}
                        >
                          <Icon name="trash" size={12} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
            </div>

            <div className="min-h-0 rounded-md border border-default p-3 md:overflow-y-auto">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="section-label">{editing ? 'Edit class' : 'New class'}</p>
                {editing ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={startCreate}
                    disabled={busy}
                  >
                    New class
                  </button>
                ) : null}
              </div>
              <ClassEditor
                key={`${editing?.id ?? 'new'}:${formKey}`}
                classId={editing?.id ?? null}
                initialName={editing?.name ?? ''}
                initialStudents={editing?.students ?? []}
                autoFocus={!editing}
                onSaved={(saved, mode) => {
                  notify(mode === 'edit' ? 'Class updated.' : 'Class created.', 'success');
                  setEditing(saved);
                  if (mode === 'create') setFormKey((key) => key + 1);
                }}
                onCancel={editing ? startCreate : undefined}
                onBusyChange={setBusy}
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Close
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? 'class'}?`}
        message="Lessons using this class keep their roster snapshots and will show the class as unavailable."
        confirmLabel="Delete class"
        danger
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (!target) return;
          void remove(target.id)
            .then(() => {
              if (editing?.id === target.id) startCreate();
              notify('Class deleted.', 'info');
            })
            .catch((cause) =>
              notify(
                cause instanceof Error ? cause.message : 'Could not delete the class.',
                'error',
              ),
            );
        }}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
