import { describe, expect, it } from 'vitest';
import { createClassRoster } from '../classRoster';
import { createLesson } from '../lesson';
import { createLessonUnit } from '../unit';
import { validateLessonDocument, validateLessonUnit } from '../validate';
import {
  DATA_SCHEMA_VERSION,
  UnsupportedSchemaVersionError,
  decodeClassRecord,
  decodeLessonRecord,
  decodeUnitRecord,
  encodeClassRecord,
  encodeLessonRecord,
  encodeUnitRecord,
  migrateDocument,
} from './index';
import { MIGRATIONS } from './migrations';

function expectUnsupported(callback: () => unknown): void {
  try {
    callback();
  } catch (error) {
    expect(error).toBeInstanceOf(UnsupportedSchemaVersionError);
    const versionError = error as UnsupportedSchemaVersionError;
    expect(versionError.version).toBe(3);
    expect(versionError.supported).toBe(DATA_SCHEMA_VERSION);
    expect(versionError.message).toBe(
      `schemaVersion 3 is newer than this app supports.`,
    );
    return;
  }
  throw new Error('Expected UnsupportedSchemaVersionError.');
}

describe('migrateDocument', () => {
  it('validates the document and version shape', () => {
    expect(() => migrateDocument('lesson', null)).toThrow('document must be an object.');
    expect(() => migrateDocument('lesson', {})).toThrow('missing schemaVersion.');
    expect(() => migrateDocument('lesson', { schemaVersion: 0 })).toThrow(
      'schemaVersion must be a positive whole number.',
    );
    expect(() => migrateDocument('lesson', { schemaVersion: 1.5 })).toThrow(
      'schemaVersion must be a positive whole number.',
    );
    expect(() => migrateDocument('lesson', { schemaVersion: '1' })).toThrow(
      'schemaVersion must be a positive whole number.',
    );
  });

  it('continues the first migration step for a v1 lesson', () => {
    const migrated = migrateDocument('lesson', {
      schemaVersion: 1,
      title: 'Old lesson',
    }) as Record<string, unknown>;
    expect(migrated['schemaVersion']).toBe(2);
    expect(migrated['unitId']).toBeNull();
    expect(migrated['tags']).toEqual([]);
    expect(migrated['standards']).toEqual([]);
  });

  it('rejects versions newer than the app', () => {
    expectUnsupported(() =>
      migrateDocument('lesson', { schemaVersion: 3 }),
    );
  });

  it('reports a missing migration step', () => {
    expect(() =>
      migrateDocument('lesson', { schemaVersion: 1 }, {}),
    ).toThrow('No migration is registered from schema version 1 to 2.');
    expect(() =>
      migrateDocument('unit', { ...createLessonUnit('Unit'), schemaVersion: 1 }),
    ).toThrow('No migration is registered from schema version 1 to 2.');
  });

  it('runs the registered v1 class and workspace migrations once', () => {
    const roster = createClassRoster('Period 1', []);
    const migratedClass = migrateDocument('class', {
      ...roster,
      schemaVersion: 1,
    }) as Record<string, unknown>;
    expect(migratedClass['schemaVersion']).toBe(2);
    expect(migratedClass['name']).toBe('Period 1');
    expect(MIGRATIONS.class[1]).toBeTypeOf('function');

    const workspace = migrateDocument('workspace', {
      schemaVersion: 1,
      lessons: [{ ...createLesson('Legacy'), schemaVersion: 1 }],
      classes: [{ ...roster, schemaVersion: 1 }],
    }) as {
      schemaVersion: number;
      units: unknown[];
      lessons: Array<Record<string, unknown>>;
      classes: Array<Record<string, unknown>>;
    };
    expect(workspace.schemaVersion).toBe(2);
    expect(workspace.units).toEqual([]);
    expect(workspace.lessons[0]?.['unitId']).toBeNull();
    expect(workspace.lessons[0]?.['tags']).toEqual([]);
    expect(workspace.lessons[0]?.['standards']).toEqual([]);
    expect(workspace.classes[0]?.['schemaVersion']).toBe(2);
  });
});

