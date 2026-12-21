import { findScriptureReferences } from './bible/books';

export interface InlineToken {
  type: 'text' | 'bold' | 'italic' | 'reference';
  text: string;
}

const MARKDOWN_PATTERN = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|_[^_\n]+_)/g;

function tokenizePlain(text: string): InlineToken[] {
  const refs = findScriptureReferences(text);
  if (refs.length === 0) return text ? [{ type: 'text', text }] : [];
  const tokens: InlineToken[] = [];
  let cursor = 0;
  for (const ref of refs) {
    if (ref.index > cursor) tokens.push({ type: 'text', text: text.slice(cursor, ref.index) });
    tokens.push({ type: 'reference', text: ref.text });
    cursor = ref.index + ref.length;
  }
  if (cursor < text.length) tokens.push({ type: 'text', text: text.slice(cursor) });
  return tokens;
}

/**
 * Parse SHILOH's lightweight inline markdown: **bold**, *italic* / _italic_,
 * and automatic detection of Bible references so they can be styled in the
 * configured scripture reference colour.
 */
export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  MARKDOWN_PATTERN.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MARKDOWN_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(...tokenizePlain(text.slice(lastIndex, match.index)));
    }
    const raw = match[0];
    if (raw.startsWith('**')) {
      tokens.push({ type: 'bold', text: raw.slice(2, -2) });
    } else {
      tokens.push({ type: 'italic', text: raw.slice(1, -1) });
    }
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < text.length) tokens.push(...tokenizePlain(text.slice(lastIndex)));
  return tokens;
}

export type BlockType = 'paragraph' | 'heading' | 'bullet' | 'spacer';

export interface Block {
  type: BlockType;
  level?: number;
  tokens: InlineToken[];
  raw: string;
}

/**
 * Parse a slide/note body line by line. Newlines are preserved so poetry and
 * hymn lines keep their layout. Supports "# Heading", "## Heading",
 * "- bullet" and blank-line spacers.
 */
export function parseBlocks(body: string): Block[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      const last = blocks[blocks.length - 1];
      if (last && last.type !== 'spacer') blocks.push({ type: 'spacer', tokens: [], raw: '' });
      continue;
    }
    const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length,
        tokens: parseInline(heading[2]),
        raw: trimmed,
      });
      continue;
    }
    const bullet = trimmed.match(/^[-•*]\s+(.*)$/);
    if (bullet) {
      // A line starting with "* " is a bullet, not italic markdown.
      blocks.push({ type: 'bullet', tokens: parseInline(bullet[1]), raw: trimmed });
      continue;
    }
    blocks.push({ type: 'paragraph', tokens: parseInline(trimmed), raw: trimmed });
  }
  while (blocks.length > 0 && blocks[blocks.length - 1].type === 'spacer') blocks.pop();
  return blocks;
}

/** Strip markdown markers for previews and plain-text exports. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^[-•]\s+/gm, '');
}
