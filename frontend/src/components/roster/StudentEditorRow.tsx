import { useState, type ReactNode } from 'react';
import type { ConstraintKind } from '../../domain/roster';
import type { Student } from '../../domain/types';
import { initials } from '../../lib/format';
import { Icon } from '../ui/Icons';

export function StudentEditorRow({
  student,
  students,
  expanded,
  onToggle,
  onRename,
  onRemove,
  onAddTag,
  onRemoveTag,
  onSetConstraint,
  conflictMessages = [],
  dragHandle,
  rowRef,
  isDragging = false,
  disabled = false,
}: {
  student: Student;
  students: Student[];
  expanded: boolean;
  onToggle: () => void;
  onRename: (name: string) => void;
  onRemove: () => void;
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  onSetConstraint: (kind: ConstraintKind, otherId: string, enabled: boolean) => void;
  conflictMessages?: string[];
  /** The lesson roster supplies a dnd-kit drag handle; class editing omits it. */
  dragHandle?: ReactNode;
  rowRef?: (node: HTMLLIElement | null) => void;
  isDragging?: boolean;
  disabled?: boolean;
}) {
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(student.name);
  const [tagDraft, setTagDraft] = useState('');

  const others = students.filter((candidate) => candidate.id !== student.id);
  const together = student.togetherWith
    .map((id) => students.find((candidate) => candidate.id === id))
    .filter((value): value is Student => Boolean(value));
  const apart = student.notWith
    .map((id) => students.find((candidate) => candidate.id === id))
    .filter((value): value is Student => Boolean(value));

  const constraintOptions = (kind: ConstraintKind) => {
    const active = new Set(kind === 'notWith' ? student.notWith : student.togetherWith);
    return others.filter((candidate) => !active.has(candidate.id));
  };

  return (
    <li
      ref={rowRef}
      className={`rounded-md border bg-page transition-colors ${
        conflictMessages.length > 0
          ? 'border-warning/50'
          : expanded
            ? 'border-strong'
            : 'border-default'
      } ${isDragging ? 'opacity-60' : ''}`}
    >
      <div className="flex items-center gap-2 p-2">
        {dragHandle ?? (
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-chip text-[10px] font-semibold text-chip-text"
            aria-hidden="true"
          >
            {initials(student.name)}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {editingName ? (
            <input
              className="input h-6 px-1.5 text-[13px]"
              value={name}
              autoFocus
              disabled={disabled}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => {
                onRename(name);
                setEditingName(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setName(student.name);
                  setEditingName(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="flex w-full items-center gap-1.5 text-left"
              onClick={onToggle}
              aria-expanded={expanded}
            >
              <span className="truncate text-[13px] font-medium">{student.name}</span>
              {student.tags.length > 0 && (
                <span className="text-[10px] text-secondary">
                  {student.tags.length} {student.tags.length === 1 ? 'tag' : 'tags'}
                </span>
              )}
            </button>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {conflictMessages.length > 0 ? (
              <span className="flex items-center gap-1 text-[10px] text-warning">
                <Icon name="warning" size={10} />
                Constraint conflict on canvas
              </span>
            ) : null}
            {together.length > 0 ? (
              <span className="text-[10px] text-secondary">
                with {together.map((s) => s.name).join(', ')}
              </span>
            ) : null}
            {apart.length > 0 ? (
              <span className="text-[10px] text-secondary">
                apart from {apart.map((s) => s.name).join(', ')}
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          className="icon-btn h-6 w-6"
          title="Rename student"
          aria-label={`Rename ${student.name}`}
          disabled={disabled}
          onClick={() => {
            setName(student.name);
            setEditingName(true);
          }}
        >
          <Icon name="pencil" size={11} />
        </button>
        <button
          type="button"
          className="icon-btn h-6 w-6 hover:text-danger"
          title="Remove student"
          aria-label={`Remove ${student.name}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <Icon name="trash" size={11} />
        </button>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-default px-2.5 py-2.5">
          <div>
            <span className="section-label">Tags</span>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {student.tags.map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                  <button
                    type="button"
                    className="ml-1 text-placeholder hover:text-danger"
                    aria-label={`Remove tag ${tag}`}
                    disabled={disabled}
                    onClick={() => onRemoveTag(tag)}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                className="h-6 w-24 rounded-sm border border-default bg-page px-1.5 text-[11px] focus:border-accent focus:outline-none"
                placeholder="Add tag"
                value={tagDraft}
                disabled={disabled}
                onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onAddTag(tagDraft);
                    setTagDraft('');
                  }
                }}
              />
            </div>
          </div>

          <div>
            <span className="section-label">Together with</span>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {together.map((other) => (
                <span key={other.id} className="chip h-6">
                  {other.name}
                  <button
                    type="button"
                    className="text-secondary hover:text-danger"
                    aria-label={`Remove pairing with ${other.name}`}
                    disabled={disabled}
                    onClick={() => onSetConstraint('togetherWith', other.id, false)}
                  >
                    ×
                  </button>
                </span>
              ))}
              <select
                className="h-6 rounded-sm border border-default bg-page px-1 text-[11px]"
                value=""
                aria-label={`Pair ${student.name} with another student`}
                disabled={disabled}
                onChange={(event) => {
                  if (event.target.value) onSetConstraint('togetherWith', event.target.value, true);
                  event.target.value = '';
                }}
              >
                <option value="">Add…</option>
                {constraintOptions('togetherWith').map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="section-label">Keep apart from</span>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {apart.map((other) => (
                <span
                  key={other.id}
                  className="chip h-6 border border-warning/40 bg-transparent text-warning"
                >
                  {other.name}
                  <button
                    type="button"
                    className="hover:text-primary"
                    aria-label={`Remove separation from ${other.name}`}
                    disabled={disabled}
                    onClick={() => onSetConstraint('notWith', other.id, false)}
                  >
                    ×
                  </button>
                </span>
              ))}
              <select
                className="h-6 rounded-sm border border-default bg-page px-1 text-[11px]"
                value=""
                aria-label={`Keep ${student.name} apart from another student`}
                disabled={disabled}
                onChange={(event) => {
                  if (event.target.value) onSetConstraint('notWith', event.target.value, true);
                  event.target.value = '';
                }}
              >
                <option value="">Add…</option>
                {constraintOptions('notWith').map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {conflictMessages.map((message) => (
            <p key={message} className="flex items-start gap-1 text-[11px] text-warning">
              <Icon name="warning" size={11} className="mt-0.5 shrink-0" />
              {message}
            </p>
          ))}
        </div>
      )}
    </li>
  );
}
