import { describe, expect, it } from 'vitest';
import { MAX_LESSON_BRIEF_BYTES } from '../backupLimits';
import { createLesson } from '../lesson';
import { serializeLesson } from '../serialize';
import {
  isLessonBriefJson,
  LESSON_BRIEF_KIND,
  LESSON_BRIEF_VERSION,
  parseLessonBrief,
} from './lessonBrief';

function textSegment(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'text',
    template: 'do-now',
    durationMin: 5,
    content: 'Hello **world**',
    ...overrides,
  };
}

function layoutSegment(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'layout',
    template: 'harkness',
    durationMin: 45,
    ...overrides,
  };
}

function draft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: LESSON_BRIEF_KIND,
    briefVersion: LESSON_BRIEF_VERSION,
    title: 'A lesson',
    lessonDate: null,
    durationMin: 50,
    classSize: 24,
    segments: [textSegment(), layoutSegment()],
    ...overrides,
  };
}

function json(value: unknown): string {
  return JSON.stringify(value);
}

function expectError(input: unknown, pattern: RegExp): void {
  const text = typeof input === 'string' ? input : json(input);
  expect(() => parseLessonBrief(text)).toThrow(pattern);
}

describe('parseLessonBrief', () => {
  it('parses a valid draft and leaves omitted optional fields absent', () => {
    const parsed = parseLessonBrief(json(draft()));
    expect(parsed).toEqual({
      kind: LESSON_BRIEF_KIND,
      briefVersion: 1,
      title: 'A lesson',
      lessonDate: null,
      durationMin: 50,
      classSize: 24,
      segments: [
        { kind: 'text', template: 'do-now', durationMin: 5, content: 'Hello **world**' },
        { kind: 'layout', template: 'harkness', durationMin: 45, notes: [] },
      ],
    });
  });

  it('keeps optional fields and fills omitted note text with empty strings', () => {
    const parsed = parseLessonBrief(
      json(
        draft({
          lessonDate: '2026-03-01',
          title: '  A lesson  ',
          segments: [
            textSegment({
              title: 'Warm-up',
              engagement: { cognitive: 'high', behavioral: 'medium', affective: 'low' },
            }),
            layoutSegment({
              title: 'Circle',
              instructions: 'Talk in pairs.',
              notes: [
                { nodeLabel: 'Seat 1', title: 'Prompt', body: 'Explain your idea.' },
                { nodeLabel: 'Teacher', body: 'Listen for reasoning.' },
              ],
              engagement: { cognitive: 'medium', behavioral: 'high', affective: 'low' },
            }),
          ],
        }),
      ),
    );

    expect(parsed.title).toBe('A lesson');
    expect(parsed.lessonDate).toBe('2026-03-01');
    expect(parsed.segments[0]).toEqual({
      kind: 'text',
      template: 'do-now',
      title: 'Warm-up',
      durationMin: 5,
      content: 'Hello **world**',
      engagement: { cognitive: 'high', behavioral: 'medium', affective: 'low' },
    });
    expect(parsed.segments[1]).toEqual({
      kind: 'layout',
      template: 'harkness',
      title: 'Circle',
      durationMin: 45,
      instructions: 'Talk in pairs.',
      notes: [
        { nodeLabel: 'Seat 1', title: 'Prompt', body: 'Explain your idea.' },
        { nodeLabel: 'Teacher', title: '', body: 'Listen for reasoning.' },
      ],
      engagement: { cognitive: 'medium', behavioral: 'high', affective: 'low' },
    });
  });

  it('accepts one surrounding json code fence', () => {
    expect(parseLessonBrief('```json\n' + json(draft()) + '\n```').title).toBe('A lesson');
    expect(parseLessonBrief('```\n' + json(draft()) + '\n```').title).toBe('A lesson');
  });

  it('rejects malformed JSON, non-object roots, and bad fences', () => {
    expectError('{', /not valid JSON/);
    expectError('[]', /root must be one JSON object/);
    expectError('```json\n' + json(draft()), /not closed or has text after it/);
    expectError('```json\n' + json(draft()) + '\n```\nThanks', /not closed or has text after it/);
    expectError('```JSON5\n' + json(draft()) + '\n```', /single .*code fence/);
    expectError('```json\n```', /the code fence is empty/);
  });

  it('rejects wrong kinds, versions, and unknown top-level fields', () => {
    expectError(draft({ kind: 'other' }), /kind must be “leviz-lesson-brief”/);
    expectError(draft({ briefVersion: 0 }), /briefVersion must be 1/);
    expectError(draft({ briefVersion: 1.5 }), /briefVersion must be 1/);
    expectError(draft({ briefVersion: '1' }), /briefVersion must be 1/);
    expectError(draft({ briefVersion: 2 }), /briefVersion 2 is newer/);
    expectError(draft({ id: 'lesson-1' }), /id: unknown field/);
    expectError(draft({ roster: [] }), /roster: unknown field/);
  });

  it('validates top-level fields', () => {
    expectError(draft({ title: '   ' }), /title must not be empty/);
    expectError(draft({ lessonDate: 'March 1' }), /lessonDate must be YYYY-MM-DD/);
    expectError(draft({ lessonDate: '2026-02-30' }), /real calendar date/);
    expectError(draft({ lessonDate: 20260301 }), /lessonDate must be YYYY-MM-DD/);
    expectError(draft({ durationMin: 0 }), /durationMin must be a positive whole number/);
    expectError(draft({ durationMin: 1.5 }), /durationMin must be a positive whole number/);
    expectError(draft({ durationMin: '50' }), /durationMin must be a positive whole number/);
    expectError(draft({ classSize: 0 }), /classSize must be a whole number from 1 to 200/);
    expectError(draft({ classSize: 201 }), /classSize must be a whole number from 1 to 200/);
    expectError(draft({ classSize: 2.5 }), /classSize must be a whole number from 1 to 200/);
    expectError(draft({ classSize: '24' }), /classSize must be a whole number from 1 to 200/);
    expectError(draft({ segments: [] }), /segments must contain at least one segment/);
    expectError(draft({ segments: 'not an array' }), /segments must be a non-empty array/);
  });

  it('rejects unknown and malformed segment fields', () => {
    expectError(draft({ segments: [textSegment({ id: 'seg-1' })] }), /segments\[0\]\.id: unknown field/);
    expectError(draft({ segments: [{ ...textSegment(), kind: 'video' }] }), /segments\[0\]\.kind/);
    expectError(draft({ segments: [textSegment({ notes: [] })] }), /segments\[0\]\.notes: unknown field/);
    expectError(draft({ segments: [layoutSegment({ content: 'text' })] }), /segments\[0\]\.content: unknown field/);
    expectError(draft({ segments: [textSegment({ title: ' ' })] }), /segments\[0\]\.title must not be empty/);
    expectError(draft({ segments: [textSegment({ durationMin: 0 })] }), /segments\[0\]\.durationMin/);
    expectError(draft({ segments: [layoutSegment({ instructions: 42 })] }), /segments\[0\]\.instructions must be a string/);
  });

  it('rejects invalid text templates and content', () => {
    expectError(draft({ segments: [textSegment({ template: 'nope' })] }), /not a known text template/);
    expectError(draft({ segments: [textSegment({ template: '' })] }), /must be a text template ID/);
    expectError(draft({ segments: [textSegment({ content: undefined })] }), /content must be a string/);
    expectError(draft({ segments: [textSegment({ content: '   ' })] }), /content must not be empty/);
  });

  it('rejects invalid layout templates, notes, and duplicate note labels', () => {
    expectError(draft({ segments: [layoutSegment({ template: 'custom' })] }), /not an allowed layout template/);
    expectError(draft({ segments: [layoutSegment({ template: 'free-for-all' })] }), /not an allowed layout template/);
    expectError(draft({ segments: [layoutSegment({ template: 'nope' })] }), /not an allowed layout template/);
    expectError(draft({ segments: [layoutSegment({ notes: 'nope' })] }), /notes must be an array/);
    expectError(
      draft({ segments: [layoutSegment({ notes: [{ title: 'No label' }] })] }),
      /nodeLabel must be a string/,
    );
    expectError(
      draft({ segments: [layoutSegment({ notes: [{ nodeLabel: ' Teacher ' }] })] }),
      /must include a title or a body/,
    );
    expectError(
      draft({
        segments: [
          layoutSegment({
            notes: [
              { nodeLabel: 'Teacher', title: 'One' },
              { nodeLabel: 'Teacher', body: 'Two' },
            ],
          }),
        ],
      }),
      /more than one note for nodeLabel “Teacher”/,
    );
    expectError(
      draft({
        segments: [
          layoutSegment({
            notes: [{ nodeLabel: 'Teacher', title: 'A', extra: true }],
          }),
        ],
      }),
      /notes\[0\]\.extra: unknown field/,
    );
  });

  it('requires a complete engagement design when engagement is present', () => {
    expectError(
      draft({ segments: [textSegment({ engagement: { cognitive: 'high' } })] }),
      /behavioral must be low, medium, or high/,
    );
    expectError(
      draft({
        segments: [
          textSegment({
            engagement: { cognitive: 'high', behavioral: 'sometimes', affective: 'low' },
          }),
        ],
      }),
      /behavioral must be low, medium, or high/,
    );
    expectError(
      draft({
        segments: [
          textSegment({
            engagement: { cognitive: 'high', behavior: 'medium', affective: 'low' },
          }),
        ],
      }),
      /behavior: unknown field/,
    );
    expectError(draft({ segments: [textSegment({ engagement: null })] }), /engagement must be an object/);
  });

  it('rejects oversized drafts before parsing', () => {
    expectError('x'.repeat(MAX_LESSON_BRIEF_BYTES + 1), /file is too large/);
  });

  it('prefixes errors with a stable draft message', () => {
    expect(() => parseLessonBrief('{')).toThrow(/^Invalid AI lesson draft:/);
  });
});

describe('isLessonBriefJson', () => {
  it('detects plain and fenced drafts only', () => {
    expect(isLessonBriefJson(json(draft()))).toBe(true);
    expect(isLessonBriefJson('```json\n' + json(draft()) + '\n```')).toBe(true);
    expect(isLessonBriefJson(json({ kind: 'leviz-workspace' }))).toBe(false);
    expect(isLessonBriefJson(json(createLesson()))).toBe(false);
    expect(isLessonBriefJson(serializeLesson(createLesson()))).toBe(false);
    expect(isLessonBriefJson('{')).toBe(false);
  });
});
