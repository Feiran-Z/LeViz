import { describe, expect, it } from 'vitest';
import {
  createLayoutSegment,
  createLesson,
  createStudent,
  createTextSegment,
} from '../../domain/lesson';
import { summarize } from './index';

describe('summarize readiness', () => {
  it('attaches warning counts for a blank layout', () => {
    const lesson = createLesson('Needs review');
    lesson.segments = [createLayoutSegment('custom')];
    expect(summarize(lesson).readiness).toEqual({ warnings: 4, ready: false });
  });

  it('marks an on-time text-only lesson ready', () => {
    const lesson = createLesson('Ready');
    lesson.roster = [createStudent('Ada')];
    lesson.segments = [createTextSegment('Opening', null, 70)];
    expect(summarize(lesson).readiness).toEqual({ warnings: 0, ready: true });
  });

  it('treats a lesson with no segments as not ready', () => {
    expect(summarize(createLesson('Empty')).readiness).toEqual({ warnings: 2, ready: false });
  });
});

describe('summarize class link', () => {
  it('includes the linked class id', () => {
    const lesson = createLesson('Linked');
    lesson.classId = 'class_ada';
    expect(summarize(lesson).classId).toBe('class_ada');
  });

  it('reports an unlinked lesson as null', () => {
    expect(summarize(createLesson('Unlinked')).classId).toBeNull();
  });
});
