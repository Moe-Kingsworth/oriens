import { CHAPTER_VERSE_COUNTS } from './verseCounts';

export interface BibleBook {
  id: string;
  name: string;
  testament: 'old' | 'new';
  chapters: number;
  aliases: string[];
}

interface BookSeed {
  id: string;
  name: string;
  testament: 'old' | 'new';
  aliases: string[];
}

const SEED: BookSeed[] = [
  { id: 'genesis', name: 'Genesis', testament: 'old', aliases: ['gen', 'ge', 'gn'] },
  { id: 'exodus', name: 'Exodus', testament: 'old', aliases: ['exod', 'exo', 'ex', 'exd'] },
  { id: 'leviticus', name: 'Leviticus', testament: 'old', aliases: ['lev', 'le', 'lv'] },
  { id: 'numbers', name: 'Numbers', testament: 'old', aliases: ['num', 'nu', 'nm', 'nb'] },
  { id: 'deuteronomy', name: 'Deuteronomy', testament: 'old', aliases: ['deut', 'deu', 'dt'] },
  { id: 'joshua', name: 'Joshua', testament: 'old', aliases: ['josh', 'jos', 'jsh'] },
  { id: 'judges', name: 'Judges', testament: 'old', aliases: ['judg', 'jdg', 'jg', 'jd'] },
  { id: 'ruth', name: 'Ruth', testament: 'old', aliases: ['rth', 'ru'] },
  {
    id: '1-samuel',
    name: '1 Samuel',
    testament: 'old',
    aliases: ['1sam', '1sa', '1sm', '1s', 'first samuel', 'i samuel'],
  },
  {
    id: '2-samuel',
    name: '2 Samuel',
    testament: 'old',
    aliases: ['2sam', '2sa', '2sm', '2s', 'second samuel', 'ii samuel'],
  },
  {
    id: '1-kings',
    name: '1 Kings',
    testament: 'old',
    aliases: ['1kgs', '1kg', '1ki', '1k', 'first kings', 'i kings'],
  },
  {
    id: '2-kings',
    name: '2 Kings',
    testament: 'old',
    aliases: ['2kgs', '2kg', '2ki', '2k', 'second kings', 'ii kings'],
  },
  {
    id: '1-chronicles',
    name: '1 Chronicles',
    testament: 'old',
    aliases: ['1chr', '1ch', 'first chronicles', 'i chronicles'],
  },
  {
    id: '2-chronicles',
    name: '2 Chronicles',
    testament: 'old',
    aliases: ['2chr', '2ch', 'second chronicles', 'ii chronicles'],
  },
  { id: 'ezra', name: 'Ezra', testament: 'old', aliases: ['ezr', 'ez'] },
  { id: 'nehemiah', name: 'Nehemiah', testament: 'old', aliases: ['neh', 'ne'] },
  { id: 'esther', name: 'Esther', testament: 'old', aliases: ['esth', 'est', 'es'] },
  { id: 'job', name: 'Job', testament: 'old', aliases: ['jb'] },
  {
    id: 'psalms',
    name: 'Psalms',
    testament: 'old',
    aliases: ['psalm', 'psa', 'ps', 'pslm', 'psm'],
  },
  { id: 'proverbs', name: 'Proverbs', testament: 'old', aliases: ['prov', 'pro', 'pr', 'prv'] },
  {
    id: 'ecclesiastes',
    name: 'Ecclesiastes',
    testament: 'old',
    aliases: ['eccl', 'ecc', 'ec', 'qoheleth'],
  },
  {
    id: 'song-of-solomon',
    name: 'Song of Solomon',
    testament: 'old',
    aliases: ['song', 'sos', 'song of songs', 'canticles', 'ss'],
  },
  { id: 'isaiah', name: 'Isaiah', testament: 'old', aliases: ['isa', 'is'] },
  { id: 'jeremiah', name: 'Jeremiah', testament: 'old', aliases: ['jer', 'je', 'jr'] },
  { id: 'lamentations', name: 'Lamentations', testament: 'old', aliases: ['lam', 'la'] },
  { id: 'ezekiel', name: 'Ezekiel', testament: 'old', aliases: ['ezek', 'eze', 'ezk'] },
  { id: 'daniel', name: 'Daniel', testament: 'old', aliases: ['dan', 'da', 'dn'] },
  { id: 'hosea', name: 'Hosea', testament: 'old', aliases: ['hos', 'ho'] },
  { id: 'joel', name: 'Joel', testament: 'old', aliases: ['jol', 'jl'] },
  { id: 'amos', name: 'Amos', testament: 'old', aliases: ['amo', 'am'] },
  { id: 'obadiah', name: 'Obadiah', testament: 'old', aliases: ['obad', 'oba', 'ob'] },
  { id: 'jonah', name: 'Jonah', testament: 'old', aliases: ['jon', 'jnh'] },
  { id: 'micah', name: 'Micah', testament: 'old', aliases: ['mic', 'mi'] },
  { id: 'nahum', name: 'Nahum', testament: 'old', aliases: ['nah', 'na'] },
  { id: 'habakkuk', name: 'Habakkuk', testament: 'old', aliases: ['hab', 'hb'] },
  { id: 'zephaniah', name: 'Zephaniah', testament: 'old', aliases: ['zeph', 'zep', 'zp'] },
  { id: 'haggai', name: 'Haggai', testament: 'old', aliases: ['hag', 'hg'] },
  { id: 'zechariah', name: 'Zechariah', testament: 'old', aliases: ['zech', 'zec', 'zc'] },
  { id: 'malachi', name: 'Malachi', testament: 'old', aliases: ['mal', 'ml'] },
  { id: 'matthew', name: 'Matthew', testament: 'new', aliases: ['matt', 'mat', 'mt'] },
  { id: 'mark', name: 'Mark', testament: 'new', aliases: ['mrk', 'mar', 'mk'] },
  { id: 'luke', name: 'Luke', testament: 'new', aliases: ['luk', 'lk'] },
  { id: 'john', name: 'John', testament: 'new', aliases: ['jhn', 'joh', 'jn'] },
  { id: 'acts', name: 'Acts', testament: 'new', aliases: ['act', 'ac'] },
  { id: 'romans', name: 'Romans', testament: 'new', aliases: ['rom', 'ro', 'rm'] },
  {
    id: '1-corinthians',
    name: '1 Corinthians',
    testament: 'new',
    aliases: ['1cor', '1co', 'first corinthians', 'i corinthians'],
  },
  {
    id: '2-corinthians',
    name: '2 Corinthians',
    testament: 'new',
    aliases: ['2cor', '2co', 'second corinthians', 'ii corinthians'],
  },
  { id: 'galatians', name: 'Galatians', testament: 'new', aliases: ['gal', 'ga'] },
  { id: 'ephesians', name: 'Ephesians', testament: 'new', aliases: ['eph', 'ep'] },
  { id: 'philippians', name: 'Philippians', testament: 'new', aliases: ['phil', 'php', 'pp'] },
  { id: 'colossians', name: 'Colossians', testament: 'new', aliases: ['col', 'cl'] },
  {
    id: '1-thessalonians',
    name: '1 Thessalonians',
    testament: 'new',
    aliases: ['1thess', '1th', 'first thessalonians', 'i thessalonians'],
  },
  {
    id: '2-thessalonians',
    name: '2 Thessalonians',
    testament: 'new',
    aliases: ['2thess', '2th', 'second thessalonians', 'ii thessalonians'],
  },
  {
    id: '1-timothy',
    name: '1 Timothy',
    testament: 'new',
    aliases: ['1tim', '1ti', 'first timothy', 'i timothy'],
  },
  {
    id: '2-timothy',
    name: '2 Timothy',
    testament: 'new',
    aliases: ['2tim', '2ti', 'second timothy', 'ii timothy'],
  },
  { id: 'titus', name: 'Titus', testament: 'new', aliases: ['tit', 'ti'] },
  { id: 'philemon', name: 'Philemon', testament: 'new', aliases: ['phlm', 'phm', 'phile'] },
  { id: 'hebrews', name: 'Hebrews', testament: 'new', aliases: ['heb', 'hb'] },
  { id: 'james', name: 'James', testament: 'new', aliases: ['jas', 'jam', 'jm'] },
  {
    id: '1-peter',
    name: '1 Peter',
    testament: 'new',
    aliases: ['1pet', '1pe', '1pt', 'first peter', 'i peter'],
  },
  {
    id: '2-peter',
    name: '2 Peter',
    testament: 'new',
    aliases: ['2pet', '2pe', '2pt', 'second peter', 'ii peter'],
  },
  {
    id: '1-john',
    name: '1 John',
    testament: 'new',
    aliases: ['1jn', '1john', 'first john', 'i john'],
  },
  {
    id: '2-john',
    name: '2 John',
    testament: 'new',
    aliases: ['2jn', '2john', 'second john', 'ii john'],
  },
  {
    id: '3-john',
    name: '3 John',
    testament: 'new',
    aliases: ['3jn', '3john', 'third john', 'iii john'],
  },
  { id: 'jude', name: 'Jude', testament: 'new', aliases: ['jud', 'jd'] },
  {
    id: 'revelation',
    name: 'Revelation',
    testament: 'new',
    aliases: ['rev', 'revelations', 'apocalypse', 'rv'],
  },
];

