import { normalizePlanningText } from './planningMetadata';
import type {
  DateFilter,
  LessonSort,
  LessonSummary,
  LibraryView,
  ReadinessFilter,
  UnitFilter,
} from './types';

/** `all`, the no-class sentinel, or a specific class id. */
export type ClassFilter = 'all' | 'none' | (string & {});

export interface LessonListFilter {
  query: string;
  classId: ClassFilter;
  unitId: UnitFilter;
  tag: string | null;
  standard: string | null;
  date: DateFilter;
  readiness: ReadinessFilter;
  sort: LessonSort;
}

export interface LibraryRouteState {
  filter: LessonListFilter;
  view: LibraryView;
  /** Normalized local month key, `YYYY-MM`. */
  month: string;
}

export const DATE_FILTERS: DateFilter[] = [
  'all',
  'scheduled',
  'unscheduled',
  'this-week',
  'this-month',
];
export const READINESS_FILTERS: ReadinessFilter[] = ['all', 'ready', 'needs-review'];
export const LESSON_SORTS: LessonSort[] = ['updated', 'lesson-date', 'title', 'readiness'];
export const LIBRARY_VIEWS: LibraryView[] = ['list', 'calendar', 'standards'];

export function defaultLessonListFilter(): LessonListFilter {
  return {
    query: '',
    classId: 'all',
    unitId: 'all',
    tag: null,
    standard: null,
    date: 'all',
    readiness: 'all',
    sort: 'updated',
  };
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function localDate(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function isMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function dateMatchesFilter(
  lessonDate: string | null,
  filter: DateFilter,
  today: Date,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'scheduled') return lessonDate !== null;
  if (filter === 'unscheduled') return lessonDate === null;
  if (lessonDate === null) return false;

  if (filter === 'this-month') {
    const date = localDate(lessonDate);
    if (!date) return false;
    return monthKey(date) === monthKey(today);
  }

  const todayDate = localDate(dateKey(today));
  if (!todayDate) return false;
  const mondayOffset = (todayDate.getDay() + 6) % 7;
  const start = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate() - mondayOffset,
  );
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return lessonDate >= dateKey(start) && lessonDate <= dateKey(end);
}

function normalizedKey(value: string): string {
  return normalizePlanningText(value).toLowerCase();
}

/** Compare lessons by date: dated ascending, unscheduled last, title as tiebreak. */
export function compareByLessonDate(a: LessonSummary, b: LessonSummary): number {
  if (a.lessonDate && b.lessonDate) {
    const byDate = a.lessonDate.localeCompare(b.lessonDate);
    if (byDate !== 0) return byDate;
  } else if (a.lessonDate) {
    return -1;
  } else if (b.lessonDate) {
    return 1;
  }
  return a.title.localeCompare(b.title);
}

function isReady(summary: LessonSummary): boolean {
  return summary.readiness?.ready === true;
}

function sortLessonSummaries(summaries: LessonSummary[], sort: LessonSort): LessonSummary[] {
  const sorted = [...summaries];
  switch (sort) {
    case 'updated':
      sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      break;
    case 'lesson-date':
      sorted.sort(compareByLessonDate);
      break;
    case 'title':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'readiness':
      sorted.sort((a, b) => {
        const readiness = Number(isReady(a)) - Number(isReady(b));
        if (readiness !== 0) return readiness;
        return compareByLessonDate(a, b);
      });
      break;
  }
  return sorted;
}

/**
 * Apply every library filter together (AND across categories), then sort.
 *
 * A link to a class or unit that is not in the library counts as no class /
 * no unit, matching how unknown references are displayed.
 */
