import { MAX_LESSON_FILE_BYTES, utf8ByteLength } from './backupLimits';
import type { Lesson } from './types';
import { validateLessonDocument } from './validate';

export const SCHEMA_VERSION = 1;
export { MAX_LESSON_FILE_BYTES } from './backupLimits';

export interface LessonFile {
  schemaVersion: number;
  lesson: Lesson;
}

export function serializeLesson(lesson: Lesson): string {
  const file: LessonFile = { schemaVersion: SCHEMA_VERSION, lesson };
  return `${JSON.stringify(file, null, 2)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid lesson file: ${message}`);
}

/**
 * Lossless parse for current documents: `parse(serialize(lesson))` is deep-equal
 * to `lesson`. Older files are upgraded in place — fields added after they were
 * written (classSize, designed engagement) are filled with sensible defaults.
 */
export function parseLesson(json: string): Lesson {
  if (utf8ByteLength(json) > MAX_LESSON_FILE_BYTES) {
    throw new Error('Invalid lesson file: file is too large.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid lesson file: not valid JSON.');
  }

  assert(isRecord(parsed), 'root must be an object.');
  assert(typeof parsed['schemaVersion'] === 'number', 'missing schemaVersion.');
  assert(
    Number(parsed['schemaVersion']) <= SCHEMA_VERSION,
    `schemaVersion ${String(parsed['schemaVersion'])} is newer than this app supports.`,
  );
  assert(parsed['lesson'] !== undefined, 'missing lesson.');

  return normalizeLessonDocument(parsed['lesson']);
}

/**
 * Validate and normalize one lesson document. Shared by lesson-file and
 * workspace-backup imports. Every returned document is freshly built from
 * validated fields; the source object is never trusted after this point.
 */
export function normalizeLessonDocument(value: unknown): Lesson {
  try {
    return validateLessonDocument(value);
  } catch (cause) {
    throw new Error(
      `Invalid lesson file: ${cause instanceof Error ? cause.message : 'invalid lesson.'}`,
    );
  }
}
