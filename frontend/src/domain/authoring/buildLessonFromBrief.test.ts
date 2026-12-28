import { describe, expect, it } from 'vitest';
import { activityGuidelines } from '../activityGuidelines';
import { createEngagement } from '../engagement';
import { assessLessonReadiness } from '../readiness';
import { parseLesson, serializeLesson } from '../serialize';
import { instantiateTemplate, templateFor } from '../templates';
import type { CanvasNode, LayoutSegment, Lesson, TextSegment } from '../types';
import { validateLessonDocument } from '../validate';
import { buildLessonFromBrief } from './buildLessonFromBrief';
import { LESSON_BRIEF_KIND, LessonBriefError } from './lessonBrief';

type DraftSegment = Record<string, unknown>;

function draft(segments: DraftSegment[], overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    kind: LESSON_BRIEF_KIND,
    briefVersion: 1,
    title: 'Draft lesson',
    lessonDate: null,
    durationMin: 50,
    classSize: 20,
    segments,
    ...overrides,
  });
}

function layoutShape(nodes: CanvasNode[]) {
  return nodes.map((node) => ({
    type: node.type,
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    rotation: node.rotation,
    label: node.label,
    capacity: node.capacity,
    engagement: node.engagement,
    note: node.note,
    assignedStudentIds: node.assignedStudentIds,
  }));
}

function textAndLayout(lesson: Lesson): { text: TextSegment; layout: LayoutSegment } {
  const [text, layout] = lesson.segments;
  if (!text || text.kind !== 'text' || !layout || layout.kind !== 'layout') {
    throw new Error('Expected a text segment followed by a layout segment.');
  }
  return { text, layout };
}

