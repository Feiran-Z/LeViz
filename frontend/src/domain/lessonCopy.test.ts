import { describe, expect, it } from 'vitest';
import {
  createCanvasNode,
  createLayoutSegment,
  createLesson,
  createStudent,
  createTextSegment,
} from './lesson';
import { newLessonFrom } from './lessonCopy';
import type { Lesson } from './types';

function sourceLesson(): Lesson {
  const lesson = createLesson('Original');
  lesson.lessonDate = '2026-12-01';
  lesson.classId = 'class_1';
  lesson.unitId = 'unit_1';
  lesson.tags = ['Algebra', 'Discussion'];
  lesson.standards = ['CCSS.6.RP.A.1'];
  lesson.roster = [createStudent('Ada')];
  const text = createTextSegment(
    'Opening',
    { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] },
    5,
  );
  const layout = createLayoutSegment('group-discussion');
  layout.instructions = 'Discuss the prompt.';
  layout.canvas.nodes = [
    createCanvasNode('desk', 10, 20, {
      capacity: 2,
      assignedStudentIds: [lesson.roster[0]!.id],
      note: { title: 'Group A', body: 'Prompt' },
      engagement: { cognitive: 'high', behavioral: 'medium', affective: 'low' },
    }),
  ];
  lesson.segments = [text, layout];
  return lesson;
}

describe('newLessonFrom', () => {
  it('creates a new lesson with a new id, title, and timestamps', () => {
    const source = sourceLesson();
    source.createdAt = '2020-01-01T00:00:00.000Z';
    const copy = newLessonFrom(source, { title: '  Section 2  ', includeRoster: true });
    expect(copy.id).not.toBe(source.id);
    expect(copy.title).toBe('Section 2');
    expect(copy.lessonDate).toBeNull();
    expect(copy.unitId).toBe('unit_1');
    expect(copy.tags).toEqual(['Algebra', 'Discussion']);
    expect(copy.standards).toEqual(['CCSS.6.RP.A.1']);
    expect(copy.createdAt).not.toBe(source.createdAt);
    expect(Date.parse(copy.createdAt)).toBeGreaterThan(Date.parse(source.createdAt));
    expect(copy.updatedAt).toBe(copy.createdAt);
  });

  it('clears assignments while preserving flow, notes, and segments', () => {
    const source = sourceLesson();
    const copy = newLessonFrom(source, { title: 'Section 2', includeRoster: true });
    const copyLayout = copy.segments.find((segment) => segment.kind === 'layout');
    if (!copyLayout || copyLayout.kind !== 'layout') throw new Error('missing copy layout');
    expect(copyLayout.canvas.nodes[0]!.assignedStudentIds).toEqual([]);
    expect(copyLayout.instructions).toBe('Discuss the prompt.');
    expect(copyLayout.canvas.nodes[0]!.note).toEqual({ title: 'Group A', body: 'Prompt' });
    expect(copyLayout.canvas.nodes[0]!.x).toBe(10);
    expect(copyLayout.canvas.nodes[0]!.y).toBe(20);
    expect(copyLayout.canvas.nodes[0]!.engagement).toEqual({
      cognitive: 'high',
      behavioral: 'medium',
      affective: 'low',
    });
    const copyText = copy.segments.find((segment) => segment.kind === 'text');
    if (!copyText || copyText.kind !== 'text') throw new Error('missing copy text');
    expect(copyText.content?.content?.[0]?.content?.[0]?.text).toBe('Hello');
    expect(copy.segments.map((segment) => segment.id)).toEqual(
      source.segments.map((segment) => segment.id),
    );
    const sourceLayout = source.segments.find((segment) => segment.kind === 'layout');
    if (!sourceLayout || sourceLayout.kind !== 'layout') throw new Error('missing source layout');
    expect(sourceLayout.canvas.nodes[0]!.assignedStudentIds).toHaveLength(1);
  });

  it('keeps the roster and class link only when requested', () => {
    const source = sourceLesson();
    const kept = newLessonFrom(source, { title: 'Same class', includeRoster: true });
    expect(kept.roster).toEqual(source.roster);
    expect(kept.roster).not.toBe(source.roster);
    expect(kept.classId).toBe('class_1');
    const cleared = newLessonFrom(source, { title: 'New class', includeRoster: false });
    expect(cleared.roster).toEqual([]);
    expect(cleared.classId).toBeNull();
  });

  it('does not mutate the source and falls back for an empty title', () => {
    const source = sourceLesson();
    const before = JSON.stringify(source);
    const copy = newLessonFrom(source, { title: '   ', includeRoster: true });
    expect(copy.title).toBe('Original (copy)');
    copy.roster.push(createStudent('Grace'));
    copy.segments[0]!.title = 'Changed';
    const copyLayout = copy.segments.find((segment) => segment.kind === 'layout');
    if (!copyLayout || copyLayout.kind !== 'layout') throw new Error('missing copy layout');
    copyLayout.canvas.nodes[0]!.note!.body = 'Changed';
    expect(source.roster).toHaveLength(1);
    expect(source.segments[0]!.title).toBe('Opening');
    expect(JSON.stringify(source)).toBe(before);
  });
});
