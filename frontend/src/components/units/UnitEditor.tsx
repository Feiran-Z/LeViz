import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { LessonUnit } from '../../domain/types';
import { useUnitStore } from '../../stores/unitStore';

export function UnitEditor({
  unit = null,
  onSaved,
  onCancel,
  autoFocus = false,
  onBusyChange,
}: {
  unit?: LessonUnit | null;
  onSaved: (unit: LessonUnit, mode: 'create' | 'edit') => void | Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const id = useId();
  const create = useUnitStore((state) => state.create);
  const update = useUnitStore((state) => state.update);
  const [name, setName] = useState(unit?.name ?? '');
  const [description, setDescription] = useState(unit?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(unit?.name ?? '');
    setDescription(unit?.description ?? '');
    setError(null);
  }, [unit?.id]);

  async function handleSave() {
    if (busy) return;
    setBusy(true);
    setError(null);
    onBusyChange?.(true);
    try {
      const saved = unit
        ? await update(unit.id, { name, description })
        : await create(name, description);
      await onSaved(saved, unit ? 'edit' : 'create');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the unit.');
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const saveOnModEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void handleSave();
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor={`${id}-name`}>
          Name
        </label>
        <input
          id={`${id}-name`}
          className="input"
          value={name}
          maxLength={80}
          placeholder="e.g. Probability"
          autoFocus={autoFocus}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleSave();
            }
          }}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${id}-description`}>
          Description <span className="font-normal">(optional)</span>
        </label>
        <textarea
          id={`${id}-description`}
          className="textarea"
          rows={3}
          value={description}
          maxLength={2000}
          placeholder="What this unit covers, and for whom."
          onChange={(event) => setDescription(event.target.value)}
          onKeyDown={saveOnModEnter}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
        ) : null}
        <button type="button" className="btn btn-primary" onClick={() => void handleSave()} disabled={busy}>
          {busy ? 'Saving…' : unit ? 'Save unit' : 'Create unit'}
        </button>
      </div>
    </div>
  );
}
