import type { BibleTranslation, TranslationMeta } from '../../types';
import { newId, nowIso } from '../id';
import { BIBLE_BOOKS, BOOKS_BY_ID, formatReference, resolveBook, type BibleBook } from './books';

export class TranslationImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TranslationImportError';
  }
}

export interface VerseText {
  number: number;
  text: string;
}

export interface Passage {
  reference: string;
  bookId: string;
  chapter: number;
  verses: VerseText[];
  text: string;
}

function countVerses(books: Record<string, Record<string, string[]>>): number {
  let count = 0;
  for (const chapters of Object.values(books)) {
    for (const verses of Object.values(chapters)) {
      count += verses.filter((v) => typeof v === 'string' && v.trim() !== '').length;
    }
  }
  return count;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validate and normalise an imported translation object.
 * Expected shape:
 * {
 *   name, abbreviation, language?, licence, sourceUrl?,
 *   books: { "John": { "3": ["verse 1", "verse 2"] } }
 * }
 * Book keys may be names, slugs or abbreviations. Verse arrays are 0-indexed
 * (index 0 = verse 1).
 */
export function validateTranslation(input: unknown): BibleTranslation {
  if (!isObject(input)) throw new TranslationImportError('Translation file must be a JSON object.');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const abbreviation = typeof input.abbreviation === 'string' ? input.abbreviation.trim() : '';
  const licence = typeof input.licence === 'string' ? input.licence.trim() : '';
  if (!name) throw new TranslationImportError('Translation "name" is required.');
  if (!abbreviation) throw new TranslationImportError('Translation "abbreviation" is required.');
  if (!licence) {
    throw new TranslationImportError(
      'Translation "licence" is required so the source can be clearly identified.',
    );
  }
  if (!isObject(input.books)) {
    throw new TranslationImportError('Translation "books" must be an object of book data.');
  }
  const books: Record<string, Record<string, string[]>> = {};
  for (const [bookKey, chapterData] of Object.entries(input.books)) {
    const book = resolveBook(bookKey);
    if (!book || !isObject(chapterData)) {
      continue;
    }
    const normalizedChapters: Record<string, string[]> = {};
    for (const [chapterKey, verseData] of Object.entries(chapterData)) {
      const chapterNum = Number(chapterKey);
      if (!Number.isInteger(chapterNum) || chapterNum < 1 || chapterNum > book.chapters) continue;
      let verses: string[];
      if (Array.isArray(verseData)) {
        verses = verseData.map((v) => (typeof v === 'string' ? v : String(v ?? '')));
      } else if (isObject(verseData)) {
        const maxNum = Math.max(...Object.keys(verseData).map(Number).filter(Number.isFinite), 0);
        verses = Array.from({ length: maxNum }, (_, i) => {
          const val = verseData[String(i + 1)];
          return typeof val === 'string' ? val : '';
        });
      } else {
        continue;
      }
      if (verses.length > 0) normalizedChapters[String(chapterNum)] = verses;
    }
    if (Object.keys(normalizedChapters).length > 0) {
      books[book.id] = { ...(books[book.id] ?? {}), ...normalizedChapters };
    }
  }
  if (Object.keys(books).length === 0) {
    throw new TranslationImportError(
      'No recognised Bible books, chapters or verses were found in the file.',
    );
  }
  const meta: TranslationMeta = {
    id: newId('tr'),
    name,
    abbreviation,
    language:
      typeof input.language === 'string' && input.language.trim()
        ? input.language.trim()
        : 'Undetermined',
    licence,
    sourceUrl: typeof input.sourceUrl === 'string' ? input.sourceUrl.trim() : '',
    verseCount: countVerses(books),
    importedAt: nowIso(),
    availability: 'imported',
    copyrightNotice:
      typeof input.copyrightNotice === 'string' ? input.copyrightNotice.trim() : undefined,
    territorialRestrictions:
      typeof input.territorialRestrictions === 'string'
        ? input.territorialRestrictions.trim()
        : undefined,
    trademarkNotice:
      typeof input.trademarkNotice === 'string' ? input.trademarkNotice.trim() : undefined,
    licenceUrl: typeof input.licenceUrl === 'string' ? input.licenceUrl.trim() : undefined,
    notes: typeof input.notes === 'string' ? input.notes.trim() : undefined,
    sourceName: typeof input.sourceName === 'string' ? input.sourceName.trim() : undefined,
  };
  return { meta, books };
}

/** Parse the documented JSON import format. */
export function parseTranslationJson(text: string): BibleTranslation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new TranslationImportError('The file is not valid JSON.');
  }
  return validateTranslation(parsed);
}

