import type { BibleTranslation } from '../../types';
import { BOOKS_BY_ID, getVerseCount, resolveBook, type BibleBook } from './books';
import { getChapterVerses, type VerseText } from './translations';

/**
 * Parsed Bible reference. Parsing is deliberately separate from validation
 * against a translation and from retrieval: a reference is described as a set
 * of chapter/verse spans, and the selected translation decides whether the
 * chapters and verses actually exist.
 */
export interface ReferenceSpan {
  /** Canonical book id for this span. */
  bookId: string;
  chapterStart: number;
  /** Null for a whole-chapter span. */
  verseStart: number | null;
  chapterEnd: number;
  /** Null for a whole-chapter span. */
  verseEnd: number | null;
}

export interface ParsedBibleReference {
  bookId: string;
  bookName: string;
  raw: string;
  spans: ReferenceSpan[];
  /** Normalised display label, e.g. "John 3:16-18,21". */
  display: string;
  isRange: boolean;
  isList: boolean;
  isCrossChapter: boolean;
}

export interface ReferenceParseOptions {
  /**
   * When true, verses are rejected only when they fall outside the book's
   * chapter range. Individual verse limits are left to the selected
   * translation (see resolveReferenceInTranslation).
   */
  skipCanonVerseCheck?: boolean;
}

const ORDINAL_PREFIX: Record<string, string> = {
  i: '1',
  ii: '2',
  iii: '3',
  first: '1',
  second: '2',
  third: '3',
  '1st': '1',
  '2nd': '2',
  '3rd': '3',
};

const BOOK_ALIASES: Record<string, string> = {
  gen: 'genesis',
  ge: 'genesis',
  gn: 'genesis',
  ex: 'exodus',
  exo: 'exodus',
  exod: 'exodus',
  lev: 'leviticus',
  le: 'leviticus',
  lv: 'leviticus',
  num: 'numbers',
  nu: 'numbers',
  nm: 'numbers',
  dt: 'deuteronomy',
  deut: 'deuteronomy',
  deu: 'deuteronomy',
  josh: 'joshua',
  jos: 'joshua',
  jdg: 'judges',
  judg: 'judges',
  jg: 'judges',
  ru: 'ruth',
  rth: 'ruth',
  ps: 'psalms',
  psa: 'psalms',
  psm: 'psalms',
  psalm: 'psalms',
  prov: 'proverbs',
  pro: 'proverbs',
  pr: 'proverbs',
  eccl: 'ecclesiastes',
  ecc: 'ecclesiastes',
  ec: 'ecclesiastes',
  song: 'song-of-solomon',
  sos: 'song-of-solomon',
  ss: 'song-of-solomon',
  isa: 'isaiah',
  is: 'isaiah',
  jer: 'jeremiah',
  je: 'jeremiah',
  lam: 'lamentations',
  la: 'lamentations',
  ezek: 'ezekiel',
  eze: 'ezekiel',
  ezk: 'ezekiel',
  dan: 'daniel',
  da: 'daniel',
  dn: 'daniel',
  hos: 'hosea',
  ho: 'hosea',
  jl: 'joel',
  jol: 'joel',
  am: 'amos',
  ob: 'obadiah',
  obad: 'obadiah',
  jon: 'jonah',
  jnh: 'jonah',
  mic: 'micah',
  mi: 'micah',
  nah: 'nahum',
  na: 'nahum',
  hab: 'habakkuk',
  hb: 'habakkuk',
  zeph: 'zephaniah',
  zep: 'zephaniah',
  zp: 'zephaniah',
  hag: 'haggai',
  hg: 'haggai',
  zech: 'zechariah',
  zec: 'zechariah',
  zc: 'zechariah',
  mal: 'malachi',
  ml: 'malachi',
  matt: 'matthew',
  mat: 'matthew',
  mt: 'matthew',
  mark: 'mark',
  mk: 'mark',
  mrk: 'mark',
  luke: 'luke',
  luk: 'luke',
  lk: 'luke',
  john: 'john',
  joh: 'john',
  jhn: 'john',
  jn: 'john',
  acts: 'acts',
  act: 'acts',
  ac: 'acts',
  rom: 'romans',
  ro: 'romans',
  rm: 'romans',
  gal: 'galatians',
  ga: 'galatians',
  eph: 'ephesians',
  ep: 'ephesians',
  phil: 'philippians',
  php: 'philippians',
  pp: 'philippians',
  col: 'colossians',
  cl: 'colossians',
  tit: 'titus',
  ti: 'titus',
  philem: 'philemon',
  phlm: 'philemon',
  phm: 'philemon',
  heb: 'hebrews',
  he: 'hebrews',
  jas: 'james',
  jam: 'james',
  jm: 'james',
  jude: 'jude',
  jud: 'jude',
  jd: 'jude',
  rev: 'revelation',
  re: 'revelation',
  rv: 'revelation',
  revelations: 'revelation',
  apocalypse: 'revelation',
};

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.]/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(value: string): string {
  return normalizeName(value).replace(/\s+/g, '');
}

