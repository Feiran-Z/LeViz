import { activityGuidelines } from '../activityGuidelines';
import { createEngagement } from '../engagement';
import { createLayoutSegment, createLesson, createNodeNote, createTextSegment } from '../lesson';
import { applyTemplate, templateFor } from '../templates';
import { textTemplateFor } from '../textTemplates';
import type { Lesson, Segment } from '../types';
import { validateLessonDocument } from '../validate';
import { LessonBriefError, parseLessonBrief, type LessonBriefSegment } from './lessonBrief';
import { markdownToRichTextDoc } from './markdown';

function buildTextSegment(segment: Extract<LessonBriefSegment, { kind: 'text' }>, index: number): Segment {
  const template = textTemplateFor(segment.template);
  if (!template) {
    throw new Error(`segments[${index}].template “${segment.template}” is not a known text template.`);
  }
  const content = markdownToRichTextDoc(segment.content, `segments[${index}].content`);
  const built = createTextSegment(segment.title ?? template.title, content, segment.durationMin);
  if (segment.engagement) built.engagement = createEngagement(segment.engagement);
  return built;
}

function availableNodeLabels(
  segment: Extract<LessonBriefSegment, { kind: 'layout' }>,
  classSize: number,
): string[] {
  const template = templateFor(segment.template);
  if (!template) return [];
  return [...new Set(template.buildNodes(classSize).map((node) => node.label))];
}

function buildLayoutSegment(
  segment: Extract<LessonBriefSegment, { kind: 'layout' }>,
  index: number,
  classSize: number,
): Segment {
  const template = templateFor(segment.template);
  if (!template) {
    throw new Error(`segments[${index}].template “${segment.template}” is not an allowed layout template.`);
  }
  const built = createLayoutSegment(template.id);
  built.title = segment.title ?? template.name;
  built.durationMin = segment.durationMin;
  if (segment.engagement) built.engagement = createEngagement(segment.engagement);
  const instructions = segment.instructions?.trim() ?? '';
  built.instructions = instructions.length > 0 ? instructions : activityGuidelines(template.id);
  built.canvas = applyTemplate(
    { width: template.canvasWidth, height: template.canvasHeight, nodes: [] },
    template,
    classSize,
  );

  for (const [noteIndex, note] of segment.notes.entries()) {
    const matches = built.canvas.nodes.filter((node) => node.label === note.nodeLabel);
    if (matches.length === 0) {
      const labels = availableNodeLabels(segment, classSize).map((label) => `“${label}”`).join(', ');
      throw new Error(
        `segments[${index}].notes[${noteIndex}].nodeLabel “${note.nodeLabel}” does not match any node in this layout. Available node labels: ${labels}.`,
      );
    }
    if (matches.length > 1) {
      throw new Error(
        `segments[${index}].notes[${noteIndex}].nodeLabel “${note.nodeLabel}” matches more than one node in this layout. Use a unique node label.`,
      );
    }
    const [node] = matches;
    if (!node) continue;
    node.note = createNodeNote(note.title, note.body);
  }

  return built;
}

export function buildLessonFromBrief(json: string): Lesson {
  try {
    const brief = parseLessonBrief(json);
    const lesson = createLesson(brief.title);
    lesson.lessonDate = brief.lessonDate;
    lesson.durationMin = brief.durationMin;
    lesson.classSize = brief.classSize;
    lesson.segments = brief.segments.map((segment, index) =>
      segment.kind === 'text'
        ? buildTextSegment(segment, index)
        : buildLayoutSegment(segment, index, brief.classSize),
    );
    return validateLessonDocument(lesson);
  } catch (cause) {
    if (cause instanceof LessonBriefError) throw cause;
    throw new LessonBriefError(cause instanceof Error ? cause.message : 'could not build the lesson.');
  }
}
