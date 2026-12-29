import {
  ENGAGEMENT_DIMENSIONS,
  ENGAGEMENT_LEVELS,
} from './engagement';
import { isSafeLinkHref } from './links';
import { MAX_CLASS_SIZE, MIN_CLASS_SIZE } from './lesson';
import {
  MAX_STANDARDS,
  MAX_STANDARD_LENGTH,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  normalizePlanningText,
} from './planningMetadata';
import {
  MAX_UNIT_DESCRIPTION_LENGTH,
  MAX_UNIT_NAME_LENGTH,
  normalizeUnitDescription,
  normalizeUnitName,
} from './unit';
import {
  RICH_TEXT_HEADING_LEVELS,
  RICH_TEXT_INLINE_NODES,
  RICH_TEXT_MARKS,
  RICH_TEXT_TOP_LEVEL_BLOCKS,
} from './richText';
import {
  ACTIVITY_TYPES,
  NODE_TYPES,
  type ActivityType,
  type CanvasNode,
  type CanvasState,
  type ClassRoster,
  type EngagementDesign,
  type EngagementLevel,
  type LayoutSegment,
  type Lesson,
  type LessonUnit,
  type NodeNote,
  type NodeType,
  type RichTextDoc,
  type RichTextNode,
  type Segment,
  type Student,
  type TextSegment,
} from './types';

/**
 * L1 — strict validation for documents crossing a persistence/import boundary.
 * Nothing is trusted until every field, id, reference, and rich-text node has
 * been checked. The returned object is a fresh canonical document: no field is
 * defaulted or clamped here. Older documents are upgraded by schema migrations
 * before they reach this validator.
 */

const ACTIVITY_TYPE_SET: ReadonlySet<string> = new Set<ActivityType>([
  ...ACTIVITY_TYPES,
  'free-for-all',
]);
const NODE_TYPE_SET: ReadonlySet<string> = new Set(NODE_TYPES);
const MAX_RICH_TEXT_DEPTH = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertString(value: unknown, label: string): string {
  assert(typeof value === 'string', `${label} must be a string.`);
  return value;
}

function assertNonEmptyString(value: unknown, label: string): string {
  const text = assertString(value, label).trim();
  assert(text.length > 0, `${label} must not be empty.`);
  return text;
}

function assertFiniteNumber(value: unknown, label: string): number {
  assert(typeof value === 'number' && Number.isFinite(value), `${label} must be a finite number.`);
  return value;
}

function assertPositiveNumber(value: unknown, label: string): number {
  const number = assertFiniteNumber(value, label);
  assert(number > 0, `${label} must be greater than zero.`);
  return number;
}

function assertNonNegativeInteger(value: unknown, label: string): number {
  const number = assertFiniteNumber(value, label);
  assert(Number.isInteger(number) && number >= 0, `${label} must be a non-negative whole number.`);
  return number;
}

function assertDateString(value: unknown, label: string): string {
  const text = assertString(value, label);
  assert(!Number.isNaN(Date.parse(text)), `${label} must be a valid date string.`);
  return text;
}

function assertLessonDate(value: unknown): string | null {
  assert(value !== undefined, 'lesson.lessonDate is required (use null for no date).');
  if (value === null) return null;
  const text = assertString(value, 'lesson.lessonDate');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(text), 'lesson.lessonDate must be YYYY-MM-DD or null.');
  assert(
    new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) === text,
    'lesson.lessonDate must be a real calendar date.',
  );
  return text;
}

function assertNullableId(value: unknown, label: string): string | null {
  assert(value !== undefined, `${label} is required (use null for none).`);
  if (value === null) return null;
  const text = assertString(value, label);
  assert(text.trim().length > 0, `${label} must not be empty.`);
  return text;
}

function assertStringArray(value: unknown, label: string): string[] {
  assert(Array.isArray(value), `${label} must be an array.`);
  return value.map((item, index) => assertString(item, `${label}[${index}]`));
}

