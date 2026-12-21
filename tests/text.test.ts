import { describe, expect, it } from 'vitest';
import { chunkLines, chunkText, splitLongLine } from '../src/lib/text';
import { parseBlocks, parseInline, stripMarkdown } from '../src/lib/markdown';

describe('chunkText', () => {
  it('returns trimmed text unchanged when it fits', () => {
    expect(chunkText('  Hello world  ', 100)).toEqual(['Hello world']);
  });

  it('returns an empty array for blank input', () => {
    expect(chunkText('   \n ', 100)).toEqual([]);
  });

  it('never loses content and keeps chunks within the limit', () => {
    const text = 'One two three four five six seven eight nine ten. '.repeat(12);
    const chunks = chunkText(text, 80);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(80);
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' ').trim());
  });

  it('preserves line breaks between poetry lines', () => {
    const text = 'Line one\nLine two\nLine three\nLine four';
    expect(chunkText(text, 25)).toEqual(['Line one\nLine two', 'Line three\nLine four']);
  });

  it('splits very long single tokens', () => {
    const token = 'a'.repeat(25);
    expect(splitLongLine(token, 10)).toEqual(['aaaaaaaaaa', 'aaaaaaaaaa', 'aaaaa']);
  });
});

describe('chunkLines', () => {
  it('keeps short lyrics together', () => {
    expect(chunkLines('a\nb\nc', 100, 6)).toEqual(['a\nb\nc']);
  });

  it('splits when max lines is exceeded', () => {
    const chunks = chunkLines('l1\nl2\nl3\nl4\nl5', 100, 2);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.split('\n').length).toBeLessThanOrEqual(2);
  });

  it('splits when max chars is exceeded', () => {
    const chunks = chunkLines('line one is long\nline two is long', 16, 6);
    expect(chunks).toEqual(['line one is long', 'line two is long']);
  });
});

describe('markdown-lite', () => {
  it('parses bold, italic and scripture references', () => {
    const tokens = parseInline('Read **John 3:16** and *trust* today');
    expect(tokens.map((t) => t.type)).toEqual(['text', 'bold', 'text', 'italic', 'text']);
    expect(tokens[1].text).toBe('John 3:16');
  });

  it('detects references in plain text including ranges and numbered books', () => {
    const tokens = parseInline('See Romans 8:28-30 and 1 Corinthians 13:4 today');
    const refs = tokens.filter((t) => t.type === 'reference').map((t) => t.text);
    expect(refs).toEqual(['Romans 8:28-30', '1 Corinthians 13:4']);
  });

  it('does not misread ordinary words as references', () => {
    const tokens = parseInline('There is 5 loaves and am 2 miles away');
    expect(tokens.some((t) => t.type === 'reference')).toBe(false);
  });

  it('parses headings, bullets and blanks line by line', () => {
    const blocks = parseBlocks('# Heading\n- first point\n- second point\n\nPlain line');
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'bullet',
      'bullet',
      'spacer',
      'paragraph',
    ]);
    expect(blocks[0].level).toBe(1);
  });

  it('strips markdown for summaries', () => {
    expect(stripMarkdown('**Bold** and *italic*\n# Head\n- item')).toBe(
      'Bold and italic\nHead\nitem',
    );
  });
});
