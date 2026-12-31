import { describe, expect, it } from 'vitest';
import { isAppWindow } from './pwaContext';

describe('isAppWindow', () => {
  it('reports a browser tab as browser context', () => {
    expect(isAppWindow(() => false, false)).toBe(false);
  });

  it.each([
    '(display-mode: standalone)',
    '(display-mode: minimal-ui)',
    '(display-mode: fullscreen)',
    '(display-mode: window-controls-overlay)',
  ])('recognizes %s as app context', (appQuery) => {
    expect(isAppWindow((query) => query === appQuery, false)).toBe(true);
  });

  it('recognizes iOS standalone mode', () => {
    expect(isAppWindow(() => false, true)).toBe(true);
  });

  it('ignores unrelated display-mode queries', () => {
    expect(isAppWindow((query) => query === '(display-mode: browser)', false)).toBe(false);
  });
});
