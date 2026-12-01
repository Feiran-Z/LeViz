import type { RichTextDoc, RichTextNode } from './types';

/**
 * The allowed rich-text vocabulary. Kept SDK-free so the editor, validator,
 * and read-only renderer can share one policy instead of three copies.
 */
export const RICH_TEXT_MARKS: ReadonlyArray<string> = ['bold', 'italic', 'link'];

export const RICH_TEXT_TOP_LEVEL_BLOCKS: ReadonlyArray<string> = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
];

export const RICH_TEXT_NESTED_NODES: ReadonlyArray<string> = ['listItem'];

export const RICH_TEXT_INLINE_NODES: ReadonlyArray<string> = ['text', 'hardBreak'];

export const RICH_TEXT_HEADING_LEVELS: ReadonlyArray<number> = [1, 2, 3];

export interface RichTextStats {
  words: number;
  minutes: number;
}

const WORDS_PER_MINUTE = 200;

function nodeText(node: RichTextNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = (node.content ?? []).map(nodeText).join('');
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') {
    return `${children}\n`;
  }
  return children;
}

/** Plain text of a rich-text document, with block boundaries as newlines. */
export function richTextPlainText(doc: RichTextDoc | null): string {
  if (!doc?.content) return '';
  return doc.content.map(nodeText).join('').replace(/\n+$/, '');
}

/** Word count and a read-time estimate for planning a segment's duration. */
export function richTextStats(doc: RichTextDoc | null): RichTextStats {
  const plain = richTextPlainText(doc).trim();
  const words = plain.length === 0 ? 0 : plain.split(/\s+/).length;
  return {
    words,
    minutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE)),
  };
}

/** Escape clipboard text and keep line breaks when inserting it as HTML. */
export function plainTextToHtml(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}
