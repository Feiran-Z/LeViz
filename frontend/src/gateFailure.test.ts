import { describe, expect, it } from 'vitest';

describe('merge gate probe', () => {
  it('fails on purpose so the required check fails', () => {
    expect(1).toBe(2);
  });
});