describe('record codecs', () => {
  it('encodes a current lesson with a storage schema version', () => {
    const lesson = createLesson('Encoded');
    lesson.unitId = 'unit_1';
    lesson.tags = ['Algebra'];
    lesson.standards = ['CCSS.6.RP.A.1'];
    const encoded = encodeLessonRecord(lesson);
    expect(encoded.schemaVersion).toBe(DATA_SCHEMA_VERSION);
    expect(encoded.unitId).toBe('unit_1');
    expect(encoded.tags).toEqual(['Algebra']);
    expect(encoded.standards).toEqual(['CCSS.6.RP.A.1']);
    expect(encoded).toMatchObject(lesson);
  });

  it('decodes valid class and unit records without the storage version', () => {
    const encodedClass = encodeClassRecord(createClassRoster('Period 2', []));
    expect(encodedClass.schemaVersion).toBe(DATA_SCHEMA_VERSION);
    expect(decodeClassRecord(encodedClass).name).toBe('Period 2');

    const encodedUnit = encodeUnitRecord(createLessonUnit('Fractions'));
    expect(encodedUnit.schemaVersion).toBe(DATA_SCHEMA_VERSION);
    const decoded = decodeUnitRecord(encodedUnit);
    expect(decoded.name).toBe('Fractions');
    expect('schemaVersion' in decoded).toBe(false);
  });

  it('migrates a v1 lesson record before strict validation', () => {
    const lesson = createLesson('Stored preview lesson');
    const raw = {
      ...lesson,
      schemaVersion: 1,
    } as Record<string, unknown>;
    delete raw['unitId'];
    delete raw['tags'];
    delete raw['standards'];

    const decoded = decodeLessonRecord(raw);
    expect(decoded.unitId).toBeNull();
    expect(decoded.tags).toEqual([]);
    expect(decoded.standards).toEqual([]);
    expect(decoded.title).toBe('Stored preview lesson');
  });

  it('reports malformed or unsupported records', () => {
    expect(() => decodeLessonRecord({ ...createLesson('No version') })).toThrow(
      /Invalid stored lesson: missing schemaVersion\./,
    );
    expect(() => decodeLessonRecord({ schemaVersion: 2, title: 'Broken' })).toThrow(
      /Invalid stored lesson: lesson\.id/,
    );
    expectUnsupported(() => decodeLessonRecord({ schemaVersion: 3 }));
  });
});

describe('strict v2 planning fields', () => {
  it('rejects missing planning metadata instead of defaulting it', () => {
    for (const field of ['unitId', 'tags', 'standards']) {
      const raw = { ...createLesson('Strict') } as Record<string, unknown>;
      delete raw[field];
      expect(() => validateLessonDocument(raw)).toThrow(field);
    }
  });

  it('validates normalised planning metadata and rejects duplicates or limits', () => {
    const lesson = createLesson('Planning');
    lesson.tags = ['Algebra', 'Geometry'];
    lesson.standards = ['CCSS.6.RP.A.1'];
    expect(validateLessonDocument(lesson).tags).toEqual(['Algebra', 'Geometry']);

    lesson.tags = ['  Algebra '];
    expect(() => validateLessonDocument(lesson)).toThrow(/lesson\.tags\[0\] must be trimmed/);
    lesson.tags = ['Algebra', 'algebra'];
    expect(() => validateLessonDocument(lesson)).toThrow(/duplicate value/);
    lesson.tags = Array.from({ length: 31 }, (_, index) => `tag ${index}`);
    expect(() => validateLessonDocument(lesson)).toThrow(/at most 30 values/);
    lesson.tags = ['x'.repeat(41)];
    expect(() => validateLessonDocument(lesson)).toThrow(/40 characters or fewer/);
    lesson.tags = [];

    lesson.standards = Array.from({ length: 51 }, (_, index) => `standard ${index}`);
    expect(() => validateLessonDocument(lesson)).toThrow(/at most 50 values/);
    lesson.standards = ['x'.repeat(121)];
    expect(() => validateLessonDocument(lesson)).toThrow(/120 characters or fewer/);
  });

  it('requires normalised unit names and descriptions', () => {
    const unit = createLessonUnit('Algebra I', 'First unit');
    expect(validateLessonUnit(unit)).toEqual(unit);
    expect(() => validateLessonUnit({ ...unit, name: '  Algebra I' })).toThrow(
      /trimmed with single spaces/,
    );
    expect(() => validateLessonUnit({ ...unit, description: ' First unit ' })).toThrow(
      /description must be trimmed/,
    );
    expect(() => validateLessonUnit({ ...unit, name: 'x'.repeat(81) })).toThrow(
      /80 characters or fewer/,
    );
  });
});
