import { describe, expect, it } from 'vitest';
import {
  addMonths,
  currentMonthKey,
  formatMonthLabel,
  groupLessonsByDate,
  isWeekendColumn,
  isValidDateKey,
  isValidMonthKey,
  localDateKey,
  monthGrid,
  monthKeyOf,
  parseDateKey,
  WEEKDAY_LABELS,
} from './calendar';
import type { LessonSummary } from '../domain/types';

function summary(id: string, title: string, lessonDate: string | null): LessonSummary {
  return {
    id,
    title,
    classId: null,
    unitId: null,
    tags: [],
    standards: [],
    lessonDate,
    durationMin: 70,
    totalMinutes: 0,
    segmentCount: 0,
    studentCount: 0,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('local calendar dates', () => {
  it('formats local dates without UTC conversion', () => {
    expect(localDateKey(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
    expect(localDateKey(new Date(2026, 11, 31, 23, 55))).toBe('2026-12-31');
    expect(localDateKey(new Date(2026, 2, 8, 12))).toBe('2026-03-08');
  });

  it('parses only real local date keys', () => {
    expect(parseDateKey('2024-02-29')?.getDate()).toBe(29);
    expect(parseDateKey('2025-02-29')).toBeNull();
    expect(parseDateKey('2026-13-01')).toBeNull();
    expect(parseDateKey('2026-2-1')).toBeNull();
    expect(isValidDateKey('2026-03-08')).toBe(true);
    expect(isValidDateKey('2026-03-08T00:00:00Z')).toBe(false);
  });

  it('validates and moves month keys across year boundaries', () => {
    expect(isValidMonthKey('2026-12')).toBe(true);
    expect(isValidMonthKey('2026-13')).toBe(false);
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-12', 13)).toBe('2028-01');
    expect(() => addMonths('2026-1', 1)).toThrow('Month must use YYYY-MM.');
    expect(monthKeyOf(new Date(2026, 11, 31))).toBe('2026-12');
    expect(currentMonthKey(new Date(2026, 0, 15))).toBe('2026-01');
    expect(formatMonthLabel('2026-12')).toContain('December');
    expect(formatMonthLabel('2026-12')).toContain('2026');
  });
});

describe('monthGrid', () => {
  it('builds a fixed six-week Sunday-first grid including adjacent days', () => {
    const cells = monthGrid('2026-12');
    expect(cells).toHaveLength(42);
    expect(cells[0]).toEqual({ dateKey: '2026-11-29', day: 29, inMonth: false });
    expect(cells[41]).toEqual({ dateKey: '2027-01-09', day: 9, inMonth: false });
    expect(cells.filter((cell) => cell.inMonth)).toHaveLength(31);
    expect(cells[2]?.dateKey).toBe('2026-12-01');
    const weekdays = cells.map((cell) => parseDateKey(cell.dateKey)?.getDay());
    expect(weekdays).toEqual(cells.map((_, index) => index % 7));
  });

  it('handles leap-year February', () => {
    const cells = monthGrid('2024-02');
    expect(cells[0]?.dateKey).toBe('2024-01-28');
    expect(cells[41]?.dateKey).toBe('2024-03-09');
    expect(cells.filter((cell) => cell.inMonth)).toHaveLength(29);
  });

  it('uses Sunday-to-Saturday labels and marks only the first and last columns as weekends', () => {
    expect(WEEKDAY_LABELS).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    expect([0, 1, 2, 3, 4, 5, 6, 7, 13].map(isWeekendColumn)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
  });
});

describe('groupLessonsByDate', () => {
  it('groups dated lessons and sorts every bucket and the unscheduled rail by title', () => {
    const grouped = groupLessonsByDate([
      summary('b', 'Beta', '2026-12-28'),
      summary('u2', 'Unscheduled Z', null),
      summary('a', 'Alpha', '2026-12-28'),
      summary('other', 'Other day', '2026-12-29'),
      summary('u1', 'Unscheduled A', null),
    ]);
    expect(grouped.byDate.get('2026-12-28')?.map((item) => item.id)).toEqual(['a', 'b']);
    expect(grouped.byDate.get('2026-12-29')?.map((item) => item.id)).toEqual(['other']);
    expect(grouped.unscheduled.map((item) => item.id)).toEqual(['u1', 'u2']);
  });
});
