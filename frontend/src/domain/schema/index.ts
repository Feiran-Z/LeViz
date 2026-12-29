import { validateClassRoster, validateLessonDocument, validateLessonUnit } from '../validate';
import type { ClassRoster, Lesson, LessonUnit } from '../types';
import { MIGRATIONS, type MigrationTable, type SchemaKind } from './migrations';

/** Single version for lessons, classes, units, and workspace backups. */
export const DATA_SCHEMA_VERSION = 2;

export class UnsupportedSchemaVersionError extends Error {
  readonly version: number;
  readonly supported: number;

  constructor(version: number, supported: number) {
    super(`schemaVersion ${version} is newer than this app supports.`);
    this.name = 'UnsupportedSchemaVersionError';
    this.version = version;
    this.supported = supported;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Upgrade a versioned document one step at a time. The returned value is raw
 * migrated input; callers still need to run the strict validator for its kind.
 */
export function migrateDocument(
  kind: SchemaKind,
  value: unknown,
  migrations: MigrationTable = MIGRATIONS[kind],
): unknown {
  if (!isRecord(value)) throw new Error('document must be an object.');
  const version = value['schemaVersion'];
  if (version === undefined) throw new Error('missing schemaVersion.');
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new Error('schemaVersion must be a positive whole number.');
  }
  if (version > DATA_SCHEMA_VERSION) {
    throw new UnsupportedSchemaVersionError(version, DATA_SCHEMA_VERSION);
  }

  let migrated: unknown = value;
  for (let step = version; step < DATA_SCHEMA_VERSION; step += 1) {
    const migrate = migrations[step];
    if (!migrate) {
      throw new Error(`No migration is registered from schema version ${step} to ${step + 1}.`);
    }
    migrated = migrate(migrated);
  }
  return migrated;
}

function decodeRecord<T>(
  kind: SchemaKind,
  raw: unknown,
  validate: (migrated: unknown) => T,
): T {
  try {
    return validate(migrateDocument(kind, raw));
  } catch (cause) {
    if (cause instanceof UnsupportedSchemaVersionError) throw cause;
    throw new Error(
      `Invalid stored ${kind}: ${cause instanceof Error ? cause.message : 'invalid document.'}`,
    );
  }
}

export type StoredRecord<T> = T & { schemaVersion: number };

export function decodeLessonRecord(raw: unknown): Lesson {
  return decodeRecord('lesson', raw, validateLessonDocument);
}

export function encodeLessonRecord(lesson: Lesson): StoredRecord<Lesson> {
  return { schemaVersion: DATA_SCHEMA_VERSION, ...validateLessonDocument(lesson) };
}

export function decodeClassRecord(raw: unknown): ClassRoster {
  return decodeRecord('class', raw, validateClassRoster);
}

export function encodeClassRecord(roster: ClassRoster): StoredRecord<ClassRoster> {
  return { schemaVersion: DATA_SCHEMA_VERSION, ...validateClassRoster(roster) };
}

export function decodeUnitRecord(raw: unknown): LessonUnit {
  return decodeRecord('unit', raw, validateLessonUnit);
}

export function encodeUnitRecord(unit: LessonUnit): StoredRecord<LessonUnit> {
  return { schemaVersion: DATA_SCHEMA_VERSION, ...validateLessonUnit(unit) };
}
