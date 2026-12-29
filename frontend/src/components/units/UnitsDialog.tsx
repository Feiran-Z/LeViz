import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { LessonUnit } from '../../domain/types';
import { formatMinutes } from '../../lib/format';
import { useLibraryStore } from '../../stores/libraryStore';
import { useUiStore } from '../../stores/uiStore';
import { useUnitStore } from '../../stores/unitStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icons';

export function UnitsDialog({
  open,
  onClose,
  initialEditId = null,
}: {
  open: boolean;
  onClose: () => void;
  initialEditId?: string | null;
}) {
  const units = useUnitStore((state) => state.units);
  const status = useUnitStore((state) => state.status);
  const error = useUnitStore((state) => state.error);
  const refresh = useUnitStore((state) => state.refresh);
  const create = useUnitStore((state) => state.create);
  const update = useUnitStore((state) => state.update);
  const remove = useUnitStore((state) => state.remove);
  const summaries = useLibraryStore((state) => state.summaries);
  const notify = useUiStore((state) => state.notify);

  const [editing, setEditing] = useState<LessonUnit | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<LessonUnit | null>(null);
  const appliedInitial = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      appliedInitial.current = null;
      return;
    }
    void refresh();
    setEditing(null);
    setName('');
    setDescription('');
    setFormError(null);
    setDeleting(null);
    setBusy(false);
  }, [open, refresh]);

  useEffect(() => {
    if (!open || !initialEditId || !units) return;
    if (appliedInitial.current === initialEditId) return;
    const unit = units.find((item) => item.id === initialEditId);
    if (!unit) return;
    appliedInitial.current = initialEditId;
    setEditing(unit);
    setName(unit.name);
    setDescription(unit.description);
  }, [open, initialEditId, units]);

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
    setName('');
    setDescription('');
    setFormError(null);
  }

  function startEdit(unit: LessonUnit) {
    setEditing(unit);
    setName(unit.name);
    setDescription(unit.description);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      if (editing) {
        await update(editing.id, { name, description });
        notify('Unit updated.', 'success');
      } else {
        await create(name, description);
        notify('Unit created.', 'success');
      }
      startCreate();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not save the unit.');
    } finally {
      setBusy(false);
    }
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
          aria-labelledby="units-dialog-title"
          className="relative flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg border border-default bg-elevated p-5 shadow-xl"
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 id="units-dialog-title" className="text-lg font-semibold">
                Units
              </h2>
              <p className="text-xs text-secondary">
                Group lessons into a unit. Lessons keep their own copy of the link.
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              disabled={busy}
              aria-label="Close units"
            >
              <Icon name="x" />
            </button>
          </div>

          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto md:grid-cols-[1fr_1.2fr]">
            <div className="min-w-0">
              {status === 'loading' && units === null ? (
                <p className="py-4 text-sm text-secondary">Loading units…</p>
              ) : units && units.length === 0 ? (
                <p className="py-4 text-sm text-secondary">
                  No units yet. Create one to start grouping lessons.
                </p>
              ) : (
                <ul>
                  {units?.map((unit) => {
                    const lessons = (summaries ?? []).filter(
                      (summary) => summary.unitId === unit.id,
                    );
                    const minutes = lessons.reduce(
                      (total, summary) => total + summary.durationMin,
                      0,
                    );
                    return (
                      <li
                        key={unit.id}
                        className="flex items-start justify-between gap-2 border-b border-default py-2 last:border-b-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{unit.name}</p>
                          {unit.description ? (
                            <p className="mt-0.5 line-clamp-2 text-xs text-secondary">
                              {unit.description}
                            </p>
                          ) : null}
                          <p className="mt-0.5 text-[11px] text-secondary">
                            {summaries === null
                              ? 'Counting lessons…'
                              : `${lessons.length} ${lessons.length === 1 ? 'lesson' : 'lessons'} · ${formatMinutes(minutes)}`}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            className="icon-btn h-6 w-6"
                            aria-label={`Edit ${unit.name}`}
                            title="Edit unit"
                            onClick={() => startEdit(unit)}
                          >
                            <Icon name="pencil" size={12} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn h-6 w-6 hover:text-danger"
                            aria-label={`Delete ${unit.name}`}
                            title="Delete unit"
                            onClick={() => setDeleting(unit)}
                          >
                            <Icon name="trash" size={12} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
            </div>

            <form
              className="min-w-0 rounded-md border border-default p-3"
              onSubmit={handleSubmit}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="section-label">{editing ? 'Edit unit' : 'New unit'}</p>
                {editing ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={startCreate}>
                    New unit
                  </button>
                ) : null}
              </div>
              <label className="label" htmlFor="unit-name">
                Name
              </label>
              <input
                id="unit-name"
                className="input"
                value={name}
                maxLength={80}
                placeholder="e.g. Probability"
                onChange={(event) => setName(event.target.value)}
              />
              <label className="label mt-3" htmlFor="unit-description">
                Description <span className="font-normal">(optional)</span>
              </label>
              <textarea
                id="unit-description"
                className="textarea"
                rows={3}
                value={description}
                maxLength={2000}
                placeholder="What this unit covers, and for whom."
                onChange={(event) => setDescription(event.target.value)}
              />
              {formError ? (
                <p role="alert" className="mt-2 text-xs text-danger">
                  {formError}
                </p>
              ) : null}
              <div className="mt-3 flex justify-end gap-2">
                {editing ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={startCreate}
                    disabled={busy}
                  >
                    Cancel
                  </button>
                ) : null}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : editing ? 'Save unit' : 'Create unit'}
                </button>
              </div>
            </form>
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
        title={`Delete ${deleting?.name ?? 'unit'}?`}
        message="Lessons in this unit stay in your library and will show no unit."
        confirmLabel="Delete unit"
        danger
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (!target) return;
          void remove(target.id)
            .then(() => {
              if (editing?.id === target.id) startCreate();
              notify('Unit deleted.', 'info');
            })
            .catch((cause) =>
              notify(
                cause instanceof Error ? cause.message : 'Could not delete the unit.',
                'error',
              ),
            );
        }}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
