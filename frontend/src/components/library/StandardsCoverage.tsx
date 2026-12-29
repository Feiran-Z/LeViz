import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { buildStandardsCoverage } from '../../domain/standardsCoverage';
import type { LessonSummary } from '../../domain/types';
import { formatShortDate } from '../../lib/format';
import { Icon } from '../ui/Icons';

function CoverageLesson({
  lesson,
  unitNames,
}: {
  lesson: LessonSummary;
  unitNames: Map<string, string>;
}) {
  const ready = lesson.readiness?.ready !== false;
  const unitName = lesson.unitId ? unitNames.get(lesson.unitId) : undefined;
  return (
    <Link
      to={`/lessons/${lesson.id}`}
      className="flex min-w-0 items-center gap-2 rounded border border-default bg-surface px-2 py-1.5 text-xs hover:border-strong"
      title={lesson.title}
    >
      <Icon
        name={ready ? 'check' : 'warning'}
        size={11}
        className={ready ? 'text-accent-primary' : 'text-warning'}
      />
      <span className="min-w-0 flex-1 truncate font-medium">
        {lesson.title || 'Untitled lesson'}
      </span>
      {lesson.lessonDate ? (
        <span className="shrink-0 text-[10px] text-secondary">
          {formatShortDate(lesson.lessonDate)}
        </span>
      ) : null}
      {unitName ? (
        <span className="hidden shrink-0 rounded-full bg-chip px-1.5 py-0.5 text-[10px] text-chip sm:inline">
          {unitName}
        </span>
      ) : null}
    </Link>
  );
}

export function StandardsCoverage({
  summaries,
  unitNames,
}: {
  summaries: LessonSummary[];
  unitNames: Map<string, string>;
}) {
  const coverage = useMemo(() => buildStandardsCoverage(summaries), [summaries]);

  if (summaries.length === 0) {
    return (
      <div className="card px-5 py-8 text-center">
        <p className="text-sm font-medium">No lessons match the current view.</p>
        <p className="mt-1 text-xs text-secondary">
          Adjust the filters or add a lesson to see standards coverage.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-default bg-surface px-4 py-3">
        <p className="text-sm font-medium">Planned coverage</p>
        <p className="mt-1 text-xs text-secondary">
          Standards are grouped from the lessons in the current view. This shows what is
          planned, not what has been taught.
        </p>
      </div>

      {coverage.groups.length === 0 ? (
        <div className="card px-5 py-8 text-center">
          <p className="text-sm font-medium">No standards are attached to these lessons.</p>
          <p className="mt-1 text-xs text-secondary">
            Add standards in a lesson&rsquo;s Planning dialog to see coverage here.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {coverage.groups.map((group) => (
            <section key={group.key} className="card min-w-0 p-4">
              <div className="mb-3 flex items-start justify-between gap-3">
                <h2 className="min-w-0 break-words text-sm font-semibold">{group.label}</h2>
                <span className="shrink-0 rounded-full bg-chip px-2 py-0.5 text-[11px] font-medium text-chip">
                  {group.lessons.length}{' '}
                  {group.lessons.length === 1 ? 'lesson' : 'lessons'}
                </span>
              </div>
              <div className="space-y-1.5">
                {group.lessons.map((lesson) => (
                  <CoverageLesson key={lesson.id} lesson={lesson} unitNames={unitNames} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <section className="card min-w-0 p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Lessons without standards</h2>
            <p className="mt-0.5 text-xs text-secondary">
              Useful places to add a standard before sharing or reviewing the unit.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-chip px-2 py-0.5 text-[11px] font-medium text-chip">
            {coverage.lessonsWithoutStandards.length}
          </span>
        </div>
        {coverage.lessonsWithoutStandards.length === 0 ? (
          <p className="text-xs text-secondary">
            Every lesson in this view has at least one standard.
          </p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {coverage.lessonsWithoutStandards.map((lesson) => (
              <CoverageLesson key={lesson.id} lesson={lesson} unitNames={unitNames} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
