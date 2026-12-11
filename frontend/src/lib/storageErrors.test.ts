import { describe, expect, it } from 'vitest';
import { describeStorageError } from './storageErrors';

describe('describeStorageError', () => {
  it('turns a quota failure into an actionable message', () => {
    const error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    expect(describeStorageError(error)).toMatch(/out of storage/i);
  });

  it('recognizes quota by message as well as name', () => {
    expect(describeStorageError(new Error('Quota exceeded'))).toMatch(/out of storage/i);
  });

  it('asks for a reload when the connection was closed or upgraded', () => {
    expect(describeStorageError(new DOMException('closed', 'InvalidStateError'))).toMatch(
      /Reload the page/i,
    );
    expect(describeStorageError(new DOMException('aborted', 'AbortError'))).toMatch(
      /Reload the page/i,
    );
  });

  it('keeps an unknown error message', () => {
    expect(describeStorageError(new Error('Disk full'))).toBe('Disk full');
  });

  it('falls back when there is no message', () => {
    expect(describeStorageError(undefined)).toBe('Save failed.');
    expect(describeStorageError({})).toBe('Save failed.');
  });
});
