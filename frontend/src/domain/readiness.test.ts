import { describe, expect, it } from 'vitest';
import {
  createCanvasNode,
  createLayoutSegment,
  createLesson,
  createStudent,
  createTextSegment,
} from './lesson';
import { assessLessonReadiness } from './readiness';
import type { LayoutSegment, Lesson, Student } from './types';

const ada = createStudent('Ada');
const grace = createStudent('Grace');
const alan = createStudent('Alan');

function lesson(period = 70): Lesson {
  const value = createLesson('Lesson');
  value.durationMin = period;
  return value;
}

function tables(count: number, capacity: number): LayoutSegment {
  const segment = createLayoutSegment('group-discussion');
  segment.instructions = 'Discuss the prompt.';
  segment.canvas.nodes = Array.from({ length: count }, (_, index) =>
    createCanvasNode('round-table', index * 150, 0, { capacity }),
  );
  return segment;
}

function stations(count: number): LayoutSegment {
  const segment = createLayoutSegment('station-rotation');
  segment.instructions = 'Rotate through the stations.';
  segment.canvas.nodes = Array.from({ length: count }, (_, index) =>
    createCanvasNode('station', index * 180, 0, { capacity: 2 }),
  );
  return segment;
}

function assign(layout: LayoutSegment, nodeIndex: number, students: Student[]): void {
  layout.canvas.nodes[nodeIndex]!.assignedStudentIds = students.map((student) => student.id);
}

