import { normalizePlanningText } from './planningMetadata';
import { compareByLessonDate } from './libraryFilter';
import type { LessonSummary } from './types';

export interface StandardCoverageGroup {
  /** Lower-case normalized key used to merge spelling/case variants. */
  key: string;
  /** Display spelling preserved from the first lesson that mentions it. */
  label: string;
  lessons: LessonSummary[];
}

export interface StandardsCoverage {
  groups: StandardCoverageGroup[];
  lessonsWithoutStandards: LessonSummary[];
}

/**
 * Group planned lessons by normalized standard text. This is *planned*
 * coverage only; LeViz has no taught-state field.
 */
export function buildStandardsCoverage(summaries: LessonSummary[]): StandardsCoverage {
  const byKey = new Map<string, StandardCoverageGroup>();
  const without: LessonSummary[] = [];

  for (const summary of summaries) {
    const seenInLesson = new Set<string>();
    let hasStandard = false;
    for (const raw of summary.standards) {
      const label = normalizePlanningText(raw);
      if (!label) continue;
      const key = label.toLowerCase();
      if (seenInLesson.has(key)) continue;
      seenInLesson.add(key);
      hasStandard = true;
      let group = byKey.get(key);
      if (!group) {
        group = { key, label, lessons: [] };
        byKey.set(key, group);
      }
      group.lessons.push(summary);
    }
    if (!hasStandard) without.push(summary);
  }

  const groups = [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
  for (const group of groups) group.lessons.sort(compareByLessonDate);
  without.sort(compareByLessonDate);
  return { groups, lessonsWithoutStandards: without };
}