/** Resolve a book name or abbreviation for reference parsing. */
export function resolveBookForReference(input: string): BibleBook | null {
  const normalized = normalizeName(input);
  if (!normalized) return null;
  const tokens = normalized.split(' ');
  let ordinal = '';
  if (tokens.length > 0 && ORDINAL_PREFIX[tokens[0]]) {
    ordinal = ORDINAL_PREFIX[tokens[0]];
    tokens.shift();
  }
  if (tokens.length === 0) return null;
  const baseName = tokens.join(' ');
  const withOrdinal = ordinal ? `${ordinal} ${baseName}` : baseName;
  const key = compact(withOrdinal);

  // Exact alias match in the reference table first.
  const aliasTarget = BOOK_ALIASES[key];
  if (aliasTarget && BOOKS_BY_ID[aliasTarget]) return BOOKS_BY_ID[aliasTarget];

  // Explicit numbered book names, e.g. "1 Samuel".
  if (ordinal) {
    const match = Object.values(BOOKS_BY_ID).find((book) => compact(book.name) === key);
    if (match) return match;
  }

  // Fall back to ORIENS's book resolver for canonical names and aliases.
  return resolveBook(withOrdinal);
}

function formatSpan(bookName: string, span: ReferenceSpan): string {
  const { chapterStart, verseStart, chapterEnd, verseEnd } = span;
  if (verseStart == null) {
    if (chapterStart === chapterEnd) return `${bookName} ${chapterStart}`;
    return `${bookName} ${chapterStart}-${chapterEnd}`;
  }
  if (chapterStart === chapterEnd) {
    if (verseEnd != null && verseEnd !== verseStart) {
      return `${bookName} ${chapterStart}:${verseStart}-${verseEnd}`;
    }
    return `${bookName} ${chapterStart}:${verseStart}`;
  }
  return `${bookName} ${chapterStart}:${verseStart}-${chapterEnd}:${verseEnd ?? ''}`;
}

function formatSpans(bookName: string, spans: ReferenceSpan[]): string {
  if (spans.length === 1) return formatSpan(bookName, spans[0]);
  const allChapterOnly = spans.every((s) => s.verseStart == null);
  if (allChapterOnly) {
    return `${bookName} ${spans
      .map((s) =>
        s.chapterStart === s.chapterEnd ? `${s.chapterStart}` : `${s.chapterStart}-${s.chapterEnd}`,
      )
      .join(',')}`;
  }
  const allSameChapter = spans.every(
    (s) => s.chapterStart === spans[0].chapterStart && s.chapterEnd === spans[0].chapterStart,
  );
  if (allSameChapter) {
    const parts = spans.map((s) => {
      const vs = s.verseStart ?? 1;
      const ve = s.verseEnd ?? vs;
      return ve !== vs ? `${vs}-${ve}` : `${vs}`;
    });
    return `${bookName} ${spans[0].chapterStart}:${parts.join(',')}`;
  }
  return spans
    .map((span) => {
      const full = formatSpan('', span).trim();
      return full;
    })
    .map((part) => `${bookName} ${part}`)
    .join(', ');
}

