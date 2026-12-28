import { describe, expect, it } from 'vitest';
import instruction from '../../../public/ai/lesson-authoring.md?raw';
import exampleJson from '../../../public/ai/example-lesson-brief.json?raw';
import { parseLesson, serializeLesson } from '../serialize';
import { LAYOUT_TEMPLATES } from '../templates';
import { TEXT_TEMPLATES } from '../textTemplates';
import { buildLessonFromBrief } from './buildLessonFromBrief';
import { parseLessonBrief } from './lessonBrief';

function section(markdown: string, heading: string): string {
  const marker = `## ${heading}`;
  const start = markdown.indexOf(marker);
  if (start === -1) throw new Error(`Missing instruction section: ${heading}`);
  const rest = markdown.slice(start + marker.length);
  const end = rest.search(/\n## /);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
}

function catalogLines(markdown: string, heading: string): string[] {
  return section(markdown, heading)
    .split('\n')
    .filter((line) => line.startsWith('- `'));
}

function completeExample(markdown: string): string {
  const marker = '## Complete example';
  const at = markdown.indexOf(marker);
  if (at === -1) throw new Error('Missing complete example section.');
  const match = markdown.slice(at).match(/```json\n([\s\S]*?)\n```/);
  if (!match?.[1]) throw new Error('Missing example JSON fence.');
  return match[1];
}

describe('AI lesson authoring instruction', () => {
  it('lists every layout template except the blank canvas with the exact catalog format', () => {
    const expected = LAYOUT_TEMPLATES.filter((template) => template.id !== 'custom').map(
      (template) => `- \`${template.id}\` — **${template.name}** — ${template.description}`,
    );
    expect(catalogLines(instruction, 'Layout templates')).toEqual(expected);
    expect(instruction).not.toContain('- `custom`');
  });

  it('lists every text template with its defaults and description', () => {
    const expected = TEXT_TEMPLATES.map(
      (template) =>
        `- \`${template.id}\` — **${template.name}** — default title: **${template.title}**, default duration: ${template.durationMin} min. ${template.description}`,
    );
    expect(catalogLines(instruction, 'Text templates')).toEqual(expected);
  });

  it('uses the behavioral engagement key and explains the common typo', () => {
    expect(instruction).toContain('"behavioral": "medium"');
    expect(instruction).toContain('Use `behavioral`, not `behavior`.');
  });

  it('ships an example that is identical to the example file and builds a valid lesson', () => {
    expect(exampleJson.trim()).toBe(completeExample(instruction).trim());

    const brief = parseLessonBrief(exampleJson);
    expect(brief.classSize).toBe(24);
    expect(brief.segments).toHaveLength(3);

    const lesson = buildLessonFromBrief(exampleJson);
    expect(lesson.title).toBe('Probability in everyday decisions');
    expect(lesson.durationMin).toBe(50);
    expect(lesson.classSize).toBe(24);
    expect(lesson.segments).toHaveLength(3);
    expect(lesson.segments[1]?.kind).toBe('layout');
    expect(parseLesson(serializeLesson(lesson))).toEqual(lesson);
  });
});
