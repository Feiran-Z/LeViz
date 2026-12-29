import { useMemo, useState } from 'react';
import {
  DATE_FILTERS,
  LESSON_SORTS,
  LIBRARY_VIEWS,
  READINESS_FILTERS,
  activeFilterCount,
  hasListingFilter,
  optionKey,
  planningOptions,
  type LessonListFilter,
} from '../../domain/libraryFilter';
import type {
  ClassRoster,
  DateFilter,
  LessonSort,
  LessonSummary,
  LessonUnit,
  LibraryView,
  ReadinessFilter,
} from '../../domain/types';
import { Icon } from '../ui/Icons';

const DATE_LABELS: Record<DateFilter, string> = {
  all: 'Any date',
  scheduled: 'Scheduled',
  unscheduled: 'Unscheduled',
  'this-week': 'This week',
  'this-month': 'This month',
};
const READINESS_LABELS: Record<ReadinessFilter, string> = {
  all: 'Any readiness',
  ready: 'Ready to teach',
  'needs-review': 'Needs review',
};
const SORT_LABELS: Record<LessonSort, string> = {
  updated: 'Recently edited',
  'lesson-date': 'Lesson date',
  title: 'Title',
  readiness: 'Readiness',
};
const VIEW_LABELS: Record<LibraryView, string> = {
  list: 'List',
  calendar: 'Calendar',
  standards: 'Standards',
};