function assertPlanningList(
  value: unknown,
  label: string,
  maxCount: number,
  maxLength: number,
): string[] {
  const list = assertStringArray(value, label);
  assert(list.length <= maxCount, `${label} can contain at most ${maxCount} values.`);
  const seen = new Set<string>();
  return list.map((item, index) => {
    assert(item.length > 0, `${label}[${index}] must not be empty.`);
    assert(
      item === normalizePlanningText(item),
      `${label}[${index}] must be trimmed with single spaces.`,
    );
    assert(
      Array.from(item).length <= maxLength,
      `${label}[${index}] must be ${maxLength} characters or fewer.`,
    );
    const key = item.toLowerCase();
    assert(!seen.has(key), `${label} contains duplicate value “${item}”.`);
    seen.add(key);
    return item;
  });
}

function assertEngagement(value: unknown, label: string): EngagementDesign {
  assert(isRecord(value), `${label} must be an object.`);
  for (const dimension of ENGAGEMENT_DIMENSIONS) {
    const level = value[dimension];
    assert(
      ENGAGEMENT_LEVELS.includes(level as EngagementLevel),
      `${label}.${dimension} must be low, medium, or high.`,
    );
  }
  return {
    cognitive: value['cognitive'] as EngagementLevel,
    behavioral: value['behavioral'] as EngagementLevel,
    affective: value['affective'] as EngagementLevel,
  };
}

function assertStudent(value: unknown, label: string): Student {
  assert(isRecord(value), `${label} must be an object.`);
  return {
    id: assertNonEmptyString(value['id'], `${label}.id`),
    name: assertNonEmptyString(value['name'], `${label}.name`),
    tags: assertStringArray(value['tags'], `${label}.tags`),
    notWith: assertStringArray(value['notWith'], `${label}.notWith`),
    togetherWith: assertStringArray(value['togetherWith'], `${label}.togetherWith`),
  };
}

function assertRoster(students: Student[], label: string): Set<string> {
  const ids = new Set<string>();
  for (const student of students) {
    assert(!ids.has(student.id), `${label} contains duplicate student id “${student.id}”.`);
    ids.add(student.id);
  }
  for (const student of students) {
    for (const other of [...student.notWith, ...student.togetherWith]) {
      assert(other !== student.id, `${label} student “${student.name}” references itself.`);
      assert(ids.has(other), `${label} student “${student.name}” references unknown student “${other}”.`);
    }
  }
  return ids;
}

function assertMarks(value: unknown, label: string): RichTextNode['marks'] {
  if (value === undefined) return undefined;
  assert(Array.isArray(value), `${label} must be an array.`);
  return value.map((mark, index) => {
    assert(isRecord(mark), `${label}[${index}] must be an object.`);
    const type = mark['type'];
    assert(
      typeof type === 'string' && RICH_TEXT_MARKS.includes(type),
      `${label}[${index}] uses unsupported mark “${String(type)}”.`,
    );
    if (type === 'bold' || type === 'italic') return { type };
    if (type === 'link') {
      const attrs = mark['attrs'];
      assert(isRecord(attrs), `${label}[${index}].link.attrs must be an object.`);
      const href = attrs['href'];
      assert(
        isSafeLinkHref(href),
        `${label}[${index}].link href must use http, https, or mailto.`,
      );
      return { type: 'link', attrs: { href: href.trim() } };
    }
    throw new Error(`${label}[${index}] uses unsupported mark “${String(type)}”.`);
  });
}

function assertInlineNode(value: unknown, label: string, depth: number): RichTextNode {
  assert(depth <= MAX_RICH_TEXT_DEPTH, `${label} is nested too deeply.`);
  assert(isRecord(value), `${label} must be an object.`);
  const type = value['type'];
  assert(
    typeof type === 'string' && RICH_TEXT_INLINE_NODES.includes(type),
    `${label} must be a text or hardBreak node.`,
  );
  if (type === 'text') {
    assert(value['content'] === undefined, `${label}.text must not have content.`);
    const text = assertString(value['text'], `${label}.text`);
    const marks = assertMarks(value['marks'], `${label}.marks`);
    return marks && marks.length > 0 ? { type: 'text', text, marks } : { type: 'text', text };
  }
  if (type === 'hardBreak') {
    assert(value['content'] === undefined, `${label}.hardBreak must not have content.`);
    return { type: 'hardBreak' };
  }
  throw new Error(`${label} must be a text or hardBreak node.`);
}

