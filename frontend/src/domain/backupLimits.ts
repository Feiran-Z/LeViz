/**
 * L1 — backup size limits. The same byte-based values guard export, the import
 * file pickers, and the parsers, so the app can never produce a file it would
 * refuse to restore.
 */

export const MAX_LESSON_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_WORKSPACE_FILE_BYTES = 25 * 1024 * 1024;
/** AI lesson drafts are a compact interchange format, not a full lesson. */
export const MAX_LESSON_BRIEF_BYTES = 1 * 1024 * 1024;

export type BackupKind = 'lesson' | 'workspace';

const encoder = new TextEncoder();

/** UTF-8 size, matching the byte count the file pickers report. */
export function utf8ByteLength(value: string): number {
  return encoder.encode(value).byteLength;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) {
    const value = bytes / (1024 * 1024);
    return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')} MB`;
  }
  if (bytes >= 1024) {
    const value = bytes / 1024;
    return `${value >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')} KB`;
  }
  return `${Math.round(bytes)} B`;
}

/** A user-facing explanation when an export exceeds its limit. */
export function backupSizeError(kind: BackupKind, bytes: number): string | null {
  const limit = kind === 'lesson' ? MAX_LESSON_FILE_BYTES : MAX_WORKSPACE_FILE_BYTES;
  if (bytes <= limit) return null;
  return `This ${kind} is ${formatBytes(bytes)}; the backup limit is ${formatBytes(limit)}.`;
}
