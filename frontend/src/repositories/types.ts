import type { ClassRoster, Lesson, LessonSummary, LessonUnit } from '../domain/types';

export interface SaveLessonOptions {
  /**
   * `undefined` = unconditional write; a string = expect this `updatedAt`;
   * `null` = expect no stored record (used to recreate a deleted lesson).
   */
  expectedUpdatedAt?: string | null;
}

/**
 * The persistence contract. Every implementation (IndexedDB in Phase 1,
 * PocketBase in Phase 2) must pass the same shared contract test suite.
 */
export interface LessonRepository {
  listLessons(): Promise<LessonSummary[]>;
  getLesson(id: string): Promise<Lesson | null>;
  saveLesson(lesson: Lesson, options?: SaveLessonOptions): Promise<Lesson>;
  deleteLesson(id: string): Promise<void>;
}

/**
 * The reusable class roster library. A second aggregate beside lessons: classes
 * span lessons, while a lesson keeps its own roster snapshot.
 */
export interface ClassRosterRepository {
  listClasses(): Promise<ClassRoster[]>;
  getClass(id: string): Promise<ClassRoster | null>;
  saveClass(classRoster: ClassRoster): Promise<ClassRoster>;
  deleteClass(id: string): Promise<void>;
}

/** The unit planning library. Lessons hold only a soft reference to a unit. */
export interface UnitRepository {
  listUnits(): Promise<LessonUnit[]>;
  saveUnit(unit: LessonUnit): Promise<LessonUnit>;
  deleteUnit(id: string): Promise<void>;
}

export interface WorkspaceContents {
  lessons: Lesson[];
  classes: ClassRoster[];
  units: LessonUnit[];
}

/**
 * Whole-workspace persistence for backup/restore. `saveAll` must be atomic so
 * a failed restore cannot leave half the lessons behind.
 */
export interface WorkspaceRepository {
  readAll(): Promise<WorkspaceContents>;
  saveAll(contents: WorkspaceContents): Promise<void>;
}