function inlineContent(value: unknown, label: string, depth: number): RichTextNode[] | undefined {
  if (value === undefined) return undefined;
  assert(Array.isArray(value), `${label} must be an array.`);
  return value.map((node, index) => assertInlineNode(node, `${label}[${index}]`, depth + 1));
}

function assertListItem(value: unknown, label: string, depth: number): RichTextNode {
  assert(depth <= MAX_RICH_TEXT_DEPTH, `${label} is nested too deeply.`);
  assert(isRecord(value), `${label} must be an object.`);
  assert(value['type'] === 'listItem', `${label} must be a listItem.`);
  const content = value['content'];
  assert(Array.isArray(content), `${label}.content must be an array.`);
  return {
    type: 'listItem',
    content: content.map((node, index) => {
      const childLabel = `${label}.content[${index}]`;
      assert(isRecord(node), `${childLabel} must be an object.`);
      const type = node['type'];
      assert(
        type === 'paragraph' || type === 'bulletList' || type === 'orderedList',
        `${childLabel} must be a paragraph or list.`,
      );
      return assertBlockNode(node, childLabel, depth + 1);
    }),
  };
}

function assertBlockNode(value: unknown, label: string, depth: number): RichTextNode {
  assert(depth <= MAX_RICH_TEXT_DEPTH, `${label} is nested too deeply.`);
  assert(isRecord(value), `${label} must be an object.`);
  const type = value['type'];
  assert(
    typeof type === 'string' && RICH_TEXT_TOP_LEVEL_BLOCKS.includes(type),
    `${label} uses unsupported rich-text node “${String(type)}”.`,
  );

  if (type === 'paragraph') {
    const content = inlineContent(value['content'], `${label}.content`, depth);
    return content === undefined ? { type: 'paragraph' } : { type: 'paragraph', content };
  }

  if (type === 'heading') {
    const attrs = value['attrs'];
    assert(isRecord(attrs), `${label}.attrs must be an object.`);
    const level = attrs['level'];
    assert(
      typeof level === 'number' && RICH_TEXT_HEADING_LEVELS.includes(level),
      `${label}.attrs.level must be 1, 2, or 3.`,
    );
    const content = inlineContent(value['content'], `${label}.content`, depth);
    return content === undefined
      ? { type: 'heading', attrs: { level } }
      : { type: 'heading', attrs: { level }, content };
  }

  if (type === 'bulletList' || type === 'orderedList') {
    const content = value['content'];
    assert(Array.isArray(content), `${label}.${type} content must be an array.`);
    return {
      type,
      content: content.map((node, index) =>
        assertListItem(node, `${label}.content[${index}]`, depth + 1),
      ),
    };
  }

  throw new Error(`${label} uses unsupported rich-text node “${String(type)}”.`);
}

export function validateRichTextDoc(value: unknown, label = 'content'): RichTextDoc | null {
  if (value === null) return null;
  assert(isRecord(value), `${label} must be an object or null.`);
  assert(value['type'] === 'doc', `${label}.type must be doc.`);
  const content = value['content'];
  if (content === undefined) return { type: 'doc' };
  assert(Array.isArray(content), `${label}.content must be an array.`);
  return {
    type: 'doc',
    content: content.map((node, index) => assertBlockNode(node, `${label}.content[${index}]`, 0)),
  };
}

function assertNote(value: unknown, label: string): NodeNote | null {
  assert(value !== undefined, `${label} is required (use null for no note).`);
  if (value === null) return null;
  assert(isRecord(value), `${label} must be an object or null.`);
  return {
    title: assertString(value['title'], `${label}.title`),
    body: assertString(value['body'], `${label}.body`),
  };
}

