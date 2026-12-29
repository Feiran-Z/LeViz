import { useId, useState, type FormEvent } from 'react';
import type { ClassRoster, Student } from '../../domain/types';
import { useClassRosterStore } from '../../stores/classRosterStore';
import { StudentRosterEditor } from '../roster/StudentRosterEditor';

export function ClassEditor({
  classId = null,
  initialName = '',
  initialStudents = [],
  onSaved,
  onCancel,
  autoFocus = false,
  onBusyChange,
}: {
  classId?: string | null;
  initialName?: string;
  initialStudents?: Student[];
  onSaved: (classRoster: ClassRoster, mode: 'create' | 'edit') => void | Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const id = useId();
  const createFromStudents = useClassRosterStore((state) => state.createFromStudents);
  const update = useClassRosterStore((state) => state.update);
  const [name, setName] = useState(initialName);
  const [students, setStudents] = useState<Student[]>(() => structuredClone(initialStudents));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    onBusyChange?.(true);
    try {
      const saved = classId
        ? await update(classId, { name, students })
        : await createFromStudents(name, students);
      await onSaved(saved, classId ? 'edit' : 'create');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the class.');
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div>
        <label className="label" htmlFor={`${id}-name`}>
          Class name
        </label>
        <input
          id={`${id}-name`}
          className="input"
          value={name}
          maxLength={80}
          placeholder="e.g. Period 3"
          autoFocus={autoFocus}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div>
        <p className="section-label">Students</p>
        <div className="mt-1.5">
          <StudentRosterEditor
            students={students}
            onChange={setStudents}
            disabled={busy}
            emptyMessage="Add a student or paste a class list to build this class."
          />
        </div>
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
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : classId ? 'Save class' : 'Create class'}
        </button>
      </div>
    </form>
  );
}
