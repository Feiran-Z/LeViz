import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../ui/Icons';

export interface NewFromLessonChoice {
  title: string;
  includeRoster: boolean;
}

export function NewFromLessonDialog({
  open,
  sourceTitle,
  studentCount,
  canIncludeRoster,
  initialTitle,
  onCancel,
  onCreate,
}: {
  open: boolean;
  sourceTitle: string;
  studentCount: number;
  canIncludeRoster: boolean;
  initialTitle: string;
  onCancel: () => void;
  onCreate: (choice: NewFromLessonChoice) => Promise<void>;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [includeRoster, setIncludeRoster] = useState(canIncludeRoster);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setIncludeRoster(canIncludeRoster);
    setError(null);
    setBusy(false);
  }, [open, initialTitle, canIncludeRoster]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel, busy]);

  if (!open) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Enter a lesson title.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate({ title: trimmed, includeRoster: canIncludeRoster ? includeRoster : false });
      onCancel();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the lesson.');
    } finally {
      setBusy(false);
    }
  };

  const rosterLabel =
    studentCount > 0
      ? `Copy class roster (${studentCount} ${studentCount === 1 ? 'student' : 'students'})`
      : 'Copy class roster';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
      <div
        className="absolute inset-0 bg-black/25"
        onClick={busy ? undefined : onCancel}
        aria-hidden="true"
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-from-dialog-title"
        onSubmit={submit}
        className="relative w-full max-w-sm rounded-lg border border-default bg-elevated p-5 shadow-xl"
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2 id="new-from-dialog-title" className="text-lg font-semibold">
            New lesson from “{sourceTitle}”
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            aria-label="Close dialog"
            disabled={busy}
          >
            <Icon name="x" />
          </button>
        </div>
        <p className="mb-4 text-sm text-secondary">
          Copies the flow, layouts, notes, and engagement. The date and seat assignments start
          fresh.
        </p>
        <label className="label" htmlFor="new-from-title">
          New lesson title
        </label>
        <input
          id="new-from-title"
          className="input"
          value={title}
          autoFocus
          required
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'new-from-error' : undefined}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(null);
          }}
        />
        {canIncludeRoster ? (
          <label className="mt-3 flex items-center gap-2 text-sm text-secondary">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={includeRoster}
              onChange={(event) => setIncludeRoster(event.target.checked)}
            />
            {rosterLabel}
          </label>
        ) : null}
        {error ? (
          <p id="new-from-error" className="mt-2 text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Create lesson
          </button>
        </div>
      </form>
    </div>
  );
}