/** Split a book prefix from the numeric portion of a typed reference. */
function splitBookAndRest(input: string): { book: BibleBook; rest: string } | null {
  const normalised = input
    .trim()
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ');
  if (!normalised) return null;
  const tokens = normalised.split(' ');
  const maxBookWords = Math.min(tokens.length, 5);
  for (let count = maxBookWords; count >= 1; count -= 1) {
    const candidateRaw = tokens.slice(0, count).join(' ');
    const candidate = candidateRaw.replace(/^[.'’]+|[.'’]+$/g, '');
    const restTokens = tokens.slice(count);
    if (!candidate) continue;
    if (restTokens.length === 0) continue;
    const firstRest = restTokens[0];
    // A book candidate must be followed by a number or a colon-leading number.
    if (!/^\d/.test(firstRest)) continue;
    const book = resolveBookForReference(candidate);
    if (!book) continue;
    // Guard: "John" must not consume a following "3" as part of a longer name;
    // the token loop tries longest first so multi-word names win.
    return { book, rest: restTokens.join(' ') };
  }
  // Whole-book references with no numbers are not valid references here.
  return null;
}

function normaliseRest(rest: string): string {
  let value = rest
    .trim()
    .replace(/[\u2013\u2014\u2212]/g, '-')
    // "John 3.16" / "Gen 1.1" \u2014 a dot between chapter and verse.
    .replace(/(\d)\s*\.\s*(\d)/g, '$1:$2')
    .replace(/\s*([:\-,])\s*/g, '$1')
    .replace(/\s+/g, ' ');
  // "3 16" is the same as "3:16"; "-4 2" becomes "-4:2".
  value = value.replace(/(\d)\s+(\d)/g, '$1:$2');
  // A trailing dangling colon (e.g. "John 3:") is a whole chapter.
  value = value.replace(/^(\d+):$/, '$1');
  return value;
}

