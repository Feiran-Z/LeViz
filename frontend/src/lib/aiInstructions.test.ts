import { describe, expect, it } from 'vitest';
import {
  AI_INSTRUCTIONS_TEXT,
  getBrowserInstructionsUrl,
  resolveInstructionsHref,
} from './aiInstructions';

const CANONICAL = '/LeViz/ai/lesson-authoring.md';

describe('AI instructions link', () => {
  it('bundles the public instruction document', () => {
    expect(AI_INSTRUCTIONS_TEXT).toContain('# LeViz AI lesson authoring instructions');
    expect(AI_INSTRUCTIONS_TEXT.length).toBeGreaterThan(1000);
  });

  it('keeps the canonical markdown URL inside the app window', () => {
    expect(resolveInstructionsHref(true, CANONICAL)).toBe(CANONICAL);
  });

  it('uses an immediately available Blob URL in a browser tab', () => {
    const href = resolveInstructionsHref(false, CANONICAL);
    expect(href).toMatch(/^blob:/);
    expect(getBrowserInstructionsUrl()).toBe(href);
  });
});
