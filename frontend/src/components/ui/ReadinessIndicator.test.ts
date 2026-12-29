import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ReadinessIndicator,
  readinessLabel,
  readinessState,
} from './ReadinessIndicator';

describe('readinessState', () => {
  it('maps explicit readiness data to a state', () => {
    expect(readinessState({ ready: true, warnings: 0 })).toBe('ready');
    expect(readinessState({ ready: false, warnings: 2 })).toBe('review');
  });

  it('does not treat missing readiness data as ready', () => {
    expect(readinessState(undefined)).toBe('unknown');
    expect(readinessState(null)).toBe('unknown');
  });
});

describe('readinessLabel', () => {
  it('uses a positive label and a counted review label', () => {
    expect(readinessLabel({ ready: true, warnings: 0 })).toBe('Ready to teach');
    expect(readinessLabel({ ready: false, warnings: 2 })).toBe('2 to review');
  });

  it('supports a generic review label', () => {
    expect(readinessLabel({ ready: false, warnings: 2 }, { showCount: false })).toBe('Needs review');
    expect(readinessLabel({ ready: false, warnings: 0 })).toBe('Needs review');
  });

  it('labels missing readiness data as unavailable', () => {
    expect(readinessLabel(undefined)).toBe('Readiness unavailable');
  });
});

describe('ReadinessIndicator', () => {
  it('renders a visible full label with the ready tone and state attribute', () => {
    const html = renderToStaticMarkup(
      createElement(ReadinessIndicator, { readiness: { ready: true, warnings: 0 } }),
    );
    expect(html).toContain('text-success');
    expect(html).toContain('Ready to teach');
    expect(html).toContain('data-readiness="ready"');
    expect(html).toContain('<svg');
  });

  it('renders a compact indicator as an accessible named image', () => {
    const html = renderToStaticMarkup(
      createElement(ReadinessIndicator, {
        readiness: { ready: false, warnings: 2 },
        compact: true,
      }),
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="2 to review"');
    expect(html).toContain('title="2 to review"');
    expect(html).toContain('text-warning');
    expect(html).toContain('data-readiness="review"');
  });

  it('uses a neutral state for missing readiness data', () => {
    const html = renderToStaticMarkup(
      createElement(ReadinessIndicator, { readiness: undefined, compact: true }),
    );
    expect(html).toContain('text-secondary');
    expect(html).toContain('aria-label="Readiness unavailable"');
    expect(html).toContain('data-readiness="unknown"');
  });
});
