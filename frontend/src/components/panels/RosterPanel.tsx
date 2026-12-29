import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import type { LayoutSegment, Student } from '../../domain/types';
import { resolveCanvasDrop } from '../../canvas/dropTarget';
import { initials } from '../../lib/format';
import { useLessonStore } from '../../stores/lessonStore';
import { useRosterStore } from '../../stores/rosterStore';
import { useUiStore } from '../../stores/uiStore';
import { redoRoster, undoRoster, useRosterHistory } from '../../hooks/useUndoRedo';
import { StudentEditorRow } from '../roster/StudentEditorRow';
import { Icon } from '../ui/Icons';
import { RosterClassSection } from './RosterClassSection';

function useActiveLayout(): LayoutSegment | null {
  const activeSegmentId = useUiStore((state) => state.activeSegmentId);
  return useLessonStore((state) => {
    if (!activeSegmentId) return null;
    const segment = state.lesson?.segments.find((candidate) => candidate.id === activeSegmentId);
    return segment && segment.kind === 'layout' ? segment : null;
  });
}

function DraggableStudentRow({
  student,
  students,
  expanded,
  onToggle,
  conflictMessages,
}: {
  student: Student;
  students: Student[];
  expanded: boolean;
  onToggle: () => void;
  conflictMessages: string[];
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `student:${student.id}`,
    data: { type: 'student', studentId: student.id, name: student.name },
  });

  const renameStudent = useRosterStore((state) => state.renameStudent);
  const removeStudent = useRosterStore((state) => state.removeStudent);
  const addTag = useRosterStore((state) => state.addTag);
  const removeTag = useRosterStore((state) => state.removeTag);
  const setConstraint = useRosterStore((state) => state.setConstraint);
  const removeStudentEverywhere = useLessonStore((state) => state.removeStudentEverywhere);
  const notify = useUiStore((state) => state.notify);

  const dragHandle = (
    <button
      type="button"
      className="flex h-7 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-full bg-chip text-[10px] font-semibold text-chip-text active:cursor-grabbing"
      aria-label={`Drag ${student.name} onto the canvas`}
      title="Drag onto a seat on the canvas"
      {...attributes}
      {...listeners}
    >
      {initials(student.name)}
    </button>
  );

  return (
    <StudentEditorRow
      student={student}
      students={students}
      expanded={expanded}
      onToggle={onToggle}
      conflictMessages={conflictMessages}
      dragHandle={dragHandle}
      rowRef={setNodeRef}
      isDragging={isDragging}
      onRename={(name) => renameStudent(student.id, name)}
      onRemove={() => {
        removeStudent(student.id);
        removeStudentEverywhere(student.id);
        notify(`${student.name} removed from the roster.`, 'info');
      }}
      onAddTag={(tag) => addTag(student.id, tag)}
      onRemoveTag={(tag) => removeTag(student.id, tag)}
      onSetConstraint={(kind, otherId, enabled) =>
        setConstraint(student.id, kind, otherId, enabled)
      }
    />
  );
}

