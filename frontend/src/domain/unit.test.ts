import { describe, expect, it } from 'vitest';
import {
  MAX_UNIT_DESCRIPTION_LENGTH,
  MAX_UNIT_NAME_LENGTH,
  createLessonUnit,
  normalizeUnitDescription,
  normalizeUnitName,
  unitDescriptionProblem,
  unitNameProblem,
  updateLessonUnit,
} from './unit';

describe('unit normalization', () => {
  it('collapses a unit name and trims a description', () => {
    expect(normalizeUnitName('  Algebra   I\n')).toBe('Algebra I');
    expect(normalizeUnitDescription('  Line one\nLine two  ')).toBe('Line one\nLine two');
  });

  it('accepts a normalized unique name and rejects empty, long, or duplicate names', () => {
    const existing = [createLessonUnit('Fractions')];
    expect(unitNameProblem('  fractions ', existing)).toBe(
      'A unit with this name already exists.',
    );
    expect(unitNameProblem('Fractions', existing, existing[0]!.id)).toBeNull();
    expect(unitNameProblem('  ', [])).toBe('Unit name must not be empty.');
    expect(unitNameProblem('x'.repeat(MAX_UNIT_NAME_LENGTH + 1), [])).toMatch(/80 characters/);
    expect(unitNameProblem('x'.repeat(MAX_UNIT_NAME_LENGTH), [])).toBeNull();
  });

  it('enforces the description length limit', () => {
    expect(unitDescriptionProblem('x'.repeat(MAX_UNIT_DESCRIPTION_LENGTH))).toBeNull();
    expect(
      unitDescriptionProblem('x'.repeat(MAX_UNIT_DESCRIPTION_LENGTH + 1)),
    ).toMatch(/2000 characters/);
  });
});

describe('unit constructors', () => {
  it('creates a normalized unit with a fresh id and timestamps', () => {
    const unit = createLessonUnit('  Algebra   I ', '  First unit ');
    expect(unit.id).toMatch(/^unit_/);
    expect(unit.name).toBe('Algebra I');
    expect(unit.description).toBe('First unit');
    expect(Date.parse(unit.createdAt)).not.toBeNaN();
    expect(unit.updatedAt).toBe(unit.createdAt);
  });

  it('updates fields while preserving identity and createdAt', () => {
    const unit = createLessonUnit('Algebra I');
    const updated = updateLessonUnit(unit, { name: ' Algebra   II ' }, [unit]);
    expect(updated.id).toBe(unit.id);
    expect(updated.createdAt).toBe(unit.createdAt);
    expect(updated.name).toBe('Algebra II');
    expect(updated.description).toBe('');
  });

  it('rejects duplicate names when updating', () => {
    const first = createLessonUnit('Algebra I');
    const second = createLessonUnit('Geometry');
    expect(() => updateLessonUnit(second, { name: 'algebra i' }, [first, second])).toThrow(
      'A unit with this name already exists.',
    );
  });
});
