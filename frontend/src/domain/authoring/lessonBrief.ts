import { MAX_LESSON_BRIEF_BYTES, formatBytes, utf8ByteLength } from '../backupLimits';
import { ENGAGEMENT_DIMENSIONS, ENGAGEMENT_LEVELS } from '../engagement';
import { MAX_CLASS_SIZE, MIN_CLASS_SIZE } from '../lesson';
import { LAYOUT_TEMPLATES } from '../templates';
import { TEXT_TEMPLATES, type TextTemplateId } from '../textTemplates';
import type { ActivityType, EngagementDesign, EngagementLevel } from '../types';

export const LESSON_BRIEF_KIND = 'leviz-lesson-brief';
export const LESSON_BRIEF_VERSION = 1;

export type LessonBriefLayoutTemplateId = Exclude<ActivityType, 'free-for-all' | 'custom'>;

export interface LessonBriefNote {
  nodeLabel: string;
  title: string;
  body: string;
}

export interface LessonBriefTextSegment {
  kind: 'text';
  template: TextTemplateId;
  title?: string;
  durationMin: number;
  content: string;
  engagement?: EngagementDesign;
}

export interface LessonBriefLayoutSegment {
  kind: 'layout';
  template: LessonBriefLayoutTemplateId;
  title?: string;
  durationMin: number;
  instructions?: string;
  notes: LessonBriefNote[];
  engagement?: EngagementDesign;
}

export type LessonBriefSegment = LessonBriefTextSegment | LessonBriefLayoutSegment;

export interface LessonBrief {
  kind: typeof LESSON_BRIEF_KIND;
  briefVersion: typeof LESSON_BRIEF_VERSION;
  title: string;
  lessonDate: string | null;
  durationMin: number;
  classSize: number;
  segments: LessonBriefSegment[];
}

export class LessonBriefError extends Error {
  constructor(message: string) {
    super(message.startsWith('Invalid AI lesson draft:') ? message : `Invalid AI lesson draft: ${message}`);
    this.name = 'LessonBriefError';
  }
}

const TOP_LEVEL_FIELDS = [
  'kind',
  'briefVersion',
  'title',
  'lessonDate',
  'durationMin',
  'classSize',
  'segments',
] as const;

const SEGMENT_FIELDS = ['kind', 'template', 'title', 'durationMin', 'engagement'] as const;

function fail(detail: string): never {
  throw new LessonBriefError(detail);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertKnownFields(
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      fail(`${path ? `${path}.${key}` : key}: unknown field.`);
    }
  }
}

function assertString(value: unknown, path: string): string {
  if (typeof value !== 'string') fail(`${path} must be a string.`);
  return value;
}

function assertNonEmptyString(value: unknown, path: string): string {
  const text = assertString(value, path).trim();
  if (text.length === 0) fail(`${path} must not be empty.`);
  return text;
}

function positiveInteger(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    fail(`${path} must be a positive whole number.`);
  }
  return value;
}

function parseLessonDate(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail('lessonDate must be YYYY-MM-DD or null.');
  }
  const roundTrip = new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10);
  if (roundTrip !== value) fail('lessonDate must be a real calendar date.');
  return value;
}

function parseClassSize(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < MIN_CLASS_SIZE ||
    value > MAX_CLASS_SIZE
  ) {
    fail(`classSize must be a whole number from ${MIN_CLASS_SIZE} to ${MAX_CLASS_SIZE}.`);
  }
  return value;
}

function parseEngagement(value: unknown, path: string): EngagementDesign {
  if (!isRecord(value)) fail(`${path} must be an object.`);
  assertKnownFields(value, ENGAGEMENT_DIMENSIONS, path);
  for (const dimension of ENGAGEMENT_DIMENSIONS) {
    const level = value[dimension];
    if (typeof level !== 'string' || !ENGAGEMENT_LEVELS.includes(level as EngagementLevel)) {
      fail(`${path}.${dimension} must be low, medium, or high.`);
    }
  }
  return {
    cognitive: value['cognitive'] as EngagementLevel,
    behavioral: value['behavioral'] as EngagementLevel,
    affective: value['affective'] as EngagementLevel,
  };
}

function parseTextTemplateId(value: unknown, path: string): TextTemplateId {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`${path} must be a text template ID.`);
  }
  const id = value.trim();
  const template = TEXT_TEMPLATES.find((candidate) => candidate.id === id);
  if (!template) {
    const available = TEXT_TEMPLATES.map((candidate) => `“${candidate.id}”`).join(', ');
    fail(`${path} “${id}” is not a known text template. Available text templates: ${available}.`);
  }
  return template.id;
}

function parseLayoutTemplateId(value: unknown, path: string): LessonBriefLayoutTemplateId {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`${path} must be a layout template ID.`);
  }
  const id = value.trim();
  const allowed = LAYOUT_TEMPLATES.filter((template) => template.id !== 'custom');
  const template = allowed.find((candidate) => candidate.id === id);
  if (!template) {
    const available = allowed.map((candidate) => `“${candidate.id}”`).join(', ');
    fail(`${path} “${id}” is not an allowed layout template. Available layout templates: ${available}.`);
  }
  return template.id as LessonBriefLayoutTemplateId;
}

function parseNote(value: unknown, path: string): LessonBriefNote {
  if (!isRecord(value)) fail(`${path} must be an object.`);
  assertKnownFields(value, ['nodeLabel', 'title', 'body'], path);
  const nodeLabel = assertNonEmptyString(value['nodeLabel'], `${path}.nodeLabel`);
  const title = value['title'] === undefined ? '' : assertString(value['title'], `${path}.title`).trim();
  const body = value['body'] === undefined ? '' : assertString(value['body'], `${path}.body`).trim();
  if (title.length === 0 && body.length === 0) {
    fail(`${path} must include a title or a body.`);
  }
  return { nodeLabel, title, body };
}

