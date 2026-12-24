import type { BibleTranslation } from '../../types';
import { BIBLE_BOOKS, formatReference } from './books';

export interface BibleSearchResult {
  bookId: string;
  bookName: string;
  chapter: number;
  verse: number;
  reference: string;
  text: string;
}

export interface BibleSearchResponse {
  results: BibleSearchResult[];
  /** Total matching verses found (may exceed results.length when truncated). */
  total: number;
  limit: number;
  truncated: boolean;
  query: string;
}

interface IndexEntry {
  bookId: string;
  bookName: string;
  chapter: number;
  verse: number;
  reference: string;
  text: string;
  lower: string;
}

const indexCache = new WeakMap<BibleTranslation, IndexEntry[]>();

function buildIndex(translation: BibleTranslation): IndexEntry[] {
  const cached = indexCache.get(translation);
  if (cached) return cached;
  const entries: IndexEntry[] = [];
  for (const book of BIBLE_BOOKS) {
    const chapters = translation.books[book.id];
    if (!chapters) continue;
    const chapterNumbers = Object.keys(chapters)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    for (const chapter of chapterNumbers) {
      const verses = chapters[String(chapter)] ?? [];
      for (let index = 0; index < verses.length; index++) {
        const text = (verses[index] ?? '').trim();
        if (!text) continue;
        const verse = index + 1;
        entries.push({
          bookId: book.id,
          bookName: book.name,
          chapter,
          verse,
          reference: formatReference(book.id, chapter, verse, verse),
          text,
          lower: text.toLowerCase(),
        });
      }
    }
  }
  indexCache.set(translation, entries);
  return entries;
}

/** Split a query into lowercase search terms; quoted phrases stay together. */
export function tokenizeSearchQuery(query: string): string[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const tokens: string[] = [];
  const phrasePattern = /"([^"]+)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = phrasePattern.exec(trimmed)) !== null) {
    const token = (match[1] ?? match[2] ?? '').replace(/\s+/g, ' ').trim();
    if (token) tokens.push(token);
  }
  return tokens;
}

/**
 * Full-text search across the active translation. All terms (or quoted
 * phrases) must appear in a verse (case-insensitive AND search). Results are
 * returned in canonical Bible order. The per-translation index is cached.
 */
export function searchTranslation(
  translation: BibleTranslation | null,
  query: string,
  options: { limit?: number; bookId?: string } = {},
): BibleSearchResponse {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 500));
  const tokens = tokenizeSearchQuery(query);
  if (!translation || tokens.length === 0) {
    return { results: [], total: 0, limit, truncated: false, query };
  }
  const index = buildIndex(translation);
  const results: BibleSearchResult[] = [];
  let total = 0;
  for (const entry of index) {
    if (options.bookId && entry.bookId !== options.bookId) continue;
    if (!tokens.every((token) => entry.lower.includes(token))) continue;
    total += 1;
    if (results.length < limit) {
      results.push({
        bookId: entry.bookId,
        bookName: entry.bookName,
        chapter: entry.chapter,
        verse: entry.verse,
        reference: entry.reference,
        text: entry.text,
      });
    }
  }
  return {
    results,
    total,
    limit,
    truncated: total > results.length,
    query: query.trim(),
  };
}

/** Number of indexed (non-empty) verses for a translation. */
export function searchableVerseCount(translation: BibleTranslation | null): number {
  return translation ? buildIndex(translation).length : 0;
}

/**
 * Chunked full-text search that yields between batches so larger translations
 * do not block the operator interface. Pass `isCancelled` to stop early when
 * the query changes.
 */
export async function searchTranslationAsync(
  translation: BibleTranslation | null,
  query: string,
  options: { limit?: number; bookId?: string; isCancelled?: () => boolean } = {},
): Promise<BibleSearchResponse> {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 500));
  const tokens = tokenizeSearchQuery(query);
  if (!translation || tokens.length === 0) {
    return { results: [], total: 0, limit, truncated: false, query };
  }
  const index = buildIndex(translation);
  const results: BibleSearchResult[] = [];
  let total = 0;
  const chunkSize = 4000;
  const yieldControl = () =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  for (let start = 0; start < index.length; start += chunkSize) {
    if (options.isCancelled?.()) {
      return { results: [], total: 0, limit, truncated: false, query };
    }
    const end = Math.min(index.length, start + chunkSize);
    for (let i = start; i < end; i++) {
      const entry = index[i];
      if (options.bookId && entry.bookId !== options.bookId) continue;
      if (!tokens.every((token) => entry.lower.includes(token))) continue;
      total += 1;
      if (results.length < limit) {
        results.push({
          bookId: entry.bookId,
          bookName: entry.bookName,
          chapter: entry.chapter,
          verse: entry.verse,
          reference: entry.reference,
          text: entry.text,
        });
      }
    }
    if (end < index.length) await yieldControl();
  }
  return {
    results,
    total,
    limit,
    truncated: total > results.length,
    query: query.trim(),
  };
}
