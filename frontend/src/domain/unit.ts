import { newId } from './lesson';
import type { LessonUnit } from './types';

export const MAX_UNIT_NAME_LENGTH = 80;
export const MAX_UNIT_DESCRIPTION_LENGTH = 2000;

/** Trim and collapse internal whitespace in a unit name. */
export function normalizeUnitName(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Unit descriptions are trimmed; internal line breaks are allowed. */
export function normalizeUnitDescription(value: string): string {
  return value.trim();
}

function textLength(value: string): number {
  return Array.from(value).length;
}

export function unitNameProblem(
  rawName: string,
  units: readonly LessonUnit[],
  excludeId?: string,
): string | null {
  const name = normalizeUnitName(rawName);
  if (name.length === 0) return 'Unit name must not be empty.';
  if (textLength(name) > MAX_UNIT_NAME_LENGTH) {
    return `Unit name must be ${MAX_UNIT_NAME_LENGTH} characters or fewer.`;
  }
  const key = name.toLowerCase();
  if (units.some((unit) => unit.id !== excludeId && unit.name.toLowerCase() === key)) {
    return 'A unit with this name already exists.';
  }
  return null;
}

export function unitDescriptionProblem(rawDescription: string): string | null {
  if (textLength(normalizeUnitDescription(rawDescription)) > MAX_UNIT_DESCRIPTION_LENGTH) {
    return `Unit description must be ${MAX_UNIT_DESCRIPTION_LENGTH} characters or fewer.`;
  }
  return null;
}

export function createLessonUnit(name: string, description = ''): LessonUnit {
  const problem = unitNameProblem(name, []);
  if (problem) throw new Error(problem);
  const descriptionProblem = unitDescriptionProblem(description);
  if (descriptionProblem) throw new Error(descriptionProblem);
  const now = new Date().toISOString();
  return {
    id: newId('unit'),
    name: normalizeUnitName(name),
    description: normalizeUnitDescription(description),
    createdAt: now,
    updatedAt: now,
  };
}

export function updateLessonUnit(
  unit: LessonUnit,
  changes: { name?: string; description?: string },
  units: readonly LessonUnit[] = [],
): LessonUnit {
  const name = changes.name ?? unit.name;
  const description = changes.description ?? unit.description;
  const nameProblem = unitNameProblem(name, units, unit.id);
  if (nameProblem) throw new Error(nameProblem);
  const descriptionProblem = unitDescriptionProblem(description);
  if (descriptionProblem) throw new Error(descriptionProblem);
  return {
    ...unit,
    name: normalizeUnitName(name),
    description: normalizeUnitDescription(description),
    updatedAt: new Date().toISOString(),
  };
}