describe('buildLessonFromBrief', () => {
  it('builds text and layout segments through the canonical constructors', () => {
    const lesson = buildLessonFromBrief(
      draft(
        [
          {
            kind: 'text',
            template: 'do-now',
            durationMin: 5,
            content: '## Warm-up\n\nHello **class**.',
          },
          { kind: 'layout', template: 'harkness', durationMin: 45 },
        ],
        { title: 'Testing the draft', lessonDate: '2026-12-28' },
      ),
    );

    expect(lesson.id).toMatch(/^lesson_/);
    expect(lesson.title).toBe('Testing the draft');
    expect(lesson.lessonDate).toBe('2026-12-28');
    expect(lesson.durationMin).toBe(50);
    expect(lesson.classSize).toBe(20);
    expect(lesson.classId).toBeNull();
    expect(lesson.roster).toEqual([]);
    expect(lesson.segments).toHaveLength(2);

    const { text, layout } = textAndLayout(lesson);
    expect(text.title).toBe('Do Now');
    expect(text.durationMin).toBe(5);
    expect(text.engagement).toEqual(createEngagement());
    expect(text.content?.content?.[0]).toEqual({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Warm-up' }],
    });

    const template = templateFor('harkness');
    if (!template) throw new Error('Harkness template is missing.');
    expect(layout.title).toBe('Harkness discussion');
    expect(layout.durationMin).toBe(45);
    expect(layout.activityType).toBe('harkness');
    expect(layout.instructions).toBe(activityGuidelines('harkness'));
    expect(layout.engagement).toEqual(createEngagement());
    expect(layout.canvas.width).toBe(template.canvasWidth);
    expect(layout.canvas.height).toBe(template.canvasHeight);
    expect(layoutShape(layout.canvas.nodes)).toEqual(
      layoutShape(instantiateTemplate(template, 20)),
    );

    expect(() => validateLessonDocument(lesson)).not.toThrow();
    expect(parseLesson(serializeLesson(lesson))).toEqual(lesson);
  });

  it('applies title, instruction, note, and engagement overrides', () => {
    const engagement = { cognitive: 'high', behavioral: 'low', affective: 'medium' } as const;
    const lesson = buildLessonFromBrief(
      draft(
        [
          {
            kind: 'text',
            template: 'blank',
            title: 'Teacher notes',
            durationMin: 10,
            content: 'Plain text.',
            engagement,
          },
          {
            kind: 'layout',
            template: 'group-discussion',
            title: 'Small-group talk',
            durationMin: 30,
            instructions: '  Move clockwise.  ',
            notes: [{ nodeLabel: 'Table 3', title: 'Prompt', body: 'Do this' }],
            engagement,
          },
        ],
        { classSize: 24 },
      ),
    );

    const { text, layout } = textAndLayout(lesson);
    expect(text.title).toBe('Teacher notes');
    expect(text.engagement).toEqual(engagement);
    expect(text.content?.content?.[0]).toEqual({
      type: 'paragraph',
      content: [{ type: 'text', text: 'Plain text.' }],
    });
    expect(text.content?.content).toBeDefined();

    expect(layout.title).toBe('Small-group talk');
    expect(layout.instructions).toBe('Move clockwise.');
    expect(layout.engagement).toEqual(engagement);
    expect(layout.canvas.nodes.find((node) => node.label === 'Table 3')?.note).toEqual({
      title: 'Prompt',
      body: 'Do this',
    });
    expect(layout.canvas.nodes.filter((node) => node.note)).toHaveLength(1);
  });

  it.each([
    'harkness',
    'debate',
    'mock-trial',
    'group-discussion',
    'gallery-walk',
    'station-rotation',
  ] as const)('applies the %s template geometry for class size 24', (templateId) => {
    const lesson = buildLessonFromBrief(
      draft([{ kind: 'layout', template: templateId, durationMin: 30 }], { classSize: 24 }),
    );
    const segment = lesson.segments[0];
    if (!segment || segment.kind !== 'layout') throw new Error('Expected a layout segment.');
    const template = templateFor(templateId);
    if (!template) throw new Error(`Template ${templateId} is missing.`);

    expect(layoutShape(segment.canvas.nodes)).toEqual(
      layoutShape(instantiateTemplate(template, 24)),
    );
    expect(layoutShape(segment.canvas.nodes).length).toBeGreaterThan(0);
  });

  it('lets readiness flag missing station prompts until all stations are annotated', () => {
    const segment = { kind: 'layout', template: 'station-rotation', durationMin: 30 };
    const missing = buildLessonFromBrief(draft([segment]));
    const missingKinds = assessLessonReadiness(missing, []).issues.map((issue) => issue.kind);
    expect(missingKinds).toContain('station-prompts');
    expect(missingKinds).not.toContain('no-instructions');

    const notes = ['Station 1', 'Station 2', 'Station 3', 'Station 4'].map((nodeLabel) => ({
      nodeLabel,
      title: `Prompt for ${nodeLabel}`,
    }));
    const annotated = buildLessonFromBrief(draft([{ ...segment, notes }]));
    const annotatedKinds = assessLessonReadiness(annotated, []).issues.map((issue) => issue.kind);
    expect(annotatedKinds).not.toContain('station-prompts');
    expect(annotatedKinds).toContain('no-roster');
  });

  it('reports a note label that is not in the generated layout', () => {
    const json = draft([
      {
        kind: 'layout',
        template: 'harkness',
        durationMin: 30,
        notes: [{ nodeLabel: 'Nonexistent', title: 'Note' }],
      },
    ]);

    expect(() => buildLessonFromBrief(json)).toThrow(LessonBriefError);
    expect(() => buildLessonFromBrief(json)).toThrow(/does not match any node in this layout/);
  });

  it('wraps Markdown errors with the segment path and line number', () => {
    const json = draft([
      {
        kind: 'text',
        template: 'blank',
        durationMin: 5,
        content: 'Use `code` here.',
      },
    ]);

    expect(() => buildLessonFromBrief(json)).toThrow(LessonBriefError);
    expect(() => buildLessonFromBrief(json)).toThrow(
      /Invalid AI lesson draft: segments\[0\]\.content line 1: inline code is not supported/,
    );
  });
});
