/**
 * L1 — schema migration steps. Each step upgrades exactly one version. Once a
 * released step is in this table its behavior must not change; add a new step
 * and frozen fixtures instead.
 */

export type SchemaKind = 'lesson' | 'class' | 'unit' | 'workspace';

export type MigrationStep = (value: unknown) => unknown;

export type MigrationTable = Partial<Record<number, MigrationStep>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** v1 lessons did not have planning metadata. */
export function migrateLessonV1ToV2(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return {
    ...value,
    schemaVersion: 2,
    unitId: null,
    tags: [],
    standards: [],
  };
}

/** Class content did not change in v2; the shared version still advances. */
export function migrateClassV1ToV2(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return { ...value, schemaVersion: 2 };
}

/** v1 workspaces had no units and contained v1 lessons. */
export function migrateWorkspaceV1ToV2(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return {
    ...value,
    schemaVersion: 2,
    units: [],
    lessons: Array.isArray(value['lessons'])
      ? value['lessons'].map((lesson) =>
          isRecord(lesson) ? migrateLessonV1ToV2(lesson) : lesson,
        )
      : value['lessons'],
    classes: Array.isArray(value['classes'])
      ? value['classes'].map((roster) =>
          isRecord(roster) ? migrateClassV1ToV2(roster) : roster,
        )
      : value['classes'],
  };
}

export const MIGRATIONS: Record<SchemaKind, MigrationTable> = {
  lesson: { 1: migrateLessonV1ToV2 },
  class: { 1: migrateClassV1ToV2 },
  unit: {},
  workspace: { 1: migrateWorkspaceV1ToV2 },
};
