import { describe, expect, it } from 'vitest';
import { plainTextToHtml, richTextPlainText, richTextStats } from './richText';

const text = (value: string) => ({ type: 'text', text: value });

describe('richTextPlainText', () => {
  it('joins blocks with newlines, including lists', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [text('Warm up')] },
        { type: 'paragraph', content: [text('Two words')] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [text('alpha beta')] }] },
          ],
        },
      ],
    };
    expect(richTextPlainText(doc)).toBe('Warm up\nTwo words\nalpha beta');
  });

  it('treats hard breaks as newlines and empty docs as empty strings', () => {
    expect(
      richTextPlainText({
        type: 'doc',
        content: [{ type: 'paragraph', content: [text('a'), { type: 'hardBreak' }, text('b')] }],
      }),
    ).toBe('a\nb');
    expect(richTextPlainText(null)).toBe('');
    expect(richTextPlainText({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe('');
  });
});

describe('richTextStats', () => {
  it('counts whitespace-separated words and at least one minute', () => {
    const stats = richTextStats({
      type: 'doc',
      content: [{ type: 'paragraph', content: [text('one  two\nthree')] }],
    });
    expect(stats).toEqual({ words: 3, minutes: 1 });
  });

  it('returns zero for empty or null docs', () => {
    expect(richTextStats(null)).toEqual({ words: 0, minutes: 0 });
    expect(richTextStats({ type: 'doc', content: [] })).toEqual({ words: 0, minutes: 0 });
  });

  it('rounds read time up at 200 words per minute', () => {
    const words = Array.from({ length: 201 }, (_, index) => `w${index}`).join(' ');
    const stats = richTextStats({
      type: 'doc',
      content: [{ type: 'paragraph', content: [text(words)] }],
    });
    expect(stats).toEqual({ words: 201, minutes: 2 });
  });
});

describe('plainTextToHtml', () => {
  it('escapes markup and converts newlines to breaks', () => {
    expect(plainTextToHtml('a<b & c\nd')).toBe('a&lt;b &amp; c<br>d');
    expect(plainTextToHtml('one\r\ntwo')).toBe('one<br>two');
  });
});