export const BIBLE_BOOKS: BibleBook[] = SEED.map((b) => ({
  ...b,
  chapters: CHAPTER_VERSE_COUNTS[b.id]?.length ?? 0,
}));

export const BOOKS_BY_ID: Record<string, BibleBook> = Object.fromEntries(
  BIBLE_BOOKS.map((b) => [b.id, b]),
);

export function normalizeSearch(input: string): string {
  return input.toLowerCase().replace(/[.]/g, '').replace(/\s+/g, ' ').trim();
}

/** Compact form used for prefix matching ("1 samuel" -> "1samuel"). */
function compact(input: string): string {
  return normalizeSearch(input).replace(/\s+/g, '');
}

export function getChapterCount(bookId: string): number {
  return CHAPTER_VERSE_COUNTS[bookId]?.length ?? 0;
}

export function getVerseCount(bookId: string, chapter: number): number {
  const counts = CHAPTER_VERSE_COUNTS[bookId];
  if (!counts) return 0;
  return counts[chapter - 1] ?? 0;
}

/**
 * Quick search for the Bible book picker. Matches full name, alias, or the
 * first three letters of a book name as the operator types.
 */
export function searchBooks(query: string): BibleBook[] {
  const q = compact(query);
  if (!q) return BIBLE_BOOKS;
  const scored: { book: BibleBook; score: number; index: number }[] = [];
  BIBLE_BOOKS.forEach((book, index) => {
    const name = compact(book.name);
    const aliases = book.aliases.map(compact);
    const withoutNumber = name.replace(/^[1-3]/, '');
    const aliasesWithoutNumber = aliases.map((a) => a.replace(/^[1-3]/, ''));
    let score = -1;
    if (name === q || aliases.includes(q)) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (aliases.some((a) => a.startsWith(q))) score = 2;
    else if (withoutNumber !== name && withoutNumber.startsWith(q)) score = 3;
    else if (aliasesWithoutNumber.some((a) => a.startsWith(q))) score = 4;
    if (score >= 0) scored.push({ book, score, index });
  });
  return scored
    .sort(
      (a, b) => a.score - b.score || a.book.name.length - b.book.name.length || a.index - b.index,
    )
    .map((s) => s.book);
}