export function LibraryFilters({
  summaries,
  classes,
  units,
  filter,
  view,
  hasUnclassed,
  hasUnunit,
  onChange,
  onViewChange,
  onClear,
}: {
  summaries: LessonSummary[];
  classes: ClassRoster[] | null;
  units: LessonUnit[];
  filter: LessonListFilter;
  view: LibraryView;
  hasUnclassed: boolean;
  hasUnunit: boolean;
  onChange: (next: LessonListFilter) => void;
  onViewChange: (next: LibraryView) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const tags = useMemo(() => planningOptions(summaries, 'tags'), [summaries]);
  const standards = useMemo(() => planningOptions(summaries, 'standards'), [summaries]);
  const tagOptions =
    filter.tag && !tags.some((option) => optionKey(option) === optionKey(filter.tag!))
      ? [...tags, filter.tag]
      : tags;
  const standardOptions =
    filter.standard &&
    !standards.some((option) => optionKey(option) === optionKey(filter.standard!))
      ? [...standards, filter.standard]
      : standards;

  const activeCount = activeFilterCount(filter);
  const filtered = hasListingFilter(filter);
  const knownUnit = units.some((unit) => unit.id === filter.unitId);

  return (
    <div className="mb-5 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-md border border-default bg-surface p-0.5"
          role="group"
          aria-label="Library view"
        >
          {LIBRARY_VIEWS.map((item) => (
            <button
              key={item}
              type="button"
              className={`btn btn-sm ${view === item ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={view === item}
              onClick={() => onViewChange(item)}
            >
              {VIEW_LABELS[item]}
            </button>
          ))}
        </div>

        <div className="relative min-w-[180px] flex-1">
          <input
            className="input pr-8"
            placeholder="Search lessons…"
            aria-label="Search lessons"
            value={filter.query}
            onChange={(event) => onChange({ ...filter, query: event.target.value })}
          />
          {filter.query ? (
            <button
              type="button"
              className="icon-btn absolute right-0.5 top-0.5 h-7 w-7"
              aria-label="Clear search"
              onClick={() => onChange({ ...filter, query: '' })}
            >
              <Icon name="x" size={12} />
            </button>
          ) : null}
        </div>

        <select
          className="input w-auto max-w-[190px]"
          aria-label="Filter by class"
          value={filter.classId}
          onChange={(event) => onChange({ ...filter, classId: event.target.value })}
        >
          <option value="all">All classes</option>
          {hasUnclassed || filter.classId === 'none' ? (
            <option value="none">No class</option>
          ) : null}
          {classes?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        <select
          className="input w-auto max-w-[190px]"
          aria-label="Filter by unit"
          value={filter.unitId}
          onChange={(event) => onChange({ ...filter, unitId: event.target.value })}
        >
          <option value="all">All units</option>
          {hasUnunit || filter.unitId === 'none' ? (
            <option value="none">No unit</option>
          ) : null}
          {filter.unitId !== 'all' && filter.unitId !== 'none' && !knownUnit ? (
            <option value={filter.unitId}>No unit (unavailable)</option>
          ) : null}
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={`btn btn-secondary ${expanded ? 'btn-active' : ''}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          Filters{activeCount > 0 ? ` (${activeCount})` : ''}
        </button>
      </div>

      {expanded ? (
        <div className="grid gap-3 rounded-md border border-default bg-surface p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="label" htmlFor="filter-tag">
              Tag
            </label>
            <select
              id="filter-tag"
              className="input"
              value={filter.tag ?? ''}
              onChange={(event) =>
                onChange({ ...filter, tag: event.target.value || null })
              }
            >
              <option value="">Any tag</option>
              {tagOptions.map((item) => (
                <option key={optionKey(item)} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="filter-standard">
              Standard
            </label>
            <select
              id="filter-standard"
              className="input"
              value={filter.standard ?? ''}
              onChange={(event) =>
                onChange({ ...filter, standard: event.target.value || null })
              }
            >
              <option value="">Any standard</option>
              {standardOptions.map((item) => (
                <option key={optionKey(item)} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="filter-date">
              Date
            </label>
            <select
              id="filter-date"
              className="input"
              value={filter.date}
              onChange={(event) =>
                onChange({ ...filter, date: event.target.value as DateFilter })
              }
            >
              {DATE_FILTERS.map((item) => (
                <option key={item} value={item}>
                  {DATE_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="filter-readiness">
              Readiness
            </label>
            <select
              id="filter-readiness"
              className="input"
              value={filter.readiness}
              onChange={(event) =>
                onChange({ ...filter, readiness: event.target.value as ReadinessFilter })
              }
            >
              {READINESS_FILTERS.map((item) => (
                <option key={item} value={item}>
                  {READINESS_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="filter-sort">
              Sort
            </label>
            <select
              id="filter-sort"
              className="input"
              value={filter.sort}
              onChange={(event) =>
                onChange({ ...filter, sort: event.target.value as LessonSort })
              }
            >
              {LESSON_SORTS.map((item) => (
                <option key={item} value={item}>
                  {SORT_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {activeCount > 0 || filtered ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeCount > 0 ? (
            <span className="section-label mb-0">Active</span>
          ) : null}
          {filter.tag ? (
            <button
              type="button"
              className="tag gap-1"
              onClick={() => onChange({ ...filter, tag: null })}
              title="Remove tag filter"
            >
              Tag: {filter.tag} <Icon name="x" size={9} />
            </button>
          ) : null}
          {filter.standard ? (
            <button
              type="button"
              className="tag gap-1"
              onClick={() => onChange({ ...filter, standard: null })}
              title="Remove standard filter"
            >
              Standard: {filter.standard} <Icon name="x" size={9} />
            </button>
          ) : null}
          {filter.date !== 'all' ? (
            <button
              type="button"
              className="tag gap-1"
              onClick={() => onChange({ ...filter, date: 'all' })}
              title="Remove date filter"
            >
              Date: {DATE_LABELS[filter.date]} <Icon name="x" size={9} />
            </button>
          ) : null}
          {filter.readiness !== 'all' ? (
            <button
              type="button"
              className="tag gap-1"
              onClick={() => onChange({ ...filter, readiness: 'all' })}
              title="Remove readiness filter"
            >
              Readiness: {READINESS_LABELS[filter.readiness]} <Icon name="x" size={9} />
            </button>
          ) : null}
          {filtered ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