export function filterLessonSummaries(
  summaries: LessonSummary[],
  filter: LessonListFilter,
  knownClassIds: ReadonlySet<string>,
  knownUnitIds: ReadonlySet<string> = new Set(),
  today: Date = new Date(),
): LessonSummary[] {
  const needle = filter.query.trim().toLowerCase();
  const tagKey = filter.tag ? normalizedKey(filter.tag) : null;
  const standardKey = filter.standard ? normalizedKey(filter.standard) : null;

  const filtered = summaries.filter((summary) => {
    const matchesQuery = !needle || summary.title.toLowerCase().includes(needle);
    const matchesClass =
      filter.classId === 'all'
        ? true
        : filter.classId === 'none'
          ? !summary.classId || !knownClassIds.has(summary.classId)
          : summary.classId === filter.classId;
    const matchesUnit =
      filter.unitId === 'all'
        ? true
        : filter.unitId === 'none'
          ? !summary.unitId || !knownUnitIds.has(summary.unitId)
          : summary.unitId === filter.unitId;
    const matchesTag =
      tagKey === null || summary.tags.some((tag) => normalizedKey(tag) === tagKey);
    const matchesStandard =
      standardKey === null ||
      summary.standards.some((standard) => normalizedKey(standard) === standardKey);
    const matchesDate = dateMatchesFilter(summary.lessonDate, filter.date, today);
    const matchesReadiness =
      filter.readiness === 'all' ||
      (filter.readiness === 'ready' ? isReady(summary) : !isReady(summary));
    return (
      matchesQuery &&
      matchesClass &&
      matchesUnit &&
      matchesTag &&
      matchesStandard &&
      matchesDate &&
      matchesReadiness
    );
  });

  return sortLessonSummaries(filtered, filter.sort);
}

/** Normalize an untrusted/filter-state object into a valid filter. */
export function normalizeLessonListFilter(
  filter: Partial<LessonListFilter>,
  knownClassIds: ReadonlySet<string>,
  knownUnitIds: ReadonlySet<string>,
  knownTags?: ReadonlySet<string>,
  knownStandards?: ReadonlySet<string>,
): LessonListFilter {
  const defaults = defaultLessonListFilter();
  const classId =
    filter.classId === 'all' || filter.classId === 'none' || !filter.classId
      ? (filter.classId ?? 'all')
      : knownClassIds.has(filter.classId)
        ? filter.classId
        : 'none';
  const unitId =
    filter.unitId === 'all' || filter.unitId === 'none' || !filter.unitId
      ? (filter.unitId ?? 'all')
      : knownUnitIds.has(filter.unitId)
        ? filter.unitId
        : 'none';
  const tag = filter.tag && filter.tag.trim() ? normalizePlanningText(filter.tag) : null;
  const standard =
    filter.standard && filter.standard.trim() ? normalizePlanningText(filter.standard) : null;

  return {
    query: filter.query ?? defaults.query,
    classId,
    unitId,
    tag: tag && (!knownTags || knownTags.has(normalizedKey(tag))) ? tag : null,
    standard:
      standard && (!knownStandards || knownStandards.has(normalizedKey(standard)))
        ? standard
        : null,
    date: filter.date && DATE_FILTERS.includes(filter.date) ? filter.date : 'all',
    readiness:
      filter.readiness && READINESS_FILTERS.includes(filter.readiness)
        ? filter.readiness
        : 'all',
    sort: filter.sort && LESSON_SORTS.includes(filter.sort) ? filter.sort : 'updated',
  };
}

/** Normalize the `class` URL parameter into a usable filter. */
export function classFilterFromParam(
  value: string | null,
  knownClassIds: ReadonlySet<string>,
): ClassFilter {
  if (!value) return 'all';
  if (value === 'none') return 'none';
  return knownClassIds.has(value) ? value : 'none';
}

/** The `class` URL parameter for a filter; null means no parameter. */
export function classFilterToParam(filter: ClassFilter): string | null {
  return filter === 'all' ? null : filter;
}

/** Normalize the `unit` URL parameter into a usable filter. */
export function unitFilterFromParam(
  value: string | null,
  knownUnitIds: ReadonlySet<string>,
): UnitFilter {
  if (!value) return 'all';
  if (value === 'none') return 'none';
  return knownUnitIds.has(value) ? value : 'none';
}

