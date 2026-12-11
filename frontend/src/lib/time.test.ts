import { describe, expect, it } from 'vitest';
import { nextUpdatedAt } from './time';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');

describe('nextUpdatedAt', () => {
  it('falls back to now when there is no previous timestamp', () => {
    expect(nextUpdatedAt([], NOW)).toBe('2026-12-12T10:00:00.000Z');
    expect(nextUpdatedAt([undefined, null, 'not a date'], NOW)).toBe('2026-12-12T10:00:00.000Z');
  });

  it('advances one millisecond past a timestamp equal to now', () => {
    expect(nextUpdatedAt(['2026-12-12T10:00:00.000Z'], NOW)).toBe('2026-12-12T10:00:00.001Z');
  });

  it('uses the latest of several timestamps', () => {
    expect(
      nextUpdatedAt(['2026-12-12T09:00:00.000Z', '2026-12-12T11:00:00.000Z'], NOW),
    ).toBe('2026-12-12T11:00:00.001Z');
  });

  it('is strictly after every valid input and never before now', () => {
    const inputs = ['2026-12-12T08:00:00.000Z', '2026-12-12T12:00:00.000Z'];
    const result = Date.parse(nextUpdatedAt(inputs, NOW));
    expect(result).toBeGreaterThan(Date.parse(inputs[0]!));
    expect(result).toBeGreaterThan(Date.parse(inputs[1]!));
    expect(result).toBeGreaterThanOrEqual(NOW);
  });
});