function parseRest(rest: string, book: BibleBook): ReferenceSpan[] | null {
  const normalised = normaliseRest(rest);
  if (!normalised) return null;
  if (!/^[\dA-Za-z\s:\-,]+$/.test(normalised)) return null;
  const pieces = normalised.split(',');
  if (pieces.length === 0 || pieces.some((piece) => !piece)) return null;

  const spans: ReferenceSpan[] = [];
  let context: { kind: 'chapter' | 'verse'; chapter: number } | null = null;
  let currentBook: BibleBook = book;
  for (const pieceRaw of pieces) {
    let piece = pieceRaw;
    // Allow a second book in the same list, e.g. "Genesis 1:1,John 3:16".
    const bookShift = /^((?:[1-3]\s*)?[A-Za-z][A-Za-z .]*?)(\d+.*)$/.exec(piece);
    if (bookShift) {
      const possibleBook = resolveBookForReference(bookShift[1]);
      if (possibleBook) {
        currentBook = possibleBook;
        piece = bookShift[2];
      } else {
        return null;
      }
    }
    if (!/^\d/.test(piece)) return null;
    let match: RegExpMatchArray | null;
    if ((match = piece.match(/^(\d+):(\d+)-(\d+):(\d+)$/))) {
      const span: ReferenceSpan = {
        bookId: currentBook.id,
        chapterStart: Number(match[1]),
        verseStart: Number(match[2]),
        chapterEnd: Number(match[3]),
        verseEnd: Number(match[4]),
      };
      spans.push(span);
      context = { kind: 'verse', chapter: span.chapterEnd };
      continue;
    }
    if ((match = piece.match(/^(\d+):(\d+)-(\d+)$/))) {
      const chapter = Number(match[1]);
      const span: ReferenceSpan = {
        bookId: currentBook.id,
        chapterStart: chapter,
        verseStart: Number(match[2]),
        chapterEnd: chapter,
        verseEnd: Number(match[3]),
      };
      spans.push(span);
      context = { kind: 'verse', chapter };
      continue;
    }
    if ((match = piece.match(/^(\d+):(\d+)$/))) {
      const chapter = Number(match[1]);
      const verse = Number(match[2]);
      spans.push({
        bookId: currentBook.id,
        chapterStart: chapter,
        verseStart: verse,
        chapterEnd: chapter,
        verseEnd: verse,
      });
      context = { kind: 'verse', chapter };
      continue;
    }
    if ((match = piece.match(/^(\d+)-(\d+)$/))) {
      const first = Number(match[1]);
      const second = Number(match[2]);
      if (context?.kind === 'verse') {
        spans.push({
          bookId: currentBook.id,
          chapterStart: context.chapter,
          verseStart: first,
          chapterEnd: context.chapter,
          verseEnd: second,
        });
      } else {
        spans.push({
          bookId: currentBook.id,
          chapterStart: first,
          verseStart: null,
          chapterEnd: second,
          verseEnd: null,
        });
        context = { kind: 'chapter', chapter: second };
      }
      continue;
    }
    if ((match = piece.match(/^(\d+)$/))) {
      const value = Number(match[1]);
      if (context?.kind === 'verse') {
        spans.push({
          bookId: currentBook.id,
          chapterStart: context.chapter,
          verseStart: value,
          chapterEnd: context.chapter,
          verseEnd: value,
        });
      } else {
        spans.push({
          bookId: currentBook.id,
          chapterStart: value,
          verseStart: null,
          chapterEnd: value,
          verseEnd: null,
        });
        context = { kind: 'chapter', chapter: value };
      }
      continue;
    }
    return null;
  }
  if (spans.length === 0) return null;
  return spans;
}

function validateSpanShape(
  book: BibleBook,
  span: ReferenceSpan,
  options: ReferenceParseOptions,
): boolean {
  const { chapterStart, chapterEnd, verseStart, verseEnd } = span;
  if (!Number.isInteger(chapterStart) || !Number.isInteger(chapterEnd)) return false;
  if (chapterStart < 1 || chapterEnd < chapterStart || chapterEnd < 1) return false;
  if (chapterStart > book.chapters || chapterEnd > book.chapters) return false;
  if (verseStart == null) {
    return verseEnd == null;
  }
  if (!Number.isInteger(verseStart) || verseStart < 1) return false;
  if (chapterStart === chapterEnd) {
    if (verseEnd != null) {
      if (!Number.isInteger(verseEnd) || verseEnd < verseStart) return false;
      if (!options.skipCanonVerseCheck) {
        const max = getVerseCount(book.id, chapterStart);
        if (max > 0 && verseEnd > max) return false;
      }
    }
    if (!options.skipCanonVerseCheck) {
      const max = getVerseCount(book.id, chapterStart);
      if (max > 0 && verseStart > max) return false;
    }
  } else {
    if (verseEnd != null) {
      if (!Number.isInteger(verseEnd) || verseEnd < 1) return false;
      if (!options.skipCanonVerseCheck) {
        const max = getVerseCount(book.id, chapterEnd);
        if (max > 0 && verseEnd > max) return false;
      }
    }
  }
  return true;
}

/**
 * Parse a Bible reference. Supports whole chapters, single verses, ranges,
 * chapter ranges, verse lists, cross-chapter ranges, spaced references
 * ("John 3 16") and mixed lists/ranges ("John 3:16-18,21").
 */