export function RosterPanel() {
  const students = useRosterStore((state) => state.students);
  const addStudent = useRosterStore((state) => state.addStudent);
  const addStudents = useRosterStore((state) => state.addStudents);
  const assignStudent = useLessonStore((state) => state.assignStudent);
  const notify = useUiStore((state) => state.notify);
  const { canUndo, canRedo } = useRosterHistory();
  const layout = useActiveLayout();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [draggingName, setDraggingName] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const conflicts = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!layout) return map;
    for (const node of layout.canvas.nodes) {
      for (const studentId of node.assignedStudentIds) {
        const student = students.find((candidate) => candidate.id === studentId);
        if (!student) continue;
        for (const otherId of student.notWith) {
          if (!node.assignedStudentIds.includes(otherId)) continue;
          const other = students.find((candidate) => candidate.id === otherId);
          const messages = map.get(studentId) ?? [];
          messages.push(`Assigned with ${other?.name ?? 'a student'} but marked keep apart (${node.label}).`);
          map.set(studentId, messages);
        }
      }
    }
    return map;
  }, [layout, students]);

  const handleDragStart = (event: DragStartEvent) => {
    const name = event.active.data.current?.['name'];
    setDraggingName(typeof name === 'string' ? name : null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingName(null);
    const studentId = event.active.data.current?.['studentId'];
    if (typeof studentId !== 'string') return;

    // Hit-test the pointer, not the dragged chip's rect: the overlay is wider
    // than the avatar and its center drifts from where the teacher is pointing.
    const activator = event.activatorEvent;
    let clientX: number | null = null;
    let clientY: number | null = null;
    if (activator instanceof MouseEvent || activator instanceof PointerEvent) {
      clientX = activator.clientX + event.delta.x;
      clientY = activator.clientY + event.delta.y;
    } else if (activator instanceof TouchEvent) {
      const touch = activator.changedTouches[0] ?? activator.touches[0];
      if (touch) {
        clientX = touch.clientX + event.delta.x;
        clientY = touch.clientY + event.delta.y;
      }
    }
    if (clientX === null || clientY === null) {
      const rect = event.active.rect.current.translated;
      if (!rect) return;
      clientX = rect.left + rect.width / 2;
      clientY = rect.top + rect.height / 2;
    }

    const resolution = resolveCanvasDrop(clientX, clientY);
    if (!resolution) {
      notify('Drop a student onto a visible seat or station.', 'info');
      return;
    }
    const outcome = assignStudent(resolution.segmentId, resolution.nodeId, studentId);
    notify(outcome.message, outcome.ok ? (outcome.warning ? 'warning' : 'success') : 'error');
  };

  const handleAdd = () => {
    const created = addStudent(draft);
    if (created) setDraft('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
        <div>
          <h2 className="panel-title">Roster</h2>
          <p className="text-[11px] text-secondary">
            {students.length} {students.length === 1 ? 'student' : 'students'}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            className="icon-btn h-7 w-7"
            disabled={!canUndo}
            onClick={undoRoster}
            title="Undo roster change"
            aria-label="Undo roster change"
          >
            <Icon name="undo" size={14} />
          </button>
          <button
            type="button"
            className="icon-btn h-7 w-7"
            disabled={!canRedo}
            onClick={redoRoster}
            title="Redo roster change"
            aria-label="Redo roster change"
          >
            <Icon name="redo" size={14} />
          </button>
        </div>
      </div>

      <RosterClassSection />

      <div className="px-4 pb-2">
        <div className="flex gap-1.5">
          <input
            className="input h-8"
            placeholder="Add a student…"
            value={draft}
            aria-label="Add a student by name"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleAdd();
            }}
          />
          <button type="button" className="btn btn-secondary btn-sm h-8" onClick={handleAdd} disabled={!draft.trim()}>
            Add
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between">
          <button
            type="button"
            className="text-[11px] text-secondary underline-offset-2 hover:text-primary hover:underline"
            onClick={() => setBulkOpen((open) => !open)}
          >
            {bulkOpen ? 'Hide bulk paste' : 'Paste a class list'}
          </button>
          {layout ? (
            <span className="text-[10px] text-secondary">Drag a name onto a seat</span>
          ) : (
            <span className="text-[10px] text-secondary">Open a layout to place students</span>
          )}
        </div>
        {bulkOpen && (
          <div className="mt-2">
            <textarea
              className="textarea min-h-[72px] text-[12px]"
              placeholder={'One name per line, or comma-separated'}
              value={bulkText}
              aria-label="Paste names to add"
              onChange={(event) => setBulkText(event.target.value)}
            />
            <div className="mt-1.5 flex justify-end gap-1.5">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBulkOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!bulkText.trim()}
                onClick={() => {
                  const names = bulkText.split(/[\n,]+/).map((name) => name.trim()).filter(Boolean);
                  const added = addStudents(names);
                  setBulkText('');
                  setBulkOpen(false);
                  notify(`Added ${added} ${added === 1 ? 'student' : 'students'}.`, 'success');
                }}
              >
                Add names
              </button>
            </div>
          </div>
        )}
      </div>

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {students.length === 0 ? (
            <div className="rounded-md border border-dashed border-strong p-4 text-center">
              <p className="text-sm text-secondary">
                Add students here, then drag them onto seats — or generate groups from the Groups tab.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {students.map((student) => (
                <DraggableStudentRow
                  key={student.id}
                  student={student}
                  students={students}
                  expanded={expandedId === student.id}
                  onToggle={() => setExpandedId((current) => (current === student.id ? null : student.id))}
                  conflictMessages={conflicts.get(student.id) ?? []}
                />
              ))}
            </ul>
          )}
        </div>

        <DragOverlay dropAnimation={null}>
          {draggingName ? <span className="chip h-7 shadow-md">{draggingName}</span> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