/**
 * Parse a simple line-based text format:
 *   # Name: World English Bible
 *   # Abbreviation: WEB
 *   # Language: English
 *   # Licence: Public Domain
 *   # Source: https://example.org
 *   John 3:16 For God so loved the world...
 */
export function parseTranslationText(text: string): BibleTranslation {
  const meta: Record<string, string> = {};
  const books: Record<string, Record<string, string[]>> = {};
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let parsedLines = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = line.match(/^#\s*([A-Za-z]+)\s*:\s*(.*)$/);
      if (m) meta[m[1].toLowerCase()] = m[2].trim();
      continue;
    }
    const m = line.match(/^(.+?)\s+(\d{1,3}):(\d{1,3})\s+(.+)$/);
    if (!m) continue;
    const book = resolveBook(m[1]);
    if (!book) continue;
    const chapter = Number(m[2]);
    const verse = Number(m[3]);
    if (chapter < 1 || chapter > book.chapters || verse < 1) continue;
    const chapterMap = (books[book.id] ??= {});
    const verseList = (chapterMap[String(chapter)] ??= []);
    verseList[verse - 1] = m[4].trim();
    parsedLines++;
  }
  if (parsedLines === 0) {
    throw new TranslationImportError(
      'No verses were found. Use lines like "John 3:16 For God so loved the world..."',
    );
  }
  const normalized: Record<string, Record<string, string[]>> = {};
  for (const [bookId, chapters] of Object.entries(books)) {
    normalized[bookId] = {};
    for (const [chapter, verses] of Object.entries(chapters)) {
      normalized[bookId][chapter] = Array.from(
        { length: verses.length },
        (_, i) => verses[i] ?? '',
      );
    }
  }
  return validateTranslation({
    name: meta.name,
    abbreviation: meta.abbreviation,
    language: meta.language,
    licence: meta.licence,
    sourceUrl: meta.source,
    books: normalized,
  });
}

export function parseTranslationFile(text: string, filename = ''): BibleTranslation {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return parseTranslationJson(trimmed);
  if (filename.toLowerCase().endsWith('.json')) return parseTranslationJson(trimmed);
  return parseTranslationText(text);
}

/** Serialise a translation back to the documented JSON import format. */
export function serializeTranslation(translation: BibleTranslation): string {
  const books: Record<string, Record<string, string[]>> = {};
  for (const [bookId, chapters] of Object.entries(translation.books)) {
    const name = BOOKS_BY_ID[bookId]?.name ?? bookId;
    books[name] = chapters;
  }
  return JSON.stringify(
    {
      name: translation.meta.name,
      abbreviation: translation.meta.abbreviation,
      language: translation.meta.language,
      licence: translation.meta.licence,
      sourceUrl: translation.meta.sourceUrl,
      books,
    },
    null,
    2,
  );
}

export function getChapterVerses(
  translation: BibleTranslation | null,
  bookId: string,
  chapter: number,
): string[] {
  if (!translation) return [];
  return translation.books[bookId]?.[String(chapter)] ?? [];
}

/** 1-based verse numbers that actually contain text in this chapter. */
export function getAvailableVerseNumbers(
  translation: BibleTranslation | null,
  bookId: string,
  chapter: number,
): number[] {
  const verses = getChapterVerses(translation, bookId, chapter);
  const numbers: number[] = [];
  for (let index = 0; index < verses.length; index++) {
    if ((verses[index] ?? '').trim()) numbers.push(index + 1);
  }
  return numbers;
}