/** Resolve a book from a string such as "John", "1 Cor", "psa". */
export function resolveBook(input: string): BibleBook | null {
  const matches = searchBooks(input);
  if (matches.length === 0) return null;
  const q = compact(input);
  const exact = matches.find(
    (b) => compact(b.name) === q || b.aliases.some((a) => compact(a) === q),
  );
  return exact ?? matches[0];
}

export interface ParsedReference {
  bookId: string;
  bookName: string;
  chapter: number;
  verseStart: number | null;
  verseEnd: number | null;
  raw: string;
}

/**
 * Parse references like "John 3:16", "1 Cor 13:4-7", "Psalm 23", "Gen 1.1".
 */
export function parseReference(input: string): ParsedReference | null {
  const raw = input.trim();
  if (!raw) return null;
  const m = raw.match(
    /^((?:[1-3]|I{1,3}|First|Second|Third)\s*)?([A-Za-z][A-Za-z .]*?)\s*(\d+)?(?:\s*[:.]\s*(\d+)(?:\s*[-–—]\s*(\d+))?)?$/i,
  );
  if (!m) return null;
  const numberPrefix = m[1]?.trim() ?? '';
  const bookPart = `${numberPrefix ? `${numberPrefix} ` : ''}${m[2]}`.trim();
  const book = resolveBook(bookPart);
  if (!book) return null;
  // Guard against accidental prefix matches such as "Jo" matching Job when the
  // reference clearly names another book; resolveBook prefers exact matches.
  const chapter = m[3] ? Number(m[3]) : 1;
  if (chapter < 1 || chapter > book.chapters) return null;
  let verseStart: number | null = m[4] ? Number(m[4]) : null;
  let verseEnd: number | null = m[5] ? Number(m[5]) : null;
  const maxVerse = getVerseCount(book.id, chapter);
  if (verseStart !== null && (verseStart < 1 || verseStart > maxVerse)) return null;
  if (verseEnd !== null && (verseEnd < 1 || verseEnd > maxVerse)) return null;
  if (verseStart !== null && verseEnd !== null && verseEnd < verseStart) {
    [verseStart, verseEnd] = [verseEnd, verseStart];
  }
  if (verseStart !== null && verseEnd === null) {
    verseEnd = verseStart;
  }
  return {
    bookId: book.id,
    bookName: book.name,
    chapter,
    verseStart,
    verseEnd,
    raw,
  };
}

