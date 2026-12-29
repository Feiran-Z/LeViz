import { describe, expect, it } from 'vitest';
import {
  MAX_STANDARDS,
  MAX_TAGS,
  PlanningMetadataError,
  normalizePlanningText,
  normalizeStandard,
  normalizeStandards,
  normalizeTag,
  normalizeTags,
} from './planningMetadata';

describe('normalizePlanningText', () => {
  it('trims ends and collapses internal whitespace', () => {
    expect(normalizePlanningText('  Algebra\t  I\n ')).toBe('Algebra I');
  });
});

describe('normalizeTags', () => {
  it('trims, collapses whitespace, and drops empty entries', () => {
    expect(normalizeTags(['  Data   analysis ', '', '  ', 'Geometry\tUnit'])).toEqual([
      'Data analysis',
      'Geometry Unit',
    ]);
  });

  it('dedupes case-insensitively while keeping the first spelling', () => {
    expect(normalizeTags(['Algebra', 'algebra', ' ALGEBRA '])).toEqual(['Algebra']);
  });

  it('enforces the tag count and length limits', () => {
    expect(() =>
      normalizeTags(Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag ${index}`)),
    ).toThrow(new PlanningMetadataError(`A lesson can have at most ${MAX_TAGS} tags.`));
    expect(() => normalizeTags(['x'.repeat(41)])).toThrow(/40 characters or fewer/);
    expect(() => normalizeTags(['😀'.repeat(41)])).toThrow(/40 characters or fewer/);
    expect(normalizeTags(['😀'.repeat(40)])).toHaveLength(1);
  });
});

describe('normalizeStandards', () => {
  it('dedupes case-insensitively and enforces limits', () => {
    expect(normalizeStandards([' CCSS.6.RP.A.1 ', 'ccss.6.rp.a.1'])).toEqual(['CCSS.6.RP.A.1']);
    expect(() => normalizeStandards(['x'.repeat(121)])).toThrow(/120 characters or fewer/);
    expect(() =>
      normalizeStandards(Array.from({ length: MAX_STANDARDS + 1 }, (_, index) => `standard ${index}`)),
    ).toThrow(new PlanningMetadataError(`A lesson can have at most ${MAX_STANDARDS} standards.`));
  });
});

describe('single value normalizers', () => {
  it('rejects empty and over-long tags and standards', () => {
    expect(() => normalizeTag('   ')).toThrow(/Tag must not be empty/);
    expect(() => normalizeTag('x'.repeat(41))).toThrow(/Tags must be 40 characters or fewer/);
    expect(() => normalizeStandard('   ')).toThrow(/Standard must not be empty/);
    expect(() => normalizeStandard('x'.repeat(121))).toThrow(
      /Standards must be 120 characters or fewer/,
    );
  });

  it('returns normalized single values', () => {
    expect(normalizeTag('  Self   paced ')).toBe('Self paced');
    expect(normalizeStandard('  CCSS  A ')).toBe('CCSS A');
  });
});
