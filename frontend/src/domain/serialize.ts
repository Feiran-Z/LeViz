import { MAX_LESSON_FILE_BYTES, utf8ByteLength } from './backupLimits';
import {
  DATA_SCHEMA_VERSION,
  UnsupportedSchemaVersionError,
  migrateDocument,
} from './schema';
import type { Lesson } from './types';
import { validateLessonDocument } from './validate';

export const SCHEMA_VERSION = DATA_SCHEMA_VERSION;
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
 * Parse a lesson file. v1 lesson documents are upgraded one migration step at
 * a time before strict validation; the writer always emits the current schema.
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
  const version = parsed['schemaVersion'];
  assert(version !== undefined, 'missing schemaVersion.');
  assert(
    typeof version === 'number' && Number.isInteger(version) && version >= 1,
    'schemaVersion must be a positive whole number.',
  );
  assert(
    version <= SCHEMA_VERSION,
    `schemaVersion ${String(version)} is newer than this app supports.`,
  );
  const rawLesson = parsed['lesson'];
  assert(rawLesson !== undefined, 'missing lesson.');
  assert(isRecord(rawLesson), 'lesson must be an object.');

  let migrated: unknown;
  try {
    migrated = migrateDocument('lesson', { ...rawLesson, schemaVersion: version });
  } catch (cause) {
    if (cause instanceof UnsupportedSchemaVersionError) throw cause;
    throw new Error(
      `Invalid lesson file: ${cause instanceof Error ? cause.message : 'invalid lesson.'}`,
    );
  }

  return normalizeLessonDocument(migrated);
}

/**
 * Validate one canonical lesson document. Shared by lesson-file and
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
