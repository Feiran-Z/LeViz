import { describe, expect, it } from 'vitest';
import { isSafeLinkHref, safeLinkHref } from './links';

describe('link safety', () => {
  it('allows http, https, and mailto URLs', () => {
    expect(isSafeLinkHref('https://example.com/lesson')).toBe(true);
    expect(isSafeLinkHref('http://example.com')).toBe(true);
    expect(isSafeLinkHref('mailto:teacher@example.com')).toBe(true);
    expect(safeLinkHref(' https://example.com ')).toBe('https://example.com');
  });

  it('rejects script-bearing, data, relative, and malformed URLs', () => {
    for (const value of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      '/relative/path',
      'example.com',
      '',
      null,
      42,
    ]) {
      expect(isSafeLinkHref(value)).toBe(false);
      expect(safeLinkHref(value)).toBeNull();
    }
  });
});
