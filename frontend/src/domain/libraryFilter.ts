import type { LessonSummary } from './types';

/** `all`, the no-class sentinel, or a specific class id. */
export type ClassFilter = 'all' | 'none' | (string & {});

export interface LessonListFilter {
  query: string;
  classId: ClassFilter;
}

/**
 * Apply the title search and class filter together. Order is preserved; the
 * repository has already sorted the summaries.
 *
 * A link to a class that is not in the library (deleted, imported, or
 * restored without its class) counts as no class.
 */
export function filterLessonSummaries(
  summaries: LessonSummary[],
  filter: LessonListFilter,
  knownClassIds: ReadonlySet<string>,
): LessonSummary[] {
  const needle = filter.query.trim().toLowerCase();

  return summaries.filter((summary) => {
    const matchesQuery = !needle || summary.title.toLowerCase().includes(needle);
    const matchesClass =
      filter.classId === 'all'
        ? true
        : filter.classId === 'none'
          ? !summary.classId || !knownClassIds.has(summary.classId)
          : summary.classId === filter.classId;
    return matchesQuery && matchesClass;
  });
}

/** Normalize the `class` URL parameter into a usable filter. */
export function classFilterFromParam(
  value: string | null,
  knownClassIds: ReadonlySet<string>,
): ClassFilter {
  if (value === 'none') return 'none';
  if (value && knownClassIds.has(value)) return value;
  return 'all';
}

/** The `class` URL parameter for a filter; null means no parameter. */
export function classFilterToParam(filter: ClassFilter): string | null {
  return filter === 'all' ? null : filter;
}