describe('assessLessonReadiness', () => {
  it('marks a text-only lesson on time as ready', () => {
    const value = lesson();
    value.segments = [createTextSegment('Opening', null, 70)];
    const report = assessLessonReadiness(value, [ada]);
    expect(report).toEqual({ warnings: 0, info: 0, ready: true, issues: [] });
  });

  it('warns about an empty roster even without a layout', () => {
    const value = lesson();
    value.segments = [createTextSegment('Opening', null, 70)];
    const report = assessLessonReadiness(value, []);
    expect(report.issues).toEqual([
      expect.objectContaining({ kind: 'no-roster', severity: 'warning' }),
    ]);
    expect(report.ready).toBe(false);
  });

  it('warns when planned time is below 80% of the period', () => {
    const below = lesson(70);
    below.segments = [createTextSegment('Opening', null, 55)];
    const belowReport = assessLessonReadiness(below, [ada]);
    expect(belowReport.issues).toContainEqual(
      expect.objectContaining({
        kind: 'time-under',
        severity: 'warning',
        message: '15 min under the 70-min period (under 80%).',
      }),
    );
    expect(belowReport.ready).toBe(false);

    const boundary = lesson(70);
    boundary.segments = [createTextSegment('Opening', null, 56)];
    const boundaryReport = assessLessonReadiness(boundary, [ada]);
    expect(boundaryReport.issues).toContainEqual(
      expect.objectContaining({ kind: 'time-under', severity: 'info' }),
    );
    expect(boundaryReport.ready).toBe(true);
  });

  it('warns when over time and only notes when under time', () => {
    const over = lesson();
    over.segments = [createTextSegment('Opening', null, 80)];
    const overReport = assessLessonReadiness(over, [ada]);
    expect(overReport.issues).toContainEqual(
      expect.objectContaining({ kind: 'time-over', severity: 'warning' }),
    );
    expect(overReport.ready).toBe(false);

    const under = lesson();
    under.segments = [createTextSegment('Opening', null, 60)];
    const underReport = assessLessonReadiness(under, [ada]);
    expect(underReport.issues).toContainEqual(
      expect.objectContaining({ kind: 'time-under', severity: 'info' }),
    );
    expect(underReport).toMatchObject({ warnings: 0, info: 1, ready: true });
  });

  it('warns when there are no segments and skips the time row', () => {
    const report = assessLessonReadiness(lesson(), [ada]);
    expect(report.issues.map((issue) => issue.kind)).toEqual(['no-segments']);
    expect(report).toMatchObject({ warnings: 1, ready: false });
  });

  it('flags a blank custom canvas in a deterministic order', () => {
    const value = lesson();
    value.segments = [createLayoutSegment('custom')];
    const report = assessLessonReadiness(value, [ada]);
    expect(report.issues.map((issue) => issue.kind)).toEqual([
      'time-under',
      'no-furniture',
      'no-instructions',
    ]);
    expect(report).toMatchObject({ warnings: 3, info: 0, ready: false });
  });

  it('reports an empty roster once when a layout holds students', () => {
    const value = lesson();
    value.segments = [tables(1, 2)];
    const report = assessLessonReadiness(value, []);
    expect(report.issues.map((issue) => issue.kind)).toEqual(['time-under', 'no-roster']);
    expect(report).toMatchObject({ warnings: 2, info: 0 });
  });

  it('distinguishes no assignments from partial assignments and short seating', () => {
    const value = lesson();
    const layout = tables(2, 1);
    value.segments = [layout];

    const none = assessLessonReadiness(value, [ada, grace, alan]);
    expect(none.issues).toContainEqual(expect.objectContaining({ kind: 'no-students' }));
    expect(none.issues).toContainEqual(
      expect.objectContaining({ kind: 'seats-short', message: '2 seats for 3 students.' }),
    );
    expect(none.issues.some((issue) => issue.kind === 'unassigned')).toBe(false);

    assign(layout, 0, [ada]);
    assign(layout, 1, [grace]);
    const partial = assessLessonReadiness(value, [ada, grace, alan]);
    expect(partial.issues).toContainEqual(
      expect.objectContaining({ kind: 'unassigned', message: '1 student unassigned.' }),
    );
    expect(partial.issues.some((issue) => issue.kind === 'no-students')).toBe(false);
  });

  it('reports nodes over capacity', () => {
    const value = lesson();
    const layout = tables(1, 2);
    layout.canvas.nodes[0]!.assignedStudentIds = [ada.id, grace.id, alan.id];
    value.segments = [layout];
    const report = assessLessonReadiness(value, [ada, grace, alan]);
    expect(report.issues).toContainEqual(
      expect.objectContaining({ kind: 'over-capacity', message: '1 node is over capacity.' }),
    );
  });

  it('checks station prompts only for station rotation', () => {
    const value = lesson();
    const layout = stations(2);
    value.segments = [layout];
    assign(layout, 0, [ada]);
    assign(layout, 1, [grace]);

    const missing = assessLessonReadiness(value, [ada, grace]);
    expect(missing.issues).toContainEqual(
      expect.objectContaining({ kind: 'station-prompts', message: '2 stations have no prompts.' }),
    );

    layout.canvas.nodes[0]!.note = { title: 'Station 1', body: 'Prompt' };
    layout.canvas.nodes[1]!.note = { title: 'Station 2', body: 'Prompt' };
    const prompted = assessLessonReadiness(value, [ada, grace]);
    expect(prompted.issues.some((issue) => issue.kind === 'station-prompts')).toBe(false);
  });

  it('does not check prompts on role stations in a debate', () => {
    const value = lesson();
    const layout = createLayoutSegment('debate');
    layout.instructions = 'Debate the motion.';
    layout.canvas.nodes = [createCanvasNode('station', 0, 0, { capacity: 2 })];
    assign(layout, 0, [ada]);
    value.segments = [layout];

    const report = assessLessonReadiness(value, [ada]);
    expect(report.issues.some((issue) => issue.kind === 'station-prompts')).toBe(false);
  });

  it('skips student checks for layouts without capacity', () => {
    const value = lesson();
    const layout = createLayoutSegment('gallery-walk');
    layout.durationMin = 60;
    layout.instructions = 'Walk the room and annotate.';
    layout.canvas.nodes = [
      createCanvasNode('wall-anchor', 0, 0),
      createCanvasNode('wall-anchor', 200, 0),
    ];
    value.segments = [layout];

    const report = assessLessonReadiness(value, [ada]);
    expect(report.issues.map((issue) => issue.kind)).toEqual(['time-under']);
    expect(report.ready).toBe(true);
  });

  it('checks each layout independently', () => {
    const value = lesson();
    const first = tables(1, 1);
    const second = tables(1, 1);
    assign(first, 0, [ada]);
    value.segments = [first, second];

    const report = assessLessonReadiness(value, [ada]);
    const noStudents = report.issues.filter((issue) => issue.kind === 'no-students');
    expect(noStudents).toHaveLength(1);
    expect(noStudents[0]!.segmentId).toBe(second.id);
    expect(report.issues.filter((issue) => issue.kind === 'unassigned')).toHaveLength(0);
  });

  it('skips the time check when the period is unset', () => {
    const value = lesson(0);
    value.segments = [createTextSegment('Opening', null, 10)];
    const report = assessLessonReadiness(value, [ada]);
    expect(
      report.issues.some((issue) => issue.kind === 'time-over' || issue.kind === 'time-under'),
    ).toBe(false);
    expect(report.ready).toBe(true);
  });

  it('pluralizes counts and keeps segment titles out of messages', () => {
    const value = lesson();
    const layout = tables(3, 1);
    value.segments = [layout];
    assign(layout, 0, [ada]);

    const report = assessLessonReadiness(value, [ada, grace, alan, createStudent('Maya')]);
    const unassigned = report.issues.find((issue) => issue.kind === 'unassigned');
    expect(unassigned?.message).toBe('3 students unassigned.');
    expect(unassigned?.message).not.toContain(layout.title);
  });

  it('marks a prompted station rotation with full assignments ready', () => {
    const value = lesson(15);
    const layout = stations(2);
    layout.canvas.nodes.forEach((node, index) => {
      node.note = { title: `Station ${index + 1}`, body: 'Prompt' };
    });
    assign(layout, 0, [ada]);
    assign(layout, 1, [grace]);
    value.segments = [layout];

    expect(assessLessonReadiness(value, [ada, grace]).ready).toBe(true);
  });

  it('pluralizes over-capacity nodes', () => {
    const value = lesson();
    const layout = tables(2, 1);
    const maya = createStudent('Maya');
    layout.canvas.nodes[0]!.assignedStudentIds = [ada.id, grace.id];
    layout.canvas.nodes[1]!.assignedStudentIds = [alan.id, maya.id];
    value.segments = [layout];

    const report = assessLessonReadiness(value, [ada, grace, alan, maya]);
    expect(report.issues).toContainEqual(
      expect.objectContaining({ kind: 'over-capacity', message: '2 nodes are over capacity.' }),
    );
  });
});
