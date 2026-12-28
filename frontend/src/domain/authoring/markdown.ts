import { isSafeLinkHref } from '../links';
import type { RichTextDoc, RichTextNode } from '../types';

type TextMark = NonNullable<RichTextNode['marks']>[number];

type LineInfo =
  | { type: 'blank' }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'bullet'; text: string }
  | { type: 'ordered'; text: string }
  | { type: 'paragraph'; text: string };

const ESCAPABLE = new Set(['\\', '`', '*', '_', '[', ']', '(', ')', '#', '<', '>', '!', '|', '~', '-']);

function fail(label: string, line: number, message: string): never {
  throw new Error(`${label} line ${line}: ${message}`);
}

function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(line);
}

function inspectLine(raw: string, label: string, line: number): LineInfo {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { type: 'blank' };

  if (/^\s+(?:[-*+]|\d+[.)])\s+/.test(raw)) {
    fail(label, line, 'nested lists are not supported; use a single level of lists.');
  }
  if (/^(?: {4,}|\t)\S/.test(raw)) {
    fail(label, line, 'indented code blocks are not supported.');
  }
  if (/^(```|~~~)/.test(trimmed)) {
    fail(label, line, 'code blocks are not supported; use plain text, lists, and **bold**/*italic* only.');
  }
  if (/^>/.test(trimmed)) fail(label, line, 'blockquotes are not supported.');
  if (/^<\/?[A-Za-z!?]/.test(trimmed)) fail(label, line, 'raw HTML is not supported.');
  if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
    fail(label, line, 'horizontal rules are not supported.');
  }
  if (trimmed.startsWith('|') || isTableSeparator(trimmed)) {
    fail(label, line, 'tables are not supported; use bullet or numbered lists.');
  }
  if (/^[*+]\s+/.test(trimmed)) {
    fail(label, line, 'use "- " for bullet lists (the "*" and "+" markers are not supported).');
  }
  if (/^\d+\)\s+/.test(trimmed)) {
    fail(label, line, 'use "1. " for ordered lists (the "1)" marker is not supported).');
  }

  const heading = /^(#+)\s+(.*)$/.exec(trimmed);
  if (heading) {
    const level = (heading[1] ?? '').length;
    if (level > 3) fail(label, line, 'only heading levels 1–3 are supported.');
    const text = (heading[2] ?? '').replace(/\s+#+\s*$/, '').trim();
    if (text.length === 0) fail(label, line, 'heading text must not be empty.');
    return { type: 'heading', level: level as 1 | 2 | 3, text };
  }

  const bullet = /^-\s+(.*)$/.exec(trimmed);
  if (bullet) {
    const text = (bullet[1] ?? '').trim();
    if (text.length === 0) fail(label, line, 'list items must not be empty.');
    return { type: 'bullet', text };
  }

  const ordered = /^\d+\.\s+(.*)$/.exec(trimmed);
  if (ordered) {
    const text = (ordered[1] ?? '').trim();
    if (text.length === 0) fail(label, line, 'list items must not be empty.');
    return { type: 'ordered', text };
  }

  return { type: 'paragraph', text: trimmed };
}

function findClosingDelimiter(text: string, start: number, delimiter: string): number {
  let index = start;
  while (index < text.length) {
    if (text[index] === '\\') {
      index += 2;
      continue;
    }
    if (text.startsWith(delimiter, index)) return index;
    index += 1;
  }
  return -1;
}

function findClosingItalic(text: string, start: number): number {
  let index = start;
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (text.startsWith('**', index)) {
      index += 2;
      continue;
    }
    if (char === '*') return index;
    index += 1;
  }
  return -1;
}

function findClosingBracket(text: string, start: number): number {
  let index = start;
  while (index < text.length) {
    if (text[index] === '\\') {
      index += 2;
      continue;
    }
    if (text[index] === ']') return index;
    index += 1;
  }
  return -1;
}

function findClosingLinkParen(text: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') {
      if (depth === 0) return index;
      depth -= 1;
    }
    index += 1;
  }
  return -1;
}

function addMark(marks: TextMark[], mark: TextMark): TextMark[] {
  if (marks.some((existing) => existing.type === mark.type)) return marks;
  return [...marks, mark];
}

function copyMarks(marks: TextMark[]): TextMark[] {
  return marks.map((mark) => ({
    type: mark.type,
    ...(mark.attrs ? { attrs: { ...mark.attrs } } : {}),
  }));
}

function textNode(text: string, marks: TextMark[]): RichTextNode {
  if (marks.length === 0) return { type: 'text', text };
  return { type: 'text', text, marks: copyMarks(marks) };
}

function parseInline(text: string, label: string, line: number, marks: TextMark[] = []): RichTextNode[] {
  const nodes: RichTextNode[] = [];
  let buffer = '';

  const flush = () => {
    if (buffer.length > 0) {
      nodes.push(textNode(buffer, marks));
      buffer = '';
    }
  };

  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === undefined) break;

    if (char === '\\') {
      const next = text[index + 1];
      if (next !== undefined && ESCAPABLE.has(next)) {
        buffer += next;
        index += 2;
      } else {
        buffer += '\\';
        index += 1;
      }
      continue;
    }

    if (text.startsWith('![', index)) {
      fail(label, line, 'images are not supported; use a link instead.');
    }
    if (char === '`') fail(label, line, 'inline code is not supported.');
    if (char === '<' && /^<[A-Za-z/!?]/.test(text.slice(index))) {
      fail(label, line, 'raw HTML is not supported.');
    }
    if (text.startsWith('~~', index)) {
      fail(label, line, 'strikethrough is not supported; use **bold** or *italic*.');
    }
    if (text.startsWith('__', index)) {
      fail(label, line, 'use **bold** instead of __bold__.');
    }
    if (text.startsWith('***', index)) {
      fail(label, line, 'triple emphasis is not supported; combine ** and * explicitly.');
    }

    if (text.startsWith('**', index)) {
      const close = findClosingDelimiter(text, index + 2, '**');
      if (close === -1) {
        buffer += '**';
        index += 2;
        continue;
      }
      const inner = text.slice(index + 2, close);
      if (inner.trim().length === 0) fail(label, line, 'empty **bold** emphasis is not allowed.');
      flush();
      nodes.push(...parseInline(inner, label, line, addMark(marks, { type: 'bold' })));
      index = close + 2;
      continue;
    }

    if (char === '*') {
      const close = findClosingItalic(text, index + 1);
      if (close === -1) {
        buffer += '*';
        index += 1;
        continue;
      }
      const inner = text.slice(index + 1, close);
      if (inner.trim().length === 0) fail(label, line, 'empty *italic* emphasis is not allowed.');
      flush();
      nodes.push(...parseInline(inner, label, line, addMark(marks, { type: 'italic' })));
      index = close + 1;
      continue;
    }

    if (char === '[') {
      const closeLabel = findClosingBracket(text, index + 1);
      const afterLabel = closeLabel >= 0 ? text[closeLabel + 1] : undefined;
      if (closeLabel >= 0 && afterLabel === '(') {
        if (marks.some((mark) => mark.type === 'link')) {
          fail(label, line, 'links cannot be nested.');
        }
        const closeParen = findClosingLinkParen(text, closeLabel + 2);
        if (closeParen === -1) fail(label, line, 'link target is missing its closing ")".');
        const linkLabel = text.slice(index + 1, closeLabel);
        if (linkLabel.trim().length === 0) fail(label, line, 'link text must not be empty.');
        const href = text.slice(closeLabel + 2, closeParen).trim();
        if (href.length === 0 || /\s/.test(href)) {
          fail(label, line, 'link target cannot be empty or contain spaces.');
        }
        if (!isSafeLinkHref(href)) {
          fail(label, line, 'link target must be an absolute http, https, or mailto URL.');
        }
        flush();
        nodes.push(
          ...parseInline(linkLabel, label, line, [
            ...marks,
            { type: 'link', attrs: { href } },
          ]),
        );
        index = closeParen + 1;
        continue;
      }
    }

    buffer += char;
    index += 1;
  }

  flush();
  return nodes;
}