/** The `unit` URL parameter for a filter; null means no parameter. */
export function unitFilterToParam(filter: UnitFilter): string | null {
  return filter === 'all' ? null : filter;
}

/** The label used to group a tag/standard consistently across filters and views. */
export function optionKey(value: string): string {
  return normalizedKey(value);
}

/** Distinct option labels from summaries, sorted case-insensitively. */
export function planningOptions(
  summaries: LessonSummary[],
  field: 'tags' | 'standards',
): string[] {
  const byKey = new Map<string, string>();
  for (const summary of summaries) {
    for (const value of summary[field]) {
      const normalized = normalizePlanningText(value);
      if (!normalized) continue;
      const key = normalized.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, normalized);
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

export function activeFilterCount(filter: LessonListFilter): number {
  return (
    (filter.tag ? 1 : 0) +
    (filter.standard ? 1 : 0) +
    (filter.date !== 'all' ? 1 : 0) +
    (filter.readiness !== 'all' ? 1 : 0)
  );
}

export function hasListingFilter(filter: LessonListFilter): boolean {
  return (
    filter.query.trim().length > 0 ||
    filter.classId !== 'all' ||
    filter.unitId !== 'all' ||
    activeFilterCount(filter) > 0
  );
}

/** Parse library URL state. Unknown class/unit ids normalize to `none`. */
export function parseLibraryRouteState(
  params: URLSearchParams,
  knownClassIds: ReadonlySet<string>,
  knownUnitIds: ReadonlySet<string>,
  today: Date = new Date(),
): LibraryRouteState {
  const dateValue = params.get('date');
  const readinessValue = params.get('readiness');
  const sortValue = params.get('sort');
  const viewValue = params.get('view');
  const monthValue = params.get('month');
  const tagValue = params.get('tag');
  const standardValue = params.get('standard');

  return {
    filter: {
      query: params.get('q') ?? '',
      classId: classFilterFromParam(params.get('class'), knownClassIds),
      unitId: unitFilterFromParam(params.get('unit'), knownUnitIds),
      tag: tagValue && tagValue.trim() ? normalizePlanningText(tagValue) : null,
      standard:
        standardValue && standardValue.trim() ? normalizePlanningText(standardValue) : null,
      date:
        dateValue && DATE_FILTERS.includes(dateValue as DateFilter)
          ? (dateValue as DateFilter)
          : 'all',
      readiness:
        readinessValue && READINESS_FILTERS.includes(readinessValue as ReadinessFilter)
          ? (readinessValue as ReadinessFilter)
          : 'all',
      sort:
        sortValue && LESSON_SORTS.includes(sortValue as LessonSort)
          ? (sortValue as LessonSort)
          : 'updated',
    },
    view:
      viewValue && LIBRARY_VIEWS.includes(viewValue as LibraryView)
        ? (viewValue as LibraryView)
        : 'list',
    month:
      monthValue && isMonthKey(monthValue) ? monthValue : monthKey(today),
  };
}

/** Serialize library URL state, omitting defaults. */
export function serializeLibraryRouteState(
  state: LibraryRouteState,
  today: Date = new Date(),
): URLSearchParams {
  const params = new URLSearchParams();
  const { filter } = state;
  if (filter.query) params.set('q', filter.query);
  if (filter.classId !== 'all') params.set('class', filter.classId);
  if (filter.unitId !== 'all') params.set('unit', filter.unitId);
  if (filter.tag) params.set('tag', filter.tag);
  if (filter.standard) params.set('standard', filter.standard);
  if (filter.date !== 'all') params.set('date', filter.date);
  if (filter.readiness !== 'all') params.set('readiness', filter.readiness);
  if (filter.sort !== 'updated') params.set('sort', filter.sort);
  if (state.view !== 'list') params.set('view', state.view);
  if (state.month !== monthKey(today)) params.set('month', state.month);
  return params;
}
