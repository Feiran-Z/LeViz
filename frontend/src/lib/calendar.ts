import type { LessonSummary } from '../domain/types';

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Whether a zero-based Sunday-first grid column is a weekend. */
export function isWeekendColumn(columnIndex: number): boolean {
  const day = ((columnIndex % 7) + 7) % 7;
  return day === 0 || day === 6;
}

export interface CalendarCell {
  /** Local calendar date, `YYYY-MM-DD`. */
  dateKey: string;
  day: number;
  inMonth: boolean;
}

export interface LessonsByDate {
  byDate: Map<string, LessonSummary[]>;
  unscheduled: LessonSummary[];
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Format a local Date as `YYYY-MM-DD` without UTC conversion. */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Build a Date for a local date key, or null when the key is not a real date. */
export function parseDateKey(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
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

export function isValidDateKey(value: string): boolean {
  return parseDateKey(value) !== null;
}

/** Compare two local date keys lexicographically. */
export function compareDateKeys(a: string, b: string): number {
  return a.localeCompare(b);
}

export function currentMonthKey(today: Date = new Date()): string {
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
}

export function isValidMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function parts(month: string): { year: number; month: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new Error('Month must use YYYY-MM.');
  return { year: Number(match[1]), month: Number(match[2]) };
}

/** Move a month key by whole months, crossing year boundaries safely. */
export function addMonths(month: string, delta: number): string {
  const { year, month: monthNumber } = parts(month);
  const date = new Date(year, monthNumber - 1 + delta, 1);
  return monthKeyOf(date);
}

export function formatMonthLabel(month: string): string {
  const { year, month: monthNumber } = parts(month);
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(
    new Date(year, monthNumber - 1, 1),
  );
}

/**
 * A fixed six-week Sunday-first grid covering the month. Adjacent-month days
 * are included so the layout never shifts; cells are local calendar dates.
 */
export function monthGrid(month: string): CalendarCell[] {
  const { year, month: monthNumber } = parts(month);
  const first = new Date(year, monthNumber - 1, 1);
  const sundayOffset = first.getDay();
  const start = new Date(year, monthNumber - 1, 1 - sundayOffset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return {
      dateKey: localDateKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === monthNumber - 1,
    };
  });
}

export function todayKey(today: Date = new Date()): string {
  return localDateKey(today);
}

/** Group lesson summaries into date buckets and an unscheduled list. */
export function groupLessonsByDate(summaries: LessonSummary[]): LessonsByDate {
  const byDate = new Map<string, LessonSummary[]>();
  const unscheduled: LessonSummary[] = [];
  for (const summary of summaries) {
    if (summary.lessonDate) {
      const list = byDate.get(summary.lessonDate);
      if (list) list.push(summary);
      else byDate.set(summary.lessonDate, [summary]);
    } else {
      unscheduled.push(summary);
    }
  }
  for (const list of byDate.values()) {
    list.sort((a, b) => a.title.localeCompare(b.title));
  }
  unscheduled.sort((a, b) => a.title.localeCompare(b.title));
  return { byDate, unscheduled };
}
