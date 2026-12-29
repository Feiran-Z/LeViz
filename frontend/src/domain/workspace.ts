import { MAX_WORKSPACE_FILE_BYTES, utf8ByteLength } from './backupLimits';
import { newId } from './lesson';
import {
  DATA_SCHEMA_VERSION,
  UnsupportedSchemaVersionError,
  migrateDocument,
} from './schema';
import { validateClassRoster, validateLessonDocument, validateLessonUnit } from './validate';
import type { ClassRoster, Lesson, LessonUnit } from './types';

/**
 * L1 — whole-workspace backup and restore. A workspace file carries every
 * lesson, reusable class, and planning unit, so a teacher can move browsers
 * without losing the library that lesson exports intentionally omit.
 */

export const WORKSPACE_KIND = 'leviz-workspace';
export const WORKSPACE_SCHEMA_VERSION = DATA_SCHEMA_VERSION;
export { MAX_WORKSPACE_FILE_BYTES } from './backupLimits';

export interface WorkspaceBackup {
  kind: typeof WORKSPACE_KIND;
  schemaVersion: number;
  exportedAt: string;
  lessons: Lesson[];
  classes: ClassRoster[];
  units: LessonUnit[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid workspace backup: ${message}`);
}

export function serializeWorkspace(
  lessons: Lesson[],
  classes: ClassRoster[],
  units: LessonUnit[],
  exportedAt = new Date().toISOString(),
): string {
  const file: WorkspaceBackup = {
    kind: WORKSPACE_KIND,
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    exportedAt,
    lessons,
    classes,
    units,
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export function parseWorkspace(json: string): WorkspaceBackup {
  if (utf8ByteLength(json) > MAX_WORKSPACE_FILE_BYTES) {
    throw new Error('Invalid workspace backup: file is too large.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid workspace backup: not valid JSON.');
  }

  assert(isRecord(parsed), 'root must be an object.');
  assert(parsed['kind'] === WORKSPACE_KIND, 'not a LeViz workspace backup.');
  const version = parsed['schemaVersion'];
  assert(version !== undefined, 'missing schemaVersion.');
  assert(
    typeof version === 'number' && Number.isInteger(version) && version >= 1,
    'schemaVersion must be a positive whole number.',
  );
  assert(
    version <= WORKSPACE_SCHEMA_VERSION,
    `schemaVersion ${String(version)} is newer than this app supports.`,
  );
  assert(typeof parsed['exportedAt'] === 'string', 'missing exportedAt.');

  let migrated: unknown;
  try {
    migrated = migrateDocument('workspace', parsed);
  } catch (cause) {
    if (cause instanceof UnsupportedSchemaVersionError) throw cause;
    throw new Error(
      `Invalid workspace backup: ${cause instanceof Error ? cause.message : 'invalid workspace.'}`,
    );
  }
  assert(isRecord(migrated), 'root must be an object.');
  assert(Array.isArray(migrated['lessons']), 'lessons must be an array.');
  assert(Array.isArray(migrated['classes']), 'classes must be an array.');
  assert(Array.isArray(migrated['units']), 'units must be an array.');

  const lessons = migrated['lessons'].map((value, index) => {
    try {
      return validateLessonDocument(value);
    } catch (cause) {
      throw new Error(
        `Invalid workspace backup: lesson ${index + 1}: ${
          cause instanceof Error ? cause.message : 'unknown error.'
        }`,
      );
    }
  });
  const classes = migrated['classes'].map((value, index) => {
    try {
      return validateClassRoster(value);
    } catch (cause) {
      throw new Error(
        `Invalid workspace backup: class ${index + 1}: ${
          cause instanceof Error ? cause.message : 'unknown error.'
        }`,
      );
    }
  });
  const units = migrated['units'].map((value, index) => {
    try {
      return validateLessonUnit(value);
    } catch (cause) {
      throw new Error(
        `Invalid workspace backup: unit ${index + 1}: ${
          cause instanceof Error ? cause.message : 'unknown error.'
        }`,
      );
    }
  });

  const lessonIds = new Set<string>();
  for (const lesson of lessons) {
    assert(!lessonIds.has(lesson.id), `duplicate lesson id “${lesson.id}”.`);
    lessonIds.add(lesson.id);
  }
  const classIds = new Set<string>();
  for (const roster of classes) {
    assert(!classIds.has(roster.id), `duplicate class id “${roster.id}”.`);
    classIds.add(roster.id);
  }
  const unitIds = new Set<string>();
  const unitNames = new Set<string>();
  for (const unit of units) {
    assert(!unitIds.has(unit.id), `duplicate unit id “${unit.id}”.`);
    unitIds.add(unit.id);
    const nameKey = unit.name.toLowerCase();
    assert(!unitNames.has(nameKey), `duplicate unit name “${unit.name}”.`);
    unitNames.add(nameKey);
  }

  return {
    kind: WORKSPACE_KIND,
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    exportedAt: migrated['exportedAt'] as string,
    lessons,
    classes,
    units,
  };
}

export type WorkspaceRestoreMode = 'replace' | 'keep' | 'copy';

export interface WorkspaceRestoreCounts {
  lessonsAdded: number;
  lessonsReplaced: number;
  lessonsSkipped: number;
  lessonsCopied: number;
  classesAdded: number;
  classesReplaced: number;
  classesSkipped: number;
  classesCopied: number;
  unitsAdded: number;
  unitsReplaced: number;
  unitsSkipped: number;
  unitsCopied: number;
}

export interface WorkspaceRestorePlan {
  lessons: Lesson[];
  classes: ClassRoster[];
  units: LessonUnit[];
  counts: WorkspaceRestoreCounts;
}

function restoredClassName(name: string, used: Set<string>, suffix: string): string {
  const base = `${name.trim() || 'Restored class'} (${suffix})`;
  let candidate = base;
  let index = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} ${index}`;
    index += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Decide what a restore will write without touching storage.
 *
 * - `replace`: overwrite items whose id already exists; add missing ones.
 * - `keep`: leave existing items untouched and only add missing ones.
 * - `copy`: preserve existing items and add every backup item; conflicting
 *   ids get new ids, and links (lesson.classId/unitId) are remapped to copied
 *   classes/units.
 */
export function planWorkspaceRestore(
  backup: WorkspaceBackup,
  existingLessonIds: ReadonlySet<string>,
  existingClasses: ClassRoster[],
  mode: WorkspaceRestoreMode,
  existingUnits: LessonUnit[] = [],
): WorkspaceRestorePlan {
  const counts: WorkspaceRestoreCounts = {
    lessonsAdded: 0,
    lessonsReplaced: 0,
    lessonsSkipped: 0,
    lessonsCopied: 0,
    classesAdded: 0,
    classesReplaced: 0,
    classesSkipped: 0,
    classesCopied: 0,
    unitsAdded: 0,
    unitsReplaced: 0,
    unitsSkipped: 0,
    unitsCopied: 0,
  };
  const existingClassIds = new Set(existingClasses.map((roster) => roster.id));
  const existingUnitIds = new Set(existingUnits.map((unit) => unit.id));

  if (mode === 'replace') {
    for (const lesson of backup.lessons) {
      if (existingLessonIds.has(lesson.id)) counts.lessonsReplaced += 1;
      else counts.lessonsAdded += 1;
    }
    for (const roster of backup.classes) {
      if (existingClassIds.has(roster.id)) counts.classesReplaced += 1;
      else counts.classesAdded += 1;
    }
    for (const unit of backup.units) {
      if (existingUnitIds.has(unit.id)) counts.unitsReplaced += 1;
      else counts.unitsAdded += 1;
    }
    return {
      lessons: backup.lessons.map((lesson) => structuredClone(lesson)),
      classes: backup.classes.map((roster) => structuredClone(roster)),
      units: backup.units.map((unit) => structuredClone(unit)),
      counts,
    };
  }

  if (mode === 'keep') {
    const lessons = backup.lessons.filter((lesson) => {
      const conflict = existingLessonIds.has(lesson.id);
      if (conflict) counts.lessonsSkipped += 1;
      else counts.lessonsAdded += 1;
      return !conflict;
    });
    const classes = backup.classes.filter((roster) => {
      const conflict = existingClassIds.has(roster.id);
      if (conflict) counts.classesSkipped += 1;
      else counts.classesAdded += 1;
      return !conflict;
    });
    const units = backup.units.filter((unit) => {
      const conflict = existingUnitIds.has(unit.id);
      if (conflict) counts.unitsSkipped += 1;
      else counts.unitsAdded += 1;
      return !conflict;
    });
    return {
      lessons: lessons.map((lesson) => structuredClone(lesson)),
      classes: classes.map((roster) => structuredClone(roster)),
      units: units.map((unit) => structuredClone(unit)),
      counts,
    };
  }

  const usedClassNames = new Set(existingClasses.map((roster) => roster.name.trim().toLowerCase()));
  const classIdMap = new Map<string, string>();
  const classes = backup.classes.map((roster) => {
    const copied = existingClassIds.has(roster.id);
    const id = copied ? newId('class') : roster.id;
    if (copied) classIdMap.set(roster.id, id);

    const nameKey = roster.name.trim().toLowerCase();
    const name =
      copied || usedClassNames.has(nameKey)
        ? restoredClassName(roster.name, usedClassNames, 'restored')
        : roster.name;
    if (!copied && !usedClassNames.has(nameKey)) usedClassNames.add(nameKey);

    if (copied) counts.classesCopied += 1;
    else counts.classesAdded += 1;
    return { ...structuredClone(roster), id, name };
  });

  const usedUnitNames = new Set(existingUnits.map((unit) => unit.name.trim().toLowerCase()));
  const unitIdMap = new Map<string, string>();
  const units = backup.units.map((unit) => {
    const copied = existingUnitIds.has(unit.id);
    const id = copied ? newId('unit') : unit.id;
    unitIdMap.set(unit.id, id);

    const nameKey = unit.name.trim().toLowerCase();
    const name =
      copied || usedUnitNames.has(nameKey)
        ? restoredClassName(unit.name, usedUnitNames, 'restored')
        : unit.name;
    if (!copied && !usedUnitNames.has(nameKey)) usedUnitNames.add(nameKey);

    if (copied) counts.unitsCopied += 1;
    else counts.unitsAdded += 1;
    return { ...structuredClone(unit), id, name };
  });

  const lessons = backup.lessons.map((lesson) => {
    const copied = existingLessonIds.has(lesson.id);
    const id = copied ? newId('lesson') : lesson.id;
    const classId =
      lesson.classId && classIdMap.has(lesson.classId)
        ? classIdMap.get(lesson.classId)!
        : lesson.classId;
    const unitId =
      lesson.unitId && unitIdMap.has(lesson.unitId) ? unitIdMap.get(lesson.unitId)! : lesson.unitId;
    if (copied) counts.lessonsCopied += 1;
    else counts.lessonsAdded += 1;
    return {
      ...structuredClone(lesson),
      id,
      classId,
      unitId,
      title: copied ? `${lesson.title} (restored copy)` : lesson.title,
    };
  });

  return { lessons, classes, units, counts };
}