export function parseBibleReference(
  input: string,
  options: ReferenceParseOptions = {},
): ParsedBibleReference | null {
  const raw = input.trim();
  if (!raw) return null;
  const split = splitBookAndRest(raw);
  if (!split) return null;
  const spans = parseRest(split.rest, split.book);
  if (!spans) return null;
  if (
    !spans.every((span) => {
      const spanBook = BOOKS_BY_ID[span.bookId] ?? split.book;
      return validateSpanShape(spanBook, span, options);
    })
  ) {
    return null;
  }

  const isCrossChapter = spans.some((span) => span.chapterStart !== span.chapterEnd);
  const isList = spans.length > 1;
  const isRange =
    spans.some((span) => {
      if (span.chapterStart !== span.chapterEnd) return true;
      if (span.verseStart == null) return false;
      return span.verseEnd != null && span.verseEnd !== span.verseStart;
    }) || spans.some((span) => span.verseStart == null && span.chapterEnd > span.chapterStart);

  return {
    bookId: split.book.id,
    bookName: split.book.name,
    raw,
    spans,
    display: spans.every((span) => span.bookId === split.book.id)
      ? formatSpans(split.book.name, spans)
      : spans
          .map((span) => formatSpan(BOOKS_BY_ID[span.bookId]?.name ?? split.book.name, span))
          .join(', '),
    isRange,
    isList,
    isCrossChapter,
  };
}

export type ReferenceResolveErrorCode =
  'no-translation' | 'book-unavailable' | 'chapter-unavailable' | 'verse-unavailable';

export interface ReferenceParseResult {
  parsed: ParsedBibleReference | null;
  resolved: ResolvedReference | null;
  /** Human-readable problem suitable for an operator notice. */
  error: string | null;
}

/**
 * Parse and resolve a reference against the selected translation. The
 * translation's actual contents decide whether a verse beyond the KJV canon
 * exists; a reference that is invalid for the selected translation is
 * reported rather than silently substituted.
 */
export function parseAndResolveReference(
  input: string,
  translation: BibleTranslation | null,
): ReferenceParseResult {
  if (!input.trim()) return { parsed: null, resolved: null, error: null };
  let parsed = parseBibleReference(input);
  if (!parsed) {
    // Re-parse without the KJV verse limit so a translation with extra verses
    // (or different numbering) can still accept the reference.
    parsed = parseBibleReference(input, { skipCanonVerseCheck: true });
    if (!parsed) {
      return {
        parsed: null,
        resolved: null,
        error: `Could not read "${input.trim()}". Try "John 3:16-18" or "Psalm 23".`,
      };
    }
  }
  const resolved = resolveReferenceInTranslation(parsed, translation);
  if (resolved.error) {
    return { parsed, resolved, error: resolved.error.message };
  }
  return { parsed, resolved, error: null };
}

export interface ReferenceResolveError {
  code: ReferenceResolveErrorCode;
  message: string;
}

export interface ResolvedVerse extends VerseText {
  chapter: number;
  bookId: string;
}

export interface MissingVerse {
  chapter: number;
  /** Null when the whole chapter is unavailable. */
  verse: number | null;
}

export interface ResolvedReference {
  parsed: ParsedBibleReference;
  translationId: string;
  translationAbbreviation: string;
  verses: ResolvedVerse[];
  missing: MissingVerse[];
  error: ReferenceResolveError | null;
  /** True when at least one verse resolved to text. */
  ok: boolean;
}

function isBookPresent(translation: BibleTranslation, bookId: string): boolean {
  const chapters = translation.books[bookId];
  return Boolean(chapters && Object.keys(chapters).length > 0);
}

/**
 * Resolve parsed spans against the actual contents of the selected
 * translation. Whole chapters expand to the verses the translation has;
 * explicit verses absent from the translation are reported as missing and are
 * never substituted.
 */
