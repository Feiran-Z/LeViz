import { useEffect, useState, type FormEvent } from 'react';
import { useUnitStore } from '../../stores/unitStore';
import { Icon } from '../ui/Icons';
import { LessonPlanningFields, type LessonPlanningValue } from './LessonPlanningFields';

export function LessonPlanningDialog({
  open,
  title,
  subtitle,
  initial,
  includeDate = true,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  initial: LessonPlanningValue;
  includeDate?: boolean;
  onClose: () => void;
  onSave: (value: LessonPlanningValue) => Promise<string | null> | string | null;
}) {
  const units = useUnitStore((state) => state.units);
  const refreshUnits = useUnitStore((state) => state.refresh);
  const [value, setValue] = useState<LessonPlanningValue>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue({
      ...initial,
      tags: [...initial.tags],
      standards: [...initial.standards],
    });
    setError(null);
    setBusy(false);
    void refreshUnits();
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, refreshUnits]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const problem = await onSave(value);
      if (problem) {
        setError(problem);
        return;
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save lesson details.');
    } finally {
      setBusy(false);
    }
  }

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
        aria-labelledby="lesson-planning-title"
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg border border-default bg-elevated p-5 shadow-xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="lesson-planning-title" className="text-lg font-semibold">
              {title}
            </h2>
            {subtitle ? <p className="text-xs text-secondary">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close planning dialog"
          >
            <Icon name="x" />
          </button>
        </div>
        <form className="min-h-0 flex-1 overflow-y-auto" onSubmit={handleSubmit}>
          <LessonPlanningFields
            value={value}
            onChange={setValue}
            units={units ?? []}
            includeDate={includeDate}
          />
          {error ? (
            <p role="alert" className="mt-3 text-xs text-danger">
              {error}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
