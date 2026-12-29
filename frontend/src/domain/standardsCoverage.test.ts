import { describe, expect, it } from 'vitest';
import { buildStandardsCoverage } from './standardsCoverage';
import type { LessonSummary } from './types';

function summary(
  id: string,
  title: string,
  standards: string[],
  lessonDate: string | null = null,
): LessonSummary {
  return {
    id,
    title,
    classId: null,
    unitId: null,
    tags: [],
    standards,
    lessonDate,
    durationMin: 70,
    totalMinutes: 0,
    segmentCount: 0,
    studentCount: 0,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('buildStandardsCoverage', () => {
  it('groups case and whitespace variants using the first display label', () => {
    const coverage = buildStandardsCoverage([
      summary('a', 'First', [' CCSS.6.RP.A.1 ']),
      summary('b', 'Second', ['ccss.6.rp.a.1']),
    ]);
    expect(coverage.groups).toHaveLength(1);
    expect(coverage.groups[0]).toMatchObject({
      key: 'ccss.6.rp.a.1',
      label: 'CCSS.6.RP.A.1',
    });
    expect(coverage.groups[0]?.lessons.map((lesson) => lesson.id)).toEqual(['a', 'b']);
  });

  it('adds a lesson once even when it repeats a standard', () => {
    const coverage = buildStandardsCoverage([
      summary('a', 'Repeated', ['Math', 'math', ' MATH ']),
    ]);
    expect(coverage.groups).toHaveLength(1);
    expect(coverage.groups[0]?.lessons).toHaveLength(1);
    expect(coverage.lessonsWithoutStandards).toEqual([]);
  });

  it('sorts groups and lessons, with dated lessons before unscheduled ones', () => {
    const coverage = buildStandardsCoverage([
      summary('late', 'Zulu', ['Math'], '2026-12-30'),
      summary('early', 'Alpha', ['Math'], '2026-12-01'),
      summary('none', 'Unscheduled', ['Math']),
      summary('other', 'Other subject', ['Science'], '2026-12-02'),
    ]);
    expect(coverage.groups.map((group) => group.label)).toEqual(['Math', 'Science']);
    expect(coverage.groups[0]?.lessons.map((lesson) => lesson.id)).toEqual([
      'early',
      'late',
      'none',
    ]);
  });

  it('lists lessons with no usable standard separately', () => {
    const coverage = buildStandardsCoverage([
      summary('none', 'No standards', []),
      summary('blank', 'Blank standards', [' ', '']),
    ]);
    expect(coverage.groups).toEqual([]);
    expect(coverage.lessonsWithoutStandards.map((lesson) => lesson.id)).toEqual([
      'blank',
      'none',
    ]);
  });

  it('returns empty coverage for empty input', () => {
    expect(buildStandardsCoverage([])).toEqual({ groups: [], lessonsWithoutStandards: [] });
  });
});
