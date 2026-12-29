import { useState } from 'react';
import {
  addRosterStudent,
  addRosterStudents,
  addRosterTag,
  parseStudentNames,
  removeRosterStudent,
  removeRosterTag,
  renameRosterStudent,
  setRosterConstraint,
} from '../../domain/roster';
import type { Student } from '../../domain/types';
import { StudentEditorRow } from './StudentEditorRow';

export function StudentRosterEditor({
  students,
  onChange,
  disabled = false,
  emptyMessage = 'Add a student or paste a class list to build this roster.',
}: {
  students: Student[];
  onChange: (students: Student[]) => void;
  disabled?: boolean;
  emptyMessage?: string;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  function handleAdd() {
    const result = addRosterStudent(students, draft);
    if (!result.student) return;
    onChange(result.students);
    setDraft('');
    setNotice(null);
  }

  function handleBulkAdd() {
    const names = parseStudentNames(bulkText);
    const result = addRosterStudents(students, names);
    if (result.added === 0) {
      setNotice('No new names found. Enter names separated by commas or new lines.');
      return;
    }
    onChange(result.students);
    setBulkText('');
    setBulkOpen(false);
    setNotice(`Added ${result.added} ${result.added === 1 ? 'student' : 'students'}.`);
  }

  return (
    <div>
      <div className="flex gap-1.5">
        <input
          className="input h-8"
          placeholder="Add a student…"
          value={draft}
          aria-label="Add a student by name"
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleAdd();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm h-8"
          onClick={handleAdd}
          disabled={disabled || !draft.trim()}
        >
          Add
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          className="text-[11px] text-secondary underline-offset-2 hover:text-primary hover:underline"
          onClick={() => setBulkOpen((open) => !open)}
          disabled={disabled}
        >
          {bulkOpen ? 'Hide bulk paste' : 'Paste a class list'}
        </button>
        <span className="text-[10px] text-secondary">
          {students.length} {students.length === 1 ? 'student' : 'students'}
        </span>
      </div>
      {bulkOpen && (
        <div className="mt-2">
          <textarea
            className="textarea min-h-[72px] text-[12px]"
            placeholder="One name per line, or comma-separated"
            value={bulkText}
            aria-label="Paste names to add"
            disabled={disabled}
            onChange={(event) => setBulkText(event.target.value)}
          />
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setBulkOpen(false)}
              disabled={disabled}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={disabled || !bulkText.trim()}
              onClick={handleBulkAdd}
            >
              Add names
            </button>
          </div>
        </div>
      )}
      {notice ? (
        <p role="status" className="mt-2 text-[11px] text-secondary">
          {notice}
        </p>
      ) : null}
      {students.length === 0 ? (
        <div className="mt-3 rounded-md border border-dashed border-strong p-4 text-center">
          <p className="text-xs text-secondary">{emptyMessage}</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {students.map((student) => (
            <StudentEditorRow
              key={student.id}
              student={student}
              students={students}
              expanded={expandedId === student.id}
              disabled={disabled}
              onToggle={() =>
                setExpandedId((current) => (current === student.id ? null : student.id))
              }
              onRename={(name) => {
                const next = renameRosterStudent(students, student.id, name);
                if (next !== students) onChange(next);
              }}
              onRemove={() => {
                onChange(removeRosterStudent(students, student.id));
                setExpandedId((current) => (current === student.id ? null : current));
              }}
              onAddTag={(tag) => {
                const next = addRosterTag(students, student.id, tag);
                if (next !== students) onChange(next);
              }}
              onRemoveTag={(tag) => {
                const next = removeRosterTag(students, student.id, tag);
                if (next !== students) onChange(next);
              }}
              onSetConstraint={(kind, otherId, enabled) => {
                const next = setRosterConstraint(students, student.id, kind, otherId, enabled);
                if (next !== students) onChange(next);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