function assertCanvasNode(
  value: unknown,
  label: string,
  rosterIds: ReadonlySet<string>,
): CanvasNode {
  assert(isRecord(value), `${label} must be an object.`);
  const type = value['type'];
  assert(NODE_TYPE_SET.has(String(type)), `${label}.type “${String(type)}” is not supported.`);
  const nodeType = type as NodeType;
  const capacity = assertNonNegativeInteger(value['capacity'], `${label}.capacity`);
  const assigned = assertStringArray(value['assignedStudentIds'], `${label}.assignedStudentIds`);
  const assignedSeen = new Set<string>();
  for (const id of assigned) {
    assert(!assignedSeen.has(id), `${label} assigns student “${id}” more than once.`);
    assignedSeen.add(id);
    assert(rosterIds.has(id), `${label} assigns unknown student “${id}”.`);
  }
  assert(
    assigned.length <= capacity,
    `${label} has ${assigned.length} assigned students but capacity ${capacity}.`,
  );
  assert(value['engagement'] !== undefined, `${label}.engagement is required (use null for none).`);
  const engagement =
    value['engagement'] === null
      ? null
      : assertEngagement(value['engagement'], `${label}.engagement`);

  return {
    id: assertNonEmptyString(value['id'], `${label}.id`),
    type: nodeType,
    x: assertFiniteNumber(value['x'], `${label}.x`),
    y: assertFiniteNumber(value['y'], `${label}.y`),
    width: assertPositiveNumber(value['width'], `${label}.width`),
    height: assertPositiveNumber(value['height'], `${label}.height`),
    rotation: assertFiniteNumber(value['rotation'], `${label}.rotation`),
    label: assertString(value['label'], `${label}.label`),
    capacity,
    engagement,
    note: assertNote(value['note'], `${label}.note`),
    assignedStudentIds: assigned,
  };
}

function assertCanvas(value: unknown, label: string, rosterIds: ReadonlySet<string>): CanvasState {
  assert(isRecord(value), `${label} must be an object.`);
  const nodes = value['nodes'];
  assert(Array.isArray(nodes), `${label}.nodes must be an array.`);
  const seen = new Set<string>();
  const parsedNodes = nodes.map((node, index) => {
    const parsed = assertCanvasNode(node, `${label}.nodes[${index}]`, rosterIds);
    assert(!seen.has(parsed.id), `${label} contains duplicate node id “${parsed.id}”.`);
    seen.add(parsed.id);
    return parsed;
  });
  return {
    width: assertPositiveNumber(value['width'], `${label}.width`),
    height: assertPositiveNumber(value['height'], `${label}.height`),
    nodes: parsedNodes,
  };
}

function assertSegment(value: unknown, label: string, rosterIds: ReadonlySet<string>): Segment {
  assert(isRecord(value), `${label} must be an object.`);
  const id = assertNonEmptyString(value['id'], `${label}.id`);
  const kind = value['kind'];
  assert(kind === 'text' || kind === 'layout', `${label}.kind must be text or layout.`);
  const title = assertString(value['title'], `${label}.title`);
  const durationMin = assertNonNegativeInteger(value['durationMin'], `${label}.durationMin`);
  const engagement = assertEngagement(value['engagement'], `${label}.engagement`);

  if (kind === 'text') {
    const text: TextSegment = {
      id,
      kind: 'text',
      title,
      durationMin,
      engagement,
      content: validateRichTextDoc(value['content'], `${label}.content`),
    };
    return text;
  }

  const activityType = value['activityType'];
  assert(
    ACTIVITY_TYPE_SET.has(String(activityType)),
    `${label}.activityType “${String(activityType)}” is not supported.`,
  );
  const layout: LayoutSegment = {
    id,
    kind: 'layout',
    title,
    durationMin,
    activityType: activityType as ActivityType,
    instructions: assertString(value['instructions'], `${label}.instructions`),
    engagement,
    canvas: assertCanvas(value['canvas'], `${label}.canvas`, rosterIds),
  };
  return layout;
}