export function resolveReferenceInTranslation(
  parsed: ParsedBibleReference,
  translation: BibleTranslation | null,
): ResolvedReference {
  const base = {
    parsed,
    translationId: translation?.meta.id ?? '',
    translationAbbreviation: translation?.meta.abbreviation ?? '',
    verses: [] as ResolvedVerse[],
    missing: [] as MissingVerse[],
    error: null as ReferenceResolveError | null,
    ok: false,
  };
  if (!translation) {
    return {
      ...base,
      error: { code: 'no-translation', message: 'No Bible translation is loaded.' },
    };
  }
  const booksInReference = new Set(parsed.spans.map((span) => span.bookId || parsed.bookId));
  if (![...booksInReference].some((bookId) => isBookPresent(translation, bookId))) {
    return {
      ...base,
      error: {
        code: 'book-unavailable',
        message: `${translation.meta.abbreviation} does not include ${parsed.bookName}.`,
      },
    };
  }
  const verses: ResolvedVerse[] = [];
  const missing: MissingVerse[] = [];
  const seen = new Set<string>();

  for (const span of parsed.spans) {
    const spanBookId = span.bookId || parsed.bookId;
    if (!isBookPresent(translation, spanBookId)) {
      missing.push({ chapter: span.chapterStart, verse: span.verseStart ?? null });
      continue;
    }
    const spanBook = BOOKS_BY_ID[spanBookId];
    const readChapter = (chapter: number) => getChapterVerses(translation, spanBookId, chapter);
    const push = (chapter: number, verse: number, text: string) => {
      const key = `${spanBookId}:${chapter}:${verse}`;
      if (seen.has(key)) return;
      seen.add(key);
      verses.push({ bookId: spanBookId, chapter, number: verse, text });
    };
    if (span.verseStart == null) {
      for (let chapter = span.chapterStart; chapter <= span.chapterEnd; chapter++) {
        const chapterVerses = readChapter(chapter);
        const available = chapterVerses
          .map((text, index) => ({ text: (text ?? '').trim(), verse: index + 1 }))
          .filter((entry) => entry.text.length > 0);
        if (available.length === 0) missing.push({ chapter, verse: null });
        for (const entry of available) push(chapter, entry.verse, entry.text);
      }
      continue;
    }
    if (span.chapterStart === span.chapterEnd) {
      const end = span.verseEnd ?? span.verseStart;
      const chapterVerses = readChapter(span.chapterStart);
      for (let verse = span.verseStart; verse <= end; verse++) {
        const text = (chapterVerses[verse - 1] ?? '').trim();
        if (!text) missing.push({ chapter: span.chapterStart, verse });
        else push(span.chapterStart, verse, text);
      }
      continue;
    }
    const startVerses = readChapter(span.chapterStart);
    for (let verse = span.verseStart; verse <= startVerses.length; verse++) {
      const text = (startVerses[verse - 1] ?? '').trim();
      if (!text) missing.push({ chapter: span.chapterStart, verse });
      else push(span.chapterStart, verse, text);
    }
    for (let chapter = span.chapterStart + 1; chapter < span.chapterEnd; chapter++) {
      const chapterVerses = readChapter(chapter);
      const available = chapterVerses
        .map((text, index) => ({ text: (text ?? '').trim(), verse: index + 1 }))
        .filter((entry) => entry.text.length > 0);
      if (available.length === 0) missing.push({ chapter, verse: null });
      for (const entry of available) push(chapter, entry.verse, entry.text);
    }
    const endChapterVerses = readChapter(span.chapterEnd);
    if (span.verseEnd == null) {
      const available = endChapterVerses
        .map((text, index) => ({ text: (text ?? '').trim(), verse: index + 1 }))
        .filter((entry) => entry.text.length > 0);
      if (available.length === 0) missing.push({ chapter: span.chapterEnd, verse: null });
      for (const entry of available) push(span.chapterEnd, entry.verse, entry.text);
    } else {
      for (let verse = 1; verse <= span.verseEnd; verse++) {
        const text = (endChapterVerses[verse - 1] ?? '').trim();
        if (!text) missing.push({ chapter: span.chapterEnd, verse });
        else push(span.chapterEnd, verse, text);
      }
    }
    void spanBook;
  }

  if (verses.length === 0) {
    const missingChapter = missing.find((entry) => entry.verse == null)?.chapter;
    if (missingChapter !== undefined) {
      return {
        ...base,
        verses,
        missing,
        error: {
          code: 'chapter-unavailable',
          message: `${parsed.display} — chapter ${missingChapter} is not available in ${translation.meta.abbreviation}.`,
        },
      };
    }
    const missingVerse = missing[0];
    let detail = '';
    if (missingVerse) {
      const chapterCount = getChapterVerses(
        translation,
        parsed.bookId,
        missingVerse.chapter,
      ).length;
      if (missingVerse.verse != null && chapterCount > 0) {
        detail = ` (${parsed.bookName} ${missingVerse.chapter} has ${chapterCount} verses in ${translation.meta.abbreviation})`;
      }
    }
    return {
      ...base,
      verses,
      missing,
      error: {
        code: 'verse-unavailable',
        message: `${parsed.display} is not available in ${translation.meta.abbreviation}${detail}.`,
      },
    };
  }

  return { ...base, verses, missing, error: null, ok: true };
}

