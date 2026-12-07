import { describe, expect, it } from 'vitest';
import {
  classFilterFromParam,
  classFilterToParam,
  filterLessonSummaries,
} from './libraryFilter';
import type { LessonSummary } from './types';

function summary(id: string, title: string, classId: string | null): LessonSummary {
  return {
    id,
    title,
    classId,
    lessonDate: null,
    durationMin: 70,
    totalMinutes: 0,
    segmentCount: 0,
    studentCount: 0,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

const lessons = [
  summary('1', 'Fractions review', 'class_a'),
  summary('2', '  Decimals  ', 'class_b'),
  summary('3', 'Ratios', null),
];
const known = new Set(['class_a']);

describe('filterLessonSummaries', () => {
  it('returns everything for an empty query and the all-classes filter', () => {
    const result = filterLessonSummaries(
      lessons,
      { query: '   ', classId: 'all' },
      known,
    );
    expect(result.map((item) => item.id)).toEqual(['1', '2', '3']);
  });

  it('matches titles case-insensitively after trimming the query', () => {
    expect(
      filterLessonSummaries(lessons, { query: '  FRACTIONS ', classId: 'all' }, known).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
  });

  it('matches an exact class link', () => {
    expect(
      filterLessonSummaries(lessons, { query: '', classId: 'class_a' }, known).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
  });

  it('treats null and unknown class links as no class', () => {
    expect(
      filterLessonSummaries(lessons, { query: '', classId: 'none' }, known).map(
        (item) => item.id,
      ),
    ).toEqual(['2', '3']);
  });

  it('combines the query and class filters with AND', () => {
    expect(
      filterLessonSummaries(lessons, { query: 'review', classId: 'class_a' }, known).map(
        (item) => item.id,
      ),
    ).toEqual(['1']);
    expect(
      filterLessonSummaries(lessons, { query: 'review', classId: 'none' }, known),
    ).toEqual([]);
  });

  it('preserves input order', () => {
    const reversed = [...lessons].reverse();
    expect(
      filterLessonSummaries(reversed, { query: '', classId: 'all' }, known).map(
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

  it('keeps a known class id and drops an unknown one', () => {
    expect(classFilterFromParam('class_a', known)).toBe('class_a');
    expect(classFilterFromParam('class_z', known)).toBe('all');
  });
});

describe('classFilterToParam', () => {
  it('maps all to no parameter and keeps the other values', () => {
    expect(classFilterToParam('all')).toBeNull();
    expect(classFilterToParam('none')).toBe('none');
    expect(classFilterToParam('class_a')).toBe('class_a');
  });
});
