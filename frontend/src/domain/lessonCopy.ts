import { newId } from './lesson';
import type { Lesson, Segment } from './types';

export interface NewLessonFromOptions {
  title: string;
  includeRoster: boolean;
}

/**
 * Build a fresh lesson from an existing one: same flow, layouts, notes, and
 * engagement, with a new identity, no lesson date, and no seat assignments.
 * The roster and class link carry over only when requested.
 */
export function newLessonFrom(source: Lesson, options: NewLessonFromOptions): Lesson {
  const now = new Date().toISOString();
  const copy = structuredClone(source);

  copy.id = newId('lesson');
  copy.title = options.title.trim() || `${source.title} (copy)`;
  copy.createdAt = now;
  copy.updatedAt = now;
  copy.lessonDate = null;

  if (!options.includeRoster) {
    copy.roster = [];
    copy.classId = null;
  }

  copy.segments = copy.segments.map((segment): Segment => {
    if (segment.kind !== 'layout') return segment;
    return {
      ...segment,
      canvas: {
        ...segment.canvas,
        nodes: segment.canvas.nodes.map((node) => ({ ...node, assignedStudentIds: [] })),
      },
    };
  });

  return copy;
}