/** Retrieve a single verse's text, or null when absent/blank. */
export function getVerse(
  translation: BibleTranslation | null,
  bookId: string,
  chapter: number,
  verse: number,
): string | null {
  const text = getChapterVerses(translation, bookId, chapter)[verse - 1];
  if (typeof text !== 'string' || !text.trim()) return null;
  return text.trim();
}

/** Human-readable translation attribution used on projected slides and UI. */
export function pluralizeVerses(count: number): string {
  return `${count.toLocaleString()} verse${count === 1 ? '' : 's'}`;
}

export function formatTranslationLabel(
  meta: Pick<TranslationMeta, 'abbreviation' | 'name'>,
): string {
  const abbreviation = meta.abbreviation.trim();
  const name = meta.name.trim();
  if (abbreviation && name) return `${abbreviation} · ${name}`;
  return abbreviation || name;
}

/**
 * Retrieve a passage from a translation. Verse numbers are 1-based; when
 * omitted, the whole chapter is returned. Returns null when the translation
 * has no text for the requested chapter.
 */
export function getPassage(
  translation: BibleTranslation | null,
  bookId: string,
  chapter: number,
  verseStart?: number | null,
  verseEnd?: number | null,
): Passage | null {
  if (!translation) return null;
  const book = BOOKS_BY_ID[bookId];
  if (!book) return null;
  const chapterVerses = getChapterVerses(translation, bookId, chapter);
  if (chapterVerses.length === 0) return null;
  const available = chapterVerses.length;
  const start = verseStart == null ? 1 : Math.max(1, Math.min(verseStart, available));
  const end =
    verseStart == null ? available : Math.max(start, Math.min(verseEnd ?? start, available));
  const verses: VerseText[] = [];
  for (let n = start; n <= end; n++) {
    const text = (chapterVerses[n - 1] ?? '').trim();
    if (text) verses.push({ number: n, text });
  }
  if (verses.length === 0) return null;
  const reference = formatReference(
    bookId,
    chapter,
    verseStart == null ? null : start,
    verseStart == null ? null : end,
  );
  return {
    reference,
    bookId,
    chapter,
    verses,
    text: verses.map((v) => v.text).join(' '),
  };
}

export function translationBookCount(translation: BibleTranslation): number {
  return BIBLE_BOOKS.filter((b) => chaptersInTranslation(translation, b.id) > 0).length;
}

export function chaptersInTranslation(
  translation: BibleTranslation | null,
  bookId: string,
): number {
  if (!translation) return 0;
  return Object.keys(translation.books[bookId] ?? {}).length;
}

/** Chapter numbers actually present in a translation, in ascending order. */
export function getAvailableChapters(
  translation: BibleTranslation | null,
  bookId: string,
): number[] {
  if (!translation) return [];
  const chapters = translation.books[bookId] ?? {};
  return Object.keys(chapters)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1)
    .sort((a, b) => a - b);
}

/** Books actually present in a translation, in canon order. */
export function getTranslationBooks(translation: BibleTranslation | null): BibleBook[] {
  if (!translation) return [];
  return BIBLE_BOOKS.filter((book) => {
    const chapters = translation.books[book.id];
    if (!chapters) return false;
    return Object.values(chapters).some((verses) =>
      verses.some((verse) => typeof verse === 'string' && verse.trim() !== ''),
    );
  });
}

export interface TranslationExportMeta {
  name: string;
  abbreviation: string;
  language: string;
  licence: string;
  sourceUrl: string;
  books: Record<string, Record<string, string[]>>;
}

export function translationToExportObject(translation: BibleTranslation): TranslationExportMeta {
  const books: Record<string, Record<string, string[]>> = {};
  for (const [bookId, chapters] of Object.entries(translation.books)) {
    books[BOOKS_BY_ID[bookId]?.name ?? bookId] = chapters;
  }
  return {
    name: translation.meta.name,
    abbreviation: translation.meta.abbreviation,
    language: translation.meta.language,
    licence: translation.meta.licence,
    sourceUrl: translation.meta.sourceUrl,
    books,
  };
}