function parseCommonSegmentFields(
  value: Record<string, unknown>,
  path: string,
): { title?: string; durationMin: number; engagement?: EngagementDesign } {
  const title = value['title'] === undefined ? undefined : assertNonEmptyString(value['title'], `${path}.title`);
  const durationMin = positiveInteger(value['durationMin'], `${path}.durationMin`);
  const engagement =
    value['engagement'] === undefined ? undefined : parseEngagement(value['engagement'], `${path}.engagement`);
  return { title, durationMin, engagement };
}

function parseSegment(value: unknown, path: string): LessonBriefSegment {
  if (!isRecord(value)) fail(`${path} must be an object.`);
  const kind = value['kind'];
  if (kind !== 'text' && kind !== 'layout') {
    fail(`${path}.kind must be “text” or “layout”.`);
  }

  if (kind === 'text') {
    assertKnownFields(value, [...SEGMENT_FIELDS, 'content'], path);
    const template = parseTextTemplateId(value['template'], `${path}.template`);
    const { title, durationMin, engagement } = parseCommonSegmentFields(value, path);
    const content = assertString(value['content'], `${path}.content`);
    if (content.trim().length === 0) fail(`${path}.content must not be empty.`);
    return {
      kind: 'text',
      template,
      durationMin,
      content,
      ...(title !== undefined ? { title } : {}),
      ...(engagement !== undefined ? { engagement } : {}),
    };
  }

  assertKnownFields(value, [...SEGMENT_FIELDS, 'instructions', 'notes'], path);
  const template = parseLayoutTemplateId(value['template'], `${path}.template`);
  const { title, durationMin, engagement } = parseCommonSegmentFields(value, path);
  const instructions =
    value['instructions'] === undefined ? undefined : assertString(value['instructions'], `${path}.instructions`);

  let notes: LessonBriefNote[] = [];
  if (value['notes'] !== undefined) {
    const rawNotes = value['notes'];
    if (!Array.isArray(rawNotes)) fail(`${path}.notes must be an array.`);
    notes = rawNotes.map((note, index) => parseNote(note, `${path}.notes[${index}]`));
    const labels = new Set<string>();
    for (const note of notes) {
      if (labels.has(note.nodeLabel)) {
        fail(`${path}.notes contains more than one note for nodeLabel “${note.nodeLabel}”.`);
      }
      labels.add(note.nodeLabel);
    }
  }

  return {
    kind: 'layout',
    template,
    durationMin,
    notes,
    ...(title !== undefined ? { title } : {}),
    ...(instructions !== undefined ? { instructions } : {}),
    ...(engagement !== undefined ? { engagement } : {}),
  };
}

function stripOptionalCodeFence(input: string): string {
  const trimmed = input.trim();
  if (!trimmed.startsWith('```')) return trimmed;

  const lines = trimmed.split(/\r?\n/);
  const opener = lines[0]?.trim() ?? '';
  if (!/^```(?:json)?$/i.test(opener)) {
    fail('use a single ``` or ```json code fence around the JSON object, or no fence.');
  }
  let last = lines.length - 1;
  while (last > 0 && (lines[last] ?? '').trim() === '') last -= 1;
  if (last <= 0 || (lines[last] ?? '').trim() !== '```') {
    fail('the code fence around the JSON is not closed or has text after it.');
  }
  const inner = lines.slice(1, last).join('\n').trim();
  if (inner.length === 0) fail('the code fence is empty.');
  return inner;
}

export function parseLessonBrief(json: string): LessonBrief {
  if (utf8ByteLength(json) > MAX_LESSON_BRIEF_BYTES) {
    fail(`file is too large. AI lesson drafts are limited to ${formatBytes(MAX_LESSON_BRIEF_BYTES)}.`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripOptionalCodeFence(json));
  } catch (cause) {
    if (cause instanceof LessonBriefError) throw cause;
    fail('not valid JSON.');
  }
  if (!isRecord(parsed)) fail('root must be one JSON object.');

  if (parsed['kind'] !== LESSON_BRIEF_KIND) {
    fail(`kind must be “${LESSON_BRIEF_KIND}”.`);
  }
  const version = parsed['briefVersion'];
  if (typeof version === 'number' && Number.isInteger(version) && version > LESSON_BRIEF_VERSION) {
    fail(`briefVersion ${version} is newer than this app supports (${LESSON_BRIEF_VERSION}).`);
  }
  if (version !== LESSON_BRIEF_VERSION) {
    fail(`briefVersion must be ${LESSON_BRIEF_VERSION}.`);
  }
  assertKnownFields(parsed, TOP_LEVEL_FIELDS, '');

  const title = assertNonEmptyString(parsed['title'], 'title');
  const lessonDate = parseLessonDate(parsed['lessonDate']);
  const durationMin = positiveInteger(parsed['durationMin'], 'durationMin');
  const classSize = parseClassSize(parsed['classSize']);
  const rawSegments = parsed['segments'];
  if (!Array.isArray(rawSegments)) fail('segments must be a non-empty array.');
  if (rawSegments.length === 0) fail('segments must contain at least one segment.');
  const segments = rawSegments.map((segment, index) => parseSegment(segment, `segments[${index}]`));

  return {
    kind: LESSON_BRIEF_KIND,
    briefVersion: LESSON_BRIEF_VERSION,
    title,
    lessonDate,
    durationMin,
    classSize,
    segments,
  };
}

export function isLessonBriefJson(json: string): boolean {
  try {
    const parsed: unknown = JSON.parse(stripOptionalCodeFence(json));
    return isRecord(parsed) && parsed['kind'] === LESSON_BRIEF_KIND;
  } catch {
    return false;
  }
}
