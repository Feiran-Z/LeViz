import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  classFilterFromParam,
  classFilterToParam,
  defaultLessonListFilter,
  filterLessonSummaries,
  hasListingFilter,
  normalizeLessonListFilter,
  parseLibraryRouteState,
  planningOptions,
  serializeLibraryRouteState,
  unitFilterFromParam,
  unitFilterToParam,
} from './libraryFilter';
import type { LessonSummary } from './types';

function summary(
  id: string,
  title: string,
  classId: string | null,
  overrides: Partial<LessonSummary> = {},
): LessonSummary {
  return {
    id,
    title,
    classId,
    unitId: null,
    tags: [],
    standards: [],
    lessonDate: null,
    durationMin: 70,
    totalMinutes: 0,
    segmentCount: 0,
    studentCount: 0,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const lessons = [
  summary('1', 'Fractions review', 'class_a'),
  summary('2', '  Decimals  ', 'class_b'),
  summary('3', 'Ratios', null),
];
const known = new Set(['class_a']);

function filter(overrides: Partial<ReturnType<typeof defaultLessonListFilter>> = {}) {
  return { ...defaultLessonListFilter(), ...overrides };
}

describe('filterLessonSummaries', () => {
  it('returns everything for an empty query and the all-classes filter', () => {
    const result = filterLessonSummaries(
      lessons,
      filter({ query: '   ', classId: 'all' }),
      known,
    );
    expect(result.map((item) => item.id)).toEqual(['1', '2', '3']);
  });

  it('matches titles case-insensitively after trimming the query', () => {
    expect(
      filterLessonSummaries(lessons, filter({ query: '  FRACTIONS ', classId: 'all' }), known).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
  });

  it('matches an exact class link', () => {
    expect(
      filterLessonSummaries(lessons, filter({ query: '', classId: 'class_a' }), known).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
  });

  it('treats null and unknown class links as no class', () => {
    expect(
      filterLessonSummaries(lessons, filter({ query: '', classId: 'none' }), known).map(
        (item) => item.id,
      ),
    ).toEqual(['2', '3']);
  });

  it('combines the query and class filters with AND', () => {
    expect(
      filterLessonSummaries(lessons, filter({ query: 'review', classId: 'class_a' }), known).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
    expect(
      filterLessonSummaries(lessons, filter({ query: 'review', classId: 'none' }), known),
    ).toEqual([]);
  });

  it('preserves input order', () => {
    const reversed = [...lessons].reverse();
    expect(
      filterLessonSummaries(reversed, filter({ query: '', classId: 'all' }), known).map(
        (item) => item.id,
      ),
    ).toEqual(['3', '2', '1']);
  });
});

describe('classFilterFromParam', () => {
  it('maps a missing or empty parameter to all', () => {
    expect(classFilterFromParam(null, known)).toBe('all');
    expect(classFilterFromParam('', known)).toBe('all');
  });

  it('keeps the none sentinel', () => {
    expect(classFilterFromParam('none', known)).toBe('none');
  });

  it('keeps a known class id and turns an unknown one into none', () => {
    expect(classFilterFromParam('class_a', known)).toBe('class_a');
    expect(classFilterFromParam('class_z', known)).toBe('none');
  });
});

describe('classFilterToParam', () => {
  it('maps all to no parameter and keeps the other values', () => {
    expect(classFilterToParam('all')).toBeNull();
    expect(classFilterToParam('none')).toBe('none');
    expect(classFilterToParam('class_a')).toBe('class_a');
  });
});

describe('unit filters', () => {
  const knownUnits = new Set(['unit_a']);
  const withUnits = [
    summary('1', 'Algebra', 'class_a', { unitId: 'unit_a', tags: ['Math'], standards: ['CCSS'] }),
    summary('2', 'Orphan', 'class_b', { unitId: 'unit_missing' }),
    summary('3', 'Geometry', 'class_a'),
  ];

  it('filters by unit and treats missing or unknown references as no unit', () => {
    const byUnit = (unitId: 'all' | 'none' | string) =>
      filterLessonSummaries(withUnits, filter({ unitId }), known, knownUnits).map(
        (item) => item.id,
      );
    expect(byUnit('all')).toEqual(['1', '2', '3']);
    expect(byUnit('unit_a')).toEqual(['1']);
    expect(byUnit('none')).toEqual(['2', '3']);
    expect(unitFilterFromParam(null, knownUnits)).toBe('all');
    expect(unitFilterFromParam('unit_a', knownUnits)).toBe('unit_a');
    expect(unitFilterFromParam('unit_z', knownUnits)).toBe('none');
    expect(unitFilterToParam('all')).toBeNull();
    expect(unitFilterToParam('none')).toBe('none');
    expect(unitFilterToParam('unit_a')).toBe('unit_a');
  });

  it('matches tags and standards case-insensitively with search still title-only', () => {
    expect(
      filterLessonSummaries(withUnits, filter({ tag: '  mAtH ' }), known, knownUnits).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
    expect(
      filterLessonSummaries(withUnits, filter({ tag: 'Math' }), known, knownUnits).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
    expect(
      filterLessonSummaries(withUnits, filter({ standard: 'ccss' }), known, knownUnits).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
    expect(
      filterLessonSummaries(withUnits, filter({ query: 'Math' }), known, knownUnits),
    ).toEqual([]);
  });

  it('combines filters across categories with AND', () => {
    expect(
      filterLessonSummaries(
        withUnits,
        filter({ classId: 'class_a', unitId: 'unit_a', tag: 'math', standard: 'CCSS' }),
        known,
        knownUnits,
      ).map((item) => item.id),
    ).toEqual(['1']);
    expect(
      filterLessonSummaries(
        withUnits,
        filter({ classId: 'class_b', tag: 'math' }),
        known,
        knownUnits,
      ),
    ).toEqual([]);
  });
});

describe('date and readiness filters', () => {
  const today = new Date(2026, 11, 28, 12); // Monday, 2026-12-28
  const dated = [
    summary('sun', 'Sunday', 'class_a', { lessonDate: '2026-12-27' }),
    summary('mon', 'Monday', 'class_a', { lessonDate: '2026-12-28' }),
    summary('sat', 'Saturday', 'class_a', { lessonDate: '2027-01-02' }),
    summary('next-sun', 'Next Sunday', 'class_a', { lessonDate: '2027-01-03' }),
    summary('next-mon', 'Next Monday', 'class_a', { lessonDate: '2027-01-04' }),
    summary('jan', 'January', 'class_a', { lessonDate: '2027-01-15' }),
    summary('unscheduled', 'Unscheduled', null),
  ];
  const idsFor = (overrides: Parameters<typeof filter>[0]) =>
    filterLessonSummaries(dated, filter({ sort: 'lesson-date', ...overrides }), known, new Set(), today).map(
      (item) => item.id,
    );

  it('filters scheduled and unscheduled lessons', () => {
    expect(idsFor({ date: 'scheduled' })).toEqual([
      'sun',
      'mon',
      'sat',
      'next-sun',
      'next-mon',
      'jan',
    ]);
    expect(idsFor({ date: 'unscheduled' })).toEqual(['unscheduled']);
  });

  it('uses a Sunday-to-Saturday local week', () => {
    expect(idsFor({ date: 'this-week' })).toEqual(['sun', 'mon', 'sat']);
  });

  it('filters by the local month', () => {
    expect(idsFor({ date: 'this-month' })).toEqual(['sun', 'mon']);
  });

  it('treats missing readiness as needs review', () => {
    const withReadiness = [
      summary('ready', 'Ready', 'class_a', { readiness: { warnings: 0, ready: true } }),
      summary('review', 'Review', 'class_a', { readiness: { warnings: 2, ready: false } }),
      summary('unknown', 'Unknown', 'class_a'),
    ];
    const filterIds = (readiness: 'all' | 'ready' | 'needs-review') =>
      filterLessonSummaries(withReadiness, filter({ readiness }), known).map((item) => item.id);
    expect(filterIds('all')).toEqual(['ready', 'review', 'unknown']);
    expect(filterIds('ready')).toEqual(['ready']);
    expect(filterIds('needs-review')).toEqual(['review', 'unknown']);
  });
});

describe('sorting', () => {
  const rows = [
    summary('old', 'Zulu', 'class_a', { updatedAt: '2026-01-01T00:00:00.000Z', lessonDate: '2026-12-02' }),
    summary('new', 'Alpha', 'class_a', { updatedAt: '2026-02-01T00:00:00.000Z', lessonDate: '2026-12-01' }),
    summary('none', 'Middle', 'class_a', { updatedAt: '2026-01-15T00:00:00.000Z', readiness: { warnings: 0, ready: true } }),
  ];
  const sortedIds = (sort: 'updated' | 'lesson-date' | 'title' | 'readiness') =>
    filterLessonSummaries(rows, filter({ sort }), known).map((item) => item.id);

  it('supports updated, date, title, and readiness orders', () => {
    expect(sortedIds('updated')).toEqual(['new', 'none', 'old']);
    expect(sortedIds('lesson-date')).toEqual(['new', 'old', 'none']);
    expect(sortedIds('title')).toEqual(['new', 'none', 'old']);
    expect(sortedIds('readiness')).toEqual(['new', 'old', 'none']);
  });
});

describe('filter normalization and URL state', () => {
  const knownClasses = new Set(['class_a']);
  const knownUnits = new Set(['unit_a']);
  const knownTags = new Set(['math']);
  const knownStandards = new Set(['ccss']);
  const today = new Date(2026, 11, 28, 12);

  it('normalizes invalid filter fields and unknown references', () => {
    const normalized = normalizeLessonListFilter(
      {
        classId: 'class_unknown',
        unitId: 'unit_unknown',
        tag: '  MATH ',
        standard: ' ccss ',
        date: 'bad' as never,
        readiness: 'bad' as never,
        sort: 'bad' as never,
      },
      knownClasses,
      knownUnits,
      knownTags,
      knownStandards,
    );
    expect(normalized).toMatchObject({
      classId: 'none',
      unitId: 'none',
      tag: 'MATH',
      standard: 'ccss',
      date: 'all',
      readiness: 'all',
      sort: 'updated',
    });
  });

  it('drops unknown tag and standard filter values', () => {
    const normalized = normalizeLessonListFilter(
      { classId: 'all', unitId: 'all', tag: 'missing', standard: 'missing' },
      knownClasses,
      knownUnits,
      knownTags,
      knownStandards,
    );
    expect(normalized.tag).toBeNull();
    expect(normalized.standard).toBeNull();
  });

  it('parses and serializes the full library route state', () => {
    const params = new URLSearchParams(
      'q=fractions&class=class_a&unit=unit_a&tag=Math&standard=CCSS&date=this-week&readiness=ready&sort=title&view=calendar&month=2027-01',
    );
    const state = parseLibraryRouteState(params, knownClasses, knownUnits, today);
    expect(state).toEqual({
      filter: {
        query: 'fractions',
        classId: 'class_a',
        unitId: 'unit_a',
        tag: 'Math',
        standard: 'CCSS',
        date: 'this-week',
        readiness: 'ready',
        sort: 'title',
      },
      view: 'calendar',
      month: '2027-01',
    });
    expect(serializeLibraryRouteState(state, today).toString()).toBe(params.toString());
  });

  it('falls back for invalid route values and omits defaults on serialize', () => {
    const state = parseLibraryRouteState(
      new URLSearchParams(
        'class=missing&unit=missing&tag=+&standard=+&date=bad&readiness=bad&sort=bad&view=bad&month=2026-13',
      ),
      knownClasses,
      knownUnits,
      today,
    );
    expect(state.filter).toMatchObject({
      classId: 'none',
      unitId: 'none',
      tag: null,
      standard: null,
      date: 'all',
      readiness: 'all',
      sort: 'updated',
    });
    expect(state.view).toBe('list');
    expect(state.month).toBe('2026-12');
    expect(
      serializeLibraryRouteState(
        {
          filter: defaultLessonListFilter(),
          view: 'list',
          month: '2026-12',
        },
        today,
      ).toString(),
    ).toBe('');
  });
});

describe('planning options and active filter state', () => {
  it('lists distinct normalized tag and standard labels', () => {
    const rows = [
      summary('1', 'One', 'class_a', { tags: ['  Math ', 'math', 'Science'], standards: ['CCSS'] }),
      summary('2', 'Two', 'class_a', { tags: [' science ', 'Art'], standards: ['ccss'] }),
    ];
    expect(planningOptions(rows, 'tags')).toEqual(['Art', 'Math', 'Science']);
    expect(planningOptions(rows, 'standards')).toEqual(['CCSS']);
  });

  it('counts only active category filters and notices listing-level filters', () => {
    expect(activeFilterCount(defaultLessonListFilter())).toBe(0);
    const active = filter({ tag: 'Math', standard: 'CCSS', date: 'scheduled', readiness: 'ready' });
    expect(activeFilterCount(active)).toBe(4);
    expect(hasListingFilter(active)).toBe(true);
    expect(hasListingFilter(defaultLessonListFilter())).toBe(false);
    expect(hasListingFilter(filter({ classId: 'class_a' }))).toBe(true);
    expect(hasListingFilter(filter({ unitId: 'none' }))).toBe(true);
    expect(hasListingFilter(filter({ query: '  ' }))).toBe(false);
  });
});
