import { describe, expect, it } from 'vitest';
import { RICH_TEXT_HEADING_LEVELS, RICH_TEXT_MARKS } from './richText';
import { validateRichTextDoc } from './validate';

const heading = (level: number) => ({
  type: 'doc',
  content: [{ type: 'heading', attrs: { level }, content: [{ type: 'text', text: 'x' }] }],
});

describe('rich-text format policy', () => {
  it('accepts exactly the shared heading levels', () => {
    for (let level = 1; level <= 5; level += 1) {
      const accepted = RICH_TEXT_HEADING_LEVELS.includes(level);
      if (accepted) expect(validateRichTextDoc(heading(level))).not.toBeNull();
      else expect(() => validateRichTextDoc(heading(level))).toThrow(/level must be 1, 2, or 3/);
    }
  });

  it('accepts every shared mark and rejects strike', () => {
    for (const type of RICH_TEXT_MARKS) {
      const mark = type === 'link' ? { type, attrs: { href: 'https://example.com' } } : { type };
      const doc = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [mark] }] }],
      };
      expect(validateRichTextDoc(doc)).not.toBeNull();
    }
    expect(() =>
      validateRichTextDoc({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'strike' }] }] },
        ],
      }),
    ).toThrow(/unsupported mark/);
  });

  it('keeps nested list items, text, and hard breaks importable', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'a' },
                    { type: 'hardBreak' },
                    { type: 'text', text: 'b' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(validateRichTextDoc(doc)).not.toBeNull();
  });

  it('rejects unsupported top-level blocks', () => {
    expect(() =>
      validateRichTextDoc({ type: 'doc', content: [{ type: 'blockquote', content: [] }] }),
    ).toThrow(/unsupported rich-text node/);
  });
});
