import { useMemo, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import type { LessonSummary } from '../../domain/types';
import {
  WEEKDAY_LABELS,
  addMonths,
  currentMonthKey,
  formatMonthLabel,
  groupLessonsByDate,
  isWeekendColumn,
  monthGrid,
  parseDateKey,
  todayKey,
} from '../../lib/calendar';
import { formatShortDate } from '../../lib/format';
import { Icon } from '../ui/Icons';
import { ReadinessIndicator } from '../ui/ReadinessIndicator';

function longDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

function CalendarLessonChip({
  lesson,
  onEditDetails,
}: {
  lesson: LessonSummary;
  onEditDetails: (lesson: LessonSummary) => void;
}) {
  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', lesson.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      className="group flex items-center gap-0.5 rounded border border-default bg-surface px-1.5 py-1 text-[11px] leading-tight hover:border-strong"
      title={`${lesson.title}${lesson.lessonDate ? ` · ${formatShortDate(lesson.lessonDate)}` : ''}`}
    >
      <ReadinessIndicator readiness={lesson.readiness} compact size={10} className="mr-0.5" />
      <Link
        to={`/lessons/${lesson.id}`}
        className="min-w-0 flex-1 truncate font-medium"
        draggable={false}
      >
        {lesson.title || 'Untitled lesson'}
      </Link>
      <button
        type="button"
        className="icon-btn h-4 w-4 shrink-0 opacity-60 group-hover:opacity-100"
        aria-label={`Edit details for ${lesson.title}`}
        title="Edit details"
        onClick={() => onEditDetails(lesson)}
      >
        <Icon name="pencil" size={9} />
      </button>
    </div>
  );
}

export function LibraryCalendar({
  summaries,
  month,
  onMonthChange,
  onReschedule,
  onEditDetails,
}: {
  summaries: LessonSummary[];
  month: string;
  onMonthChange: (month: string) => void;
  onReschedule: (lessonId: string, date: string | null) => Promise<void> | void;
  onEditDetails: (lesson: LessonSummary) => void;
}) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const cells = useMemo(() => monthGrid(month), [month]);
  const { byDate, unscheduled } = useMemo(
    () => groupLessonsByDate(summaries),
    [summaries],
  );
  const today = todayKey();
  const currentMonth = currentMonthKey();
  function dropKey(kind: 'date' | 'unscheduled', dateKey: string | null) {
    return kind === 'unscheduled' ? 'unscheduled' : (dateKey ?? '');
  }

  function handleDragOver(
    event: DragEvent<HTMLElement>,
    kind: 'date' | 'unscheduled',
    dateKey: string | null,
  ) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const key = dropKey(kind, dateKey);
    if (dragOver !== key) setDragOver(key);
  }

  async function handleDrop(
    event: DragEvent<HTMLElement>,
    kind: 'date' | 'unscheduled',
    dateKey: string | null,
  ) {
    event.preventDefault();
    setDragOver(null);
    const id = event.dataTransfer.getData('text/plain');
    const summary = summaries.find((item) => item.id === id);
    if (!summary) return;
    const nextDate = kind === 'unscheduled' ? null : dateKey;
    if ((summary.lessonDate ?? null) === nextDate) return;
    await onReschedule(summary.id, nextDate);
  }

  const scheduled = summaries.length - unscheduled.length;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_250px]">
      <section className="card min-w-0 p-4" aria-label="Lesson calendar">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{formatMonthLabel(month)}</h2>
          <span className="text-xs text-secondary">
            {scheduled} scheduled · {unscheduled.length} unscheduled
          </span>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              className="icon-btn border border-default"
              aria-label="Previous month"
              onClick={() => onMonthChange(addMonths(month, -1))}
            >
              <Icon name="chevron-left" size={14} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onMonthChange(currentMonth)}
            >
              Today
            </button>
            <button
              type="button"
              className="icon-btn border border-default"
              aria-label="Next month"
              onClick={() => onMonthChange(addMonths(month, 1))}
            >
              <Icon name="chevron-right" size={14} />
            </button>
          </div>
        </div>
        <p className="mb-3 text-xs text-secondary">
          Drag a lesson to another day to reschedule it. Use the pencil to edit details
          without dragging.
        </p>

        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-default bg-default text-xs">
          {WEEKDAY_LABELS.map((label, index) => {
            const weekend = isWeekendColumn(index);
            return (
              <div
                key={label}
                className={`px-2 py-1.5 text-center text-[11px] font-semibold ${weekend ? 'bg-weekend-header text-weekend-text' : 'bg-surface text-secondary'}`}
              >
                {label}
              </div>
            );
          })}
          {cells.map((cell, index) => {
            const lessons = byDate.get(cell.dateKey) ?? [];
            const dragging = dragOver === cell.dateKey;
            const weekend = isWeekendColumn(index);
            return (
              <div
                key={cell.dateKey}
                className={`min-h-[118px] p-1.5 transition-colors ${weekend ? 'bg-weekend' : cell.inMonth ? 'bg-surface' : 'bg-canvas/40'} ${cell.dateKey === today ? 'ring-1 ring-inset ring-accent' : ''} ${dragging ? 'bg-accent/10' : ''}`}
                onDragOver={(event) => handleDragOver(event, 'date', cell.dateKey)}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setDragOver((key) => (key === cell.dateKey ? null : key));
                  }
                }}
                onDrop={(event) => void handleDrop(event, 'date', cell.dateKey)}
                aria-label={longDate(cell.dateKey)}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={`text-[11px] ${!cell.inMonth ? 'text-placeholder' : weekend ? 'text-weekend-text' : 'text-secondary'}`}
                  >
                    {cell.day}
                  </span>
                  {cell.dateKey === today ? (
                    <span className="text-[9px] font-semibold uppercase text-accent">
                      Today
                    </span>
                  ) : null}
                </div>
                <div className="space-y-1">
                  {lessons.map((lesson) => (
                    <CalendarLessonChip
                      key={lesson.id}
                      lesson={lesson}
                      onEditDetails={onEditDetails}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-secondary">
          Lessons dated outside this month are not shown in the grid; use the month
          arrows or the Unscheduled list.
        </p>
      </section>

      <aside
        className={`card min-w-0 p-4 ${dragOver === 'unscheduled' ? 'bg-accent/10' : ''}`}
        aria-label="Unscheduled lessons"
        onDragOver={(event) => handleDragOver(event, 'unscheduled', null)}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOver((key) => (key === 'unscheduled' ? null : key));
          }
        }}
        onDrop={(event) => void handleDrop(event, 'unscheduled', null)}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Unscheduled</h2>
          <span className="text-xs text-secondary">{unscheduled.length}</span>
        </div>
        <p className="mb-3 text-xs text-secondary">
          {unscheduled.length === 0
            ? 'Every lesson in this view has a date. Drag a dated lesson here to clear its date.'
            : 'Drag a lesson onto a day to schedule it.'}
        </p>
        <div className="space-y-1.5">
          {unscheduled.map((lesson) => (
            <CalendarLessonChip
              key={lesson.id}
              lesson={lesson}
              onEditDetails={onEditDetails}
            />
          ))}
        </div>
        <div className="mt-4 space-y-2 text-xs text-secondary">
          <p>
            <ReadinessIndicator readiness={{ ready: true, warnings: 0 }} size={11} />
          </p>
          <p>
            <ReadinessIndicator
              readiness={{ ready: false, warnings: 0 }}
              showCount={false}
              size={11}
            />
          </p>
        </div>
      </aside>
    </div>
  );
}
