import { describe, expect, it } from 'vitest';
import { createCanvasNode, createLayoutSegment, createLesson, createStudent, createTextSegment } from './lesson';
import { MAX_LESSON_FILE_BYTES, parseLesson, SCHEMA_VERSION, serializeLesson } from './serialize';
import type { Lesson } from './types';

function richLesson(): Lesson {
  const lesson = createLesson('Round-trip lesson');
  lesson.roster = [
    createStudent('Ada', { tags: ['strong reader'], notWith: [], togetherWith: [] }),
    createStudent('Grace', { tags: [], notWith: [], togetherWith: [] }),
  ];
  lesson.roster[0]!.notWith = [lesson.roster[1]!.id];
  lesson.segments = [createTextSegment('Do Now'), createLayoutSegment('harkness')];
  const layout = lesson.segments[1];
  if (layout && layout.kind === 'layout') {
    const node = createCanvasNode('station', 120, 80, {
      label: 'Station A',
      capacity: 3,
      note: { title: 'Prompt', body: 'Discuss the opening question.' },
      rotation: 15,
    });
    node.assignedStudentIds = [lesson.roster[0]!.id];
    layout.canvas.nodes = [node];
    layout.instructions = 'Move clockwise every eight minutes.';
  }
  return lesson;
}

describe('serialize', () => {
  it('round-trips a full lesson identically', () => {
    const lesson = richLesson();
    const restored = parseLesson(serializeLesson(lesson));
    expect(JSON.stringify(restored)).toBe(JSON.stringify(lesson));
  });

  it('rejects documents that omit engagement instead of filling defaults', () => {
    const lesson = createLesson('Old engagement');
    const text = createTextSegment('Do Now');
    const layout = createLayoutSegment('station-rotation');
    layout.canvas.nodes = [createCanvasNode('station', 0, 0)];
    delete (text as { engagement?: unknown }).engagement;
    delete (layout as { engagement?: unknown }).engagement;
    delete (layout.canvas.nodes[0] as { engagement?: unknown }).engagement;
    lesson.segments = [text, layout];

    expect(() => parseLesson(serializeLesson(lesson))).toThrow(/engagement must be an object/);
  });

  it('migrates v1 lessons by adding empty planning metadata', () => {
    const lesson = createLesson('Old planning');
    lesson.classId = 'class_1';
    const raw = JSON.parse(JSON.stringify({ schemaVersion: 1, lesson })) as {
      schemaVersion: number;
      lesson: Record<string, unknown>;
    };
    delete raw.lesson['unitId'];
    delete raw.lesson['tags'];
    delete raw.lesson['standards'];

    const restored = parseLesson(JSON.stringify(raw));

    expect(restored.unitId).toBeNull();
    expect(restored.tags).toEqual([]);
    expect(restored.standards).toEqual([]);
    expect(restored.classId).toBe('class_1');
  });

  it('round-trips a lesson classId', () => {
    const lesson = createLesson('Class lesson');
    lesson.classId = 'class_1';
    expect(parseLesson(serializeLesson(lesson)).classId).toBe('class_1');
  });

  it('rejects a missing classId', () => {
    const lesson = createLesson('Old class lesson');
    const raw = JSON.parse(JSON.stringify({ schemaVersion: 1, lesson })) as {
      lesson: Record<string, unknown>;
    };
    delete raw.lesson['classId'];
    expect(() => parseLesson(JSON.stringify(raw))).toThrow(/classId is required/);
  });

  it('writes the schema version', () => {
    const parsed = JSON.parse(serializeLesson(createLesson())) as { schemaVersion: number };
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('rejects a missing classSize', () => {
    const lesson = createLesson('Old');
    const raw = JSON.parse(
      JSON.stringify({
        schemaVersion: 1,
        lesson: { ...lesson, roster: [createStudent('A'), createStudent('B')] },
      }),
    ) as { lesson: Record<string, unknown> };
    delete raw.lesson['classSize'];
    expect(() => parseLesson(JSON.stringify(raw))).toThrow(/classSize/);

    const empty = JSON.parse(JSON.stringify({ schemaVersion: 1, lesson: { ...lesson, roster: [] } })) as {
      lesson: Record<string, unknown>;
    };
    delete empty.lesson['classSize'];
    expect(() => parseLesson(JSON.stringify(empty))).toThrow(/classSize/);
  });

  it('rejects a non-numeric classSize', () => {
    const lesson = createLesson();
    const raw = { schemaVersion: 1, lesson: { ...lesson, classSize: 'lots' } };
    expect(() => parseLesson(JSON.stringify(raw))).toThrow(/classSize/);
  });

  it('rejects invalid JSON', () => {
    expect(() => parseLesson('{nope')).toThrow(/not valid JSON/);
  });

  it('rejects a missing lesson', () => {
    expect(() => parseLesson(JSON.stringify({ schemaVersion: 1 }))).toThrow(/missing lesson/);
  });

  it('rejects a future schema version', () => {
    expect(() => parseLesson(JSON.stringify({ schemaVersion: 99, lesson: {} }))).toThrow(/newer/);
  });

  it('rejects a malformed segment', () => {
    const lesson = createLesson('Malformed');
    lesson.segments = [{} as never];
    expect(() => parseLesson(serializeLesson(lesson))).toThrow(/segment/);
  });

  it('rejects an unknown canvas node type', () => {
    const lesson = createLesson('Bad node');
    const layout = createLayoutSegment('custom');
    layout.canvas.nodes = [
      { ...createCanvasNode('station', 0, 0), type: 'spaceship' as never },
    ];
    lesson.segments = [layout];
    expect(() => parseLesson(serializeLesson(lesson))).toThrow(/not supported/);
  });

  it('rejects duplicate student and segment ids', () => {
    const lesson = createLesson('Duplicates');
    const student = createStudent('Ada');
    lesson.roster = [student, { ...student }];
    expect(() => parseLesson(serializeLesson(lesson))).toThrow(/duplicate student id/);

    const other = createLesson('Duplicate segments');
    const first = createTextSegment('One');
    other.segments = [first, { ...first, title: 'Two' }];
    expect(() => parseLesson(serializeLesson(other))).toThrow(/duplicate id/);
  });

  it('rejects assignments to students outside the roster', () => {
    const lesson = createLesson('Unknown assignment');
    lesson.roster = [createStudent('Ada')];
    const layout = createLayoutSegment('custom');
    layout.canvas.nodes = [
      createCanvasNode('station', 0, 0, { assignedStudentIds: ['missing'] }),
    ];
    lesson.segments = [layout];
    expect(() => parseLesson(serializeLesson(lesson))).toThrow(/unknown student/);
  });

  it('rejects invalid geometry and over-capacity nodes', () => {
    const lesson = createLesson('Geometry');
    lesson.roster = [createStudent('Ada')];
    const layout = createLayoutSegment('custom');
    layout.canvas.nodes = [
      createCanvasNode('station', 0, 0, { width: -1 }),
    ];
    lesson.segments = [layout];
    expect(() => parseLesson(serializeLesson(lesson))).toThrow(/width/);

    const over = createLesson('Over capacity');
    over.roster = [createStudent('Ada')];
    const overLayout = createLayoutSegment('custom');
    overLayout.canvas.nodes = [
      createCanvasNode('station', 0, 0, {
        capacity: 0,
        assignedStudentIds: [over.roster[0]!.id],
      }),
    ];
    over.segments = [overLayout];
    expect(() => parseLesson(serializeLesson(over))).toThrow(/capacity/);
  });

  it('rejects unsafe links and unsupported rich-text nodes', () => {
    const unsafe = createLesson('Unsafe link');
    const segment = createTextSegment('Open');
    segment.content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'click',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
          ],
        },
      ],
    };
    unsafe.segments = [segment];
    expect(() => parseLesson(serializeLesson(unsafe))).toThrow(/link href/);

    const unsupported = createLesson('Unsupported rich text');
    const rich = createTextSegment('Open');
    rich.content = { type: 'doc', content: [{ type: 'image', attrs: { src: 'x' } }] };
    unsupported.segments = [rich];
    expect(() => parseLesson(serializeLesson(unsupported))).toThrow(/unsupported rich-text node/);
  });

  it('accepts safe links and round-trips them', () => {
    const lesson = createLesson('Safe link');
    const segment = createTextSegment('Open');
    segment.content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'lesson',
              marks: [{ type: 'link', attrs: { href: 'https://example.com/lesson' } }],
            },
          ],
        },
      ],
    };
    lesson.segments = [segment];
    expect(JSON.stringify(parseLesson(serializeLesson(lesson)))).toBe(JSON.stringify(lesson));
  });

  it('rejects oversized lesson files before parsing', () => {
    expect(() => parseLesson('x'.repeat(MAX_LESSON_FILE_BYTES + 1))).toThrow(/too large/);
  });
});