/**
 * Format a label for an arbitrary list of verses. Handles cross-chapter
 * ranges, lists and mixed runs; e.g. John 3:16-18,21 or John 3:36-4:2.
 */
export function formatVerseReferenceLabel(
  bookId: string,
  verses: { chapter: number; verse: number }[],
  options: { includeBookName?: boolean } = {},
): string {
  const includeBookName = options.includeBookName ?? true;
  const book = BOOKS_BY_ID[bookId];
  const bookName = book?.name ?? bookId;
  if (verses.length === 0) return includeBookName ? bookName : '';
  const sorted = [...verses].sort((a, b) =>
    a.chapter !== b.chapter ? a.chapter - b.chapter : a.verse - b.verse,
  );
  interface Run {
    chapterStart: number;
    verseStart: number;
    chapterEnd: number;
    verseEnd: number;
  }
  const runs: Run[] = [];
  for (const verse of sorted) {
    const last = runs[runs.length - 1];
    if (!last) {
      runs.push({
        chapterStart: verse.chapter,
        verseStart: verse.verse,
        chapterEnd: verse.chapter,
        verseEnd: verse.verse,
      });
      continue;
    }
    const sameChapterNext = verse.chapter === last.chapterEnd && verse.verse === last.verseEnd + 1;
    const nextChapterStart = verse.chapter === last.chapterEnd + 1 && verse.verse === 1;
    if (sameChapterNext || nextChapterStart) {
      last.chapterEnd = verse.chapter;
      last.verseEnd = verse.verse;
    } else {
      runs.push({
        chapterStart: verse.chapter,
        verseStart: verse.verse,
        chapterEnd: verse.chapter,
        verseEnd: verse.verse,
      });
    }
  }
  const allSameChapter = runs.every(
    (run) => run.chapterStart === runs[0].chapterStart && run.chapterEnd === runs[0].chapterStart,
  );
  const parts = runs.map((run) => {
    if (!allSameChapter) {
      if (run.chapterStart === run.chapterEnd) {
        return run.verseStart === run.verseEnd
          ? `${run.chapterStart}:${run.verseStart}`
          : `${run.chapterStart}:${run.verseStart}-${run.verseEnd}`;
      }
      return `${run.chapterStart}:${run.verseStart}-${run.chapterEnd}:${run.verseEnd}`;
    }
    return run.verseStart === run.verseEnd
      ? `${run.verseStart}`
      : `${run.verseStart}-${run.verseEnd}`;
  });
  if (allSameChapter) {
    const chapter = runs[0].chapterStart;
    return `${includeBookName ? `${bookName} ` : ''}${chapter}:${parts.join(',')}`;
  }
  return `${includeBookName ? `${bookName} ` : ''}${parts.join(',')}`;
}
