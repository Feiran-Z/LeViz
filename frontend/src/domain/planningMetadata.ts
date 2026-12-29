/**
 * L1 — teacher-defined planning metadata. Limits live here so the editor, the
 * library dialogs, and the validator all enforce the same rules.
 */

export const MAX_TAGS = 30;
export const MAX_TAG_LENGTH = 40;
export const MAX_STANDARDS = 50;
export const MAX_STANDARD_LENGTH = 120;

export class PlanningMetadataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanningMetadataError';
  }
}

/** Trim and collapse internal whitespace. */
export function normalizePlanningText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function textLength(value: string): number {
  return Array.from(value).length;
}

function normalizeSingle(
  value: string,
  label: 'tag' | 'standard',
  maxLength: number,
): string {
  const normalized = normalizePlanningText(value);
  if (normalized.length === 0) {
    throw new PlanningMetadataError(`${label === 'tag' ? 'Tag' : 'Standard'} must not be empty.`);
  }
  if (textLength(normalized) > maxLength) {
    throw new PlanningMetadataError(
      `${label === 'tag' ? 'Tags' : 'Standards'} must be ${maxLength} characters or fewer.`,
    );
  }
  return normalized;
}

function normalizeList(values: readonly string[], kind: 'tag' | 'standard'): string[] {
  const maxCount = kind === 'tag' ? MAX_TAGS : MAX_STANDARDS;
  const maxLength = kind === 'tag' ? MAX_TAG_LENGTH : MAX_STANDARD_LENGTH;
  const singular = kind === 'tag' ? 'tag' : 'standard';
  const plural = kind === 'tag' ? 'Tag' : 'Standard';

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const normalized = normalizePlanningText(raw);
    if (normalized.length === 0) continue;
    if (textLength(normalized) > maxLength) {
      throw new PlanningMetadataError(
        `${plural}s must be ${maxLength} characters or fewer.`,
      );
    }
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  if (result.length > maxCount) {
    throw new PlanningMetadataError(`A lesson can have at most ${maxCount} ${singular}s.`);
  }
  return result;
}

/** Normalize and case-insensitively dedupe tags, preserving the first spelling. */
export function normalizeTags(values: readonly string[]): string[] {
  return normalizeList(values, 'tag');
}

/** Normalize and case-insensitively dedupe standards. */
export function normalizeStandards(values: readonly string[]): string[] {
  return normalizeList(values, 'standard');
}

export function normalizeTag(value: string): string {
  return normalizeSingle(value, 'tag', MAX_TAG_LENGTH);
}

export function normalizeStandard(value: string): string {
  return normalizeSingle(value, 'standard', MAX_STANDARD_LENGTH);
}