export function validateLessonDocument(value: unknown): Lesson {
  assert(isRecord(value), 'lesson must be an object.');
  const id = assertNonEmptyString(value['id'], 'lesson.id');
  const title = assertString(value['title'], 'lesson.title');
  const lessonDate = assertLessonDate(value['lessonDate']);
  const durationMin = assertNonNegativeInteger(value['durationMin'], 'lesson.durationMin');
  const createdAt = assertDateString(value['createdAt'], 'lesson.createdAt');
  const updatedAt = assertDateString(value['updatedAt'], 'lesson.updatedAt');

  const rosterRaw = value['roster'];
  assert(Array.isArray(rosterRaw), 'lesson.roster must be an array.');
  const roster = rosterRaw.map((student, index) => assertStudent(student, `lesson.roster[${index}]`));
  const rosterIds = assertRoster(roster, 'lesson.roster');

  const classSize = assertFiniteNumber(value['classSize'], 'lesson.classSize');
  assert(
    Number.isInteger(classSize) && classSize >= MIN_CLASS_SIZE && classSize <= MAX_CLASS_SIZE,
    `lesson.classSize must be a whole number between ${MIN_CLASS_SIZE} and ${MAX_CLASS_SIZE}.`,
  );

  const classId = assertNullableId(value['classId'], 'lesson.classId');
  const unitId = assertNullableId(value['unitId'], 'lesson.unitId');
  const tags = assertPlanningList(value['tags'], 'lesson.tags', MAX_TAGS, MAX_TAG_LENGTH);
  const standards = assertPlanningList(
    value['standards'],
    'lesson.standards',
    MAX_STANDARDS,
    MAX_STANDARD_LENGTH,
  );

  const segmentsRaw = value['segments'];
  assert(Array.isArray(segmentsRaw), 'lesson.segments must be an array.');
  const segmentIds = new Set<string>();
  const segments = segmentsRaw.map((segment, index) => {
    const parsed = assertSegment(segment, `lesson.segments[${index}]`, rosterIds);
    assert(!segmentIds.has(parsed.id), `lesson.segments contains duplicate id “${parsed.id}”.`);
    segmentIds.add(parsed.id);
    return parsed;
  });

  return {
    id,
    title,
    lessonDate,
    durationMin,
    classSize,
    classId,
    unitId,
    tags,
    standards,
    createdAt,
    updatedAt,
    roster,
    segments,
  };
}

export function validateClassRoster(value: unknown): ClassRoster {
  assert(isRecord(value), 'class must be an object.');
  const studentsRaw = value['students'];
  assert(Array.isArray(studentsRaw), 'class.students must be an array.');
  const students = studentsRaw.map((student, index) => assertStudent(student, `class.students[${index}]`));
  assertRoster(students, 'class.students');
  return {
    id: assertNonEmptyString(value['id'], 'class.id'),
    name: assertNonEmptyString(value['name'], 'class.name'),
    students,
    createdAt: assertDateString(value['createdAt'], 'class.createdAt'),
    updatedAt: assertDateString(value['updatedAt'], 'class.updatedAt'),
  };
}

export function validateLessonUnit(value: unknown): LessonUnit {
  assert(isRecord(value), 'unit must be an object.');
  const name = assertString(value['name'], 'unit.name');
  assert(name.length > 0, 'unit.name must not be empty.');
  assert(name === normalizeUnitName(name), 'unit.name must be trimmed with single spaces.');
  assert(
    Array.from(name).length <= MAX_UNIT_NAME_LENGTH,
    `unit.name must be ${MAX_UNIT_NAME_LENGTH} characters or fewer.`,
  );
  const description = assertString(value['description'], 'unit.description');
  assert(
    description === normalizeUnitDescription(description),
    'unit.description must be trimmed.',
  );
  assert(
    Array.from(description).length <= MAX_UNIT_DESCRIPTION_LENGTH,
    `unit.description must be ${MAX_UNIT_DESCRIPTION_LENGTH} characters or fewer.`,
  );
  return {
    id: assertNonEmptyString(value['id'], 'unit.id'),
    name,
    description,
    createdAt: assertDateString(value['createdAt'], 'unit.createdAt'),
    updatedAt: assertDateString(value['updatedAt'], 'unit.updatedAt'),
  };
}