export function markdownToRichTextDoc(markdown: string, label = 'content'): RichTextDoc {
  const normalized = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (normalized.trim().length === 0) throw new Error(`${label} must not be empty.`);

  const lines = normalized.split('\n');
  const content: RichTextNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const lineNumber = index + 1;
    const info = inspectLine(lines[index] ?? '', label, lineNumber);

    if (info.type === 'blank') {
      index += 1;
      continue;
    }

    if (info.type === 'heading') {
      const inline = parseInline(info.text, label, lineNumber);
      if (inline.length === 0) fail(label, lineNumber, 'heading content must not be empty.');
      content.push({ type: 'heading', attrs: { level: info.level }, content: inline });
      index += 1;
      continue;
    }

    if (info.type === 'bullet' || info.type === 'ordered') {
      const items: RichTextNode[] = [];
      let end = index;
      while (end < lines.length) {
        const itemInfo = inspectLine(lines[end] ?? '', label, end + 1);
        if (itemInfo.type !== info.type) break;
        const inline = parseInline(itemInfo.text, label, end + 1);
        if (inline.length === 0) fail(label, end + 1, 'list item content must not be empty.');
        items.push({ type: 'listItem', content: [{ type: 'paragraph', content: inline }] });
        end += 1;
      }
      content.push({
        type: info.type === 'bullet' ? 'bulletList' : 'orderedList',
        content: items,
      });
      index = end;
      continue;
    }

    const parts: string[] = [];
    let end = index;
    while (end < lines.length) {
      const paragraphInfo = inspectLine(lines[end] ?? '', label, end + 1);
      if (paragraphInfo.type !== 'paragraph') break;
      parts.push(paragraphInfo.text);
      end += 1;
    }
    const inline = parseInline(parts.join(' '), label, lineNumber);
    if (inline.length === 0) fail(label, lineNumber, 'paragraph content must not be empty.');
    content.push({ type: 'paragraph', content: inline });
    index = end;
  }

  return { type: 'doc', content };
}