export function formatReference(
  bookId: string,
  chapter: number,
  verseStart?: number | null,
  verseEnd?: number | null,
): string {
  const book = BOOKS_BY_ID[bookId];
  const name = book?.name ?? bookId;
  const base = `${name} ${chapter}`;
  if (verseStart == null) return base;
  if (verseEnd != null && verseEnd !== verseStart) return `${base}:${verseStart}-${verseEnd}`;
  return `${base}:${verseStart}`;
}

/** Full display order list for OT and NT navigation. */
export function booksByTestament(testament: 'old' | 'new'): BibleBook[] {
  return BIBLE_BOOKS.filter((b) => b.testament === testament);
}

/**
 * Full book names used to detect references in free text. Matching is
 * case-sensitive so ordinary words ("is 5", "am 2") are not misread.
 */
const REF_NAMES: string[] = (() => {
  const names = new Set<string>();
  for (const book of BIBLE_BOOKS) {
    names.add(book.name);
    if (book.id === 'psalms') names.add('Psalm');
  }
  return [...names].sort((a, b) => b.length - a.length);
})();

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const REF_PATTERN = new RegExp(
  `\\b((?:[1-3]\\s)?(?:${REF_NAMES.map(escapeRegExp).join('|')}))\\s+(\\d{1,3})(?::(\\d{1,3})(?:\\s*[-–—]\\s*(\\d{1,3}))?)?\\b`,
  'g',
);

export interface ReferenceMatch {
  index: number;
  length: number;
  text: string;
  parsed: ParsedReference;
}

/**
 * Find Bible references embedded in free text (sermon notes, descriptions)
 * so they can be styled separately from surrounding copy.
 */
export function findScriptureReferences(text: string): ReferenceMatch[] {
  const results: ReferenceMatch[] = [];
  REF_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = REF_PATTERN.exec(text)) !== null) {
    const parsed = parseReference(match[0]);
    if (!parsed) continue;
    results.push({ index: match.index, length: match[0].length, text: match[0], parsed });
  }
  return results;
}
