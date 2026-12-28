import { describe, expect, it } from 'vitest';
import { validateRichTextDoc } from '../validate';
import { markdownToRichTextDoc } from './markdown';

describe('markdownToRichTextDoc', () => {
  it('converts headings, paragraphs, emphasis, links, and lists to TipTap nodes', () => {
    const doc = markdownToRichTextDoc(
      "# Heading\n\n## Sub\n\nParagraph with **bold**, *italic*, and [site](https://example.com).\n\n- One\n- **Two**\n\n1. First\n2. Second",
    );
    expect(validateRichTextDoc(doc)).not.toBeNull();

    const content = doc.content ?? [];
    expect(content.map((node) => node.type)).toEqual([
      'heading',
      'heading',
      'paragraph',
      'bulletList',
      'orderedList',
    ]);
    expect(content[0]).toEqual({
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: 'Heading' }],
    });
    expect(content[1]?.attrs?.['level']).toBe(2);

    const paragraph = content[2]?.content ?? [];
    expect(paragraph).toContainEqual({ type: 'text', text: 'bold', marks: [{ type: 'bold' }] });
    expect(paragraph).toContainEqual({ type: 'text', text: 'italic', marks: [{ type: 'italic' }] });
    expect(paragraph).toContainEqual({
      type: 'text',
      text: 'site',
      marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
    });

    const bullet = content[3]?.content ?? [];
    expect(bullet[0]).toEqual({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'One' }] }],
    });
    expect(bullet[1]).toEqual({
      type: 'listItem',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Two', marks: [{ type: 'bold' }] }],
        },
      ],
    });
    expect(content[4]?.content?.map((item) => item.type)).toEqual(['listItem', 'listItem']);
  });

  it('joins wrapped paragraph lines with spaces', () => {
    const doc = markdownToRichTextDoc('Line one\nline two\n\nNext paragraph.');
    const content = doc.content ?? [];
    expect(content).toHaveLength(2);
    expect(content[0]?.content).toEqual([{ type: 'text', text: 'Line one line two' }]);
    expect(content[1]?.content).toEqual([{ type: 'text', text: 'Next paragraph.' }]);
  });

  it('starts a list after a paragraph without requiring a blank line', () => {
    const doc = markdownToRichTextDoc('Intro\n- One\n- Two\nAfter');
    expect(doc.content?.map((node) => node.type)).toEqual(['paragraph', 'bulletList', 'paragraph']);
  });

  it('supports bold and italic nested when the markers are separated', () => {
    const doc = markdownToRichTextDoc('**bold *italic* text**');
    const paragraph = doc.content?.[0]?.content ?? [];
    expect(paragraph).toContainEqual({
      type: 'text',
      text: 'italic',
      marks: [{ type: 'bold' }, { type: 'italic' }],
    });
    expect(paragraph).toContainEqual({
      type: 'text',
      text: 'bold ',
      marks: [{ type: 'bold' }],
    });
    expect(validateRichTextDoc(doc)).not.toBeNull();
  });

  it('supports escapes and safe link protocols', () => {
    const doc = markdownToRichTextDoc(
      '\\*literal\\* and \\#hash with [mail](mailto:teacher@example.com) and [http](http://example.com).',
    );
    const paragraph = doc.content?.[0]?.content ?? [];
    expect(paragraph).toContainEqual({ type: 'text', text: '*literal* and #hash with ' });
    expect(paragraph).toContainEqual({
      type: 'text',
      text: 'mail',
      marks: [{ type: 'link', attrs: { href: 'mailto:teacher@example.com' } }],
    });
    expect(paragraph).toContainEqual({
      type: 'text',
      text: 'http',
      marks: [{ type: 'link', attrs: { href: 'http://example.com' } }],
    });
    expect(validateRichTextDoc(doc)).not.toBeNull();
  });

  it('strips closing heading hashes', () => {
    const doc = markdownToRichTextDoc('### Title ###');
    expect(doc.content?.[0]).toEqual({
      type: 'heading',
      attrs: { level: 3 },
      content: [{ type: 'text', text: 'Title' }],
    });
  });

  it('leaves unmatched emphasis markers as literal text', () => {
    expect(markdownToRichTextDoc('*plain').content?.[0]?.content).toEqual([
      { type: 'text', text: '*plain' },
    ]);
    expect(markdownToRichTextDoc('**plain').content?.[0]?.content).toEqual([
      { type: 'text', text: '**plain' },
    ]);
  });

  it.each([
    ['code block', '```js\nconst x = 1;\n```', /code blocks are not supported/],
    ['inline code', 'Use `x` here.', /inline code is not supported/],
    ['image', '![alt](https://example.com/image.png)', /images are not supported/],
    ['raw html', '<p>Hello</p>', /raw HTML is not supported/],
    ['blockquote', '> A quote', /blockquotes are not supported/],
    ['table', '| A | B |\n| --- | --- |', /tables are not supported/],
    ['table separator', 'A | B\n--- | ---', /tables are not supported/],
    ['nested list', '  - item', /nested lists are not supported/],
    ['star bullet', '* item', /use "- " for bullet lists/],
    ['plus bullet', '+ item', /use "- " for bullet lists/],
    ['parenthesized number', '1) item', /use "1\. " for ordered lists/],
    ['deep heading', '#### Deep', /only heading levels 1–3/],
    ['horizontal rule', '---', /horizontal rules are not supported/],
    ['underscore bold', '__bold__', /use \*\*bold\*\* instead/],
    ['strikethrough', '~~strike~~', /strikethrough is not supported/],
    ['triple emphasis', '***text***', /triple emphasis is not supported/],
    ['empty emphasis', '** **', /empty \*\*bold\*\* emphasis/],
    ['empty italic', 'Text * * end', /empty \*italic\* emphasis/],
  ])('rejects unsupported Markdown: %s', (_name, markdown, pattern) => {
    expect(() => markdownToRichTextDoc(markdown)).toThrow(pattern);
  });

  it.each([
    ['relative link', '[x](/foo)'],
    ['javascript link', '[x](javascript:alert(1))'],
    ['empty link target', '[x]()'],
    ['link with spaces', '[x](https://example.com/a b)'],
    ['unclosed link target', '[x](https://example.com'],
    ['empty link label', '[](https://example.com)'],
  ])('rejects unsafe or malformed links: %s', (_name, markdown) => {
    expect(() => markdownToRichTextDoc(markdown)).toThrow(/link/);
  });

  it('rejects empty content and reports the supplied label', () => {
    expect(() => markdownToRichTextDoc('  \n\n  ')).toThrow(/content must not be empty/);
    expect(() => markdownToRichTextDoc('```', 'segments[0].content')).toThrow(
      /segments\[0\]\.content line 1/,
    );
  });
});
