import { totalMinutes } from './lesson';
import type { CanvasNode, LayoutSegment, Lesson, Student } from './types';

export type ReadinessSeverity = 'warning' | 'info';

export interface ReadinessIssue {
  id: string;
  severity: ReadinessSeverity;
  kind: string;
  message: string;
  segmentId?: string;
  segmentTitle?: string;
}

export interface LessonReadiness {
  warnings: number;
  info: number;
  ready: boolean;
  issues: ReadinessIssue[];
}

function hasNoteContent(node: CanvasNode): boolean {
  return Boolean(node.note && (node.note.title.trim() || node.note.body.trim()));
}

/**
 * Advisory pre-flight check. A lesson is ready when it has no warnings; info
 * issues (such as running under the period) are shown but do not block.
 */
export function assessLessonReadiness(lesson: Lesson, students: Student[]): LessonReadiness {
  const issues: ReadinessIssue[] = [];
  const add = (
    severity: ReadinessSeverity,
    kind: string,
    message: string,
    segment?: LayoutSegment,
  ) => {
    issues.push({
      id: `${kind}:${segment?.id ?? 'lesson'}`,
      severity,
      kind,
      message,
      ...(segment ? { segmentId: segment.id, segmentTitle: segment.title } : {}),
    });
  };

  const planned = totalMinutes(lesson.segments);
  if (lesson.segments.length === 0) {
    add('warning', 'no-segments', 'Add at least one segment.');
  } else if (lesson.durationMin > 0) {
    if (planned > lesson.durationMin) {
      add(
        'warning',
        'time-over',
        `${planned - lesson.durationMin} min over the ${lesson.durationMin}-min period.`,
      );
    } else if (planned < lesson.durationMin) {
      const under = lesson.durationMin - planned;
      if (planned < lesson.durationMin * 0.8) {
        add(
          'warning',
          'time-under',
          `${under} min under the ${lesson.durationMin}-min period (under 80%).`,
        );
      } else {
        add('info', 'time-under', `${under} min under the ${lesson.durationMin}-min period.`);
      }
    }
  }

  const layouts = lesson.segments.filter(
    (segment): segment is LayoutSegment => segment.kind === 'layout',
  );
  if (students.length === 0) {
    add('warning', 'no-roster', 'No students on the roster.');
  }

  for (const segment of layouts) {
    const nodes = segment.canvas.nodes;

    if (nodes.length === 0) {
      add('warning', 'no-furniture', 'No furniture placed.', segment);
    }
    if (segment.instructions.trim() === '') {
      add('warning', 'no-instructions', 'Add activity instructions.', segment);
    }
    if (segment.activityType === 'station-rotation') {
      const missingPrompts = nodes.filter(
        (node) => node.type === 'station' && node.capacity > 0 && !hasNoteContent(node),
      );
      if (missingPrompts.length > 0) {
        add(
          'warning',
          'station-prompts',
          missingPrompts.length === 1
            ? '1 station has no prompt.'
            : `${missingPrompts.length} stations have no prompts.`,
          segment,
        );
      }
    }

    const capacityNodes = nodes.filter((node) => node.capacity > 0);
    if (capacityNodes.length === 0 || students.length === 0) continue;

    const assigned = new Set(nodes.flatMap((node) => node.assignedStudentIds));
    const unassigned = students.filter((student) => !assigned.has(student.id));
    const assignedCount = students.length - unassigned.length;

    if (assignedCount === 0) {
      add('warning', 'no-students', 'No students assigned.', segment);
    } else if (unassigned.length > 0) {
      add(
        'warning',
        'unassigned',
        `${unassigned.length} ${unassigned.length === 1 ? 'student' : 'students'} unassigned.`,
        segment,
      );
    }

    const seats = capacityNodes.reduce((sum, node) => sum + node.capacity, 0);
    if (seats < students.length) {
      add('warning', 'seats-short', `${seats} seats for ${students.length} students.`, segment);
    }

    const overCapacity = nodes.filter(
      (node) => node.assignedStudentIds.length > node.capacity,
    ).length;
    if (overCapacity > 0) {
      add(
        'warning',
        'over-capacity',
        overCapacity === 1
          ? '1 node is over capacity.'
          : `${overCapacity} nodes are over capacity.`,
        segment,
      );
    }
  }

  const warnings = issues.filter((issue) => issue.severity === 'warning').length;
  const info = issues.filter((issue) => issue.severity === 'info').length;
  return { warnings, info, ready: warnings === 0, issues };
}
