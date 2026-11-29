import { describe, expect, it } from 'vitest';
import {
  backupSizeError,
  formatBytes,
  MAX_LESSON_FILE_BYTES,
  MAX_WORKSPACE_FILE_BYTES,
  utf8ByteLength,
} from './backupLimits';

describe('backup limits', () => {
  it('measures UTF-8 bytes rather than string length', () => {
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('😀')).toBe(4);
  });

  it('formats human-readable sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(MAX_LESSON_FILE_BYTES)).toBe('5 MB');
    expect(formatBytes(MAX_WORKSPACE_FILE_BYTES)).toBe('25 MB');
  });

  it('accepts files at the limit and rejects files over it', () => {
    expect(backupSizeError('lesson', MAX_LESSON_FILE_BYTES)).toBeNull();
    expect(backupSizeError('workspace', MAX_WORKSPACE_FILE_BYTES)).toBeNull();
    expect(backupSizeError('lesson', MAX_LESSON_FILE_BYTES + 1)).toMatch(/lesson.*limit/i);
    expect(backupSizeError('workspace', MAX_WORKSPACE_FILE_BYTES + 1)).toMatch(
      /workspace.*limit/i,
    );
  });
});
