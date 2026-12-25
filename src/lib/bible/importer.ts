import type { BibleTranslation, TranslationMeta } from '../../types';
import { BIBLE_BOOKS, type BibleBook } from './books';
import {
  TranslationImportError,
  parseTranslationJson,
  parseTranslationText,
  validateTranslation,
} from './translations';
import { isSqliteBytes, readSqliteTables, type SqliteTable } from './sqlite';
import { resolveBookForReference } from './reference';

export type BibleImportFormat =
  'json' | 'text' | 'zefania' | 'osis' | 'opensong' | 'usfm' | 'usfx' | 'csv' | 'sqlite';

export interface ImportedTranslationResult {
  translation: BibleTranslation;
  format: BibleImportFormat;
  warnings: string[];
}

const OSIS_CODES: Record<string, string> = {
  Gen: 'genesis',
  Exod: 'exodus',
  Lev: 'leviticus',
  Num: 'numbers',
  Deut: 'deuteronomy',
  Josh: 'joshua',
  Judg: 'judges',
  Ruth: 'ruth',
  '1Sam': '1-samuel',
  '2Sam': '2-samuel',
  '1Kgs': '1-kings',
  '2Kgs': '2-kings',
  '1Chr': '1-chronicles',
  '2Chr': '2-chronicles',
  Ezra: 'ezra',
  Neh: 'nehemiah',
  Esth: 'esther',
  Job: 'job',
  Ps: 'psalms',
  PsA: 'psalms',
  Prov: 'proverbs',
  Eccl: 'ecclesiastes',
  Song: 'song-of-solomon',
  Isa: 'isaiah',
  Jer: 'jeremiah',
  Lam: 'lamentations',
  Ezek: 'ezekiel',
  Dan: 'daniel',
  Hos: 'hosea',
  Joel: 'joel',
  Amos: 'amos',
  Obad: 'obadiah',
  Jonah: 'jonah',
  Mic: 'micah',
  Nah: 'nahum',
  Hab: 'habakkuk',
  Zeph: 'zephaniah',
  Hag: 'haggai',
  Zech: 'zechariah',
  Mal: 'malachi',
  Matt: 'matthew',
  Mark: 'mark',
  Luke: 'luke',
  John: 'john',
  Acts: 'acts',
  Rom: 'romans',
  '1Cor': '1-corinthians',
  '2Cor': '2-corinthians',
  Gal: 'galatians',
  Eph: 'ephesians',
  Phil: 'philippians',
  Col: 'colossians',
  '1Thess': '1-thessalonians',
  '2Thess': '2-thessalonians',
  '1Tim': '1-timothy',
  '2Tim': '2-timothy',
  Titus: 'titus',
  Phlm: 'philemon',
  Heb: 'hebrews',
  Jas: 'james',
  '1Pet': '1-peter',
  '2Pet': '2-peter',
  '1John': '1-john',
  '2John': '2-john',
  '3John': '3-john',
  Jude: 'jude',
  Rev: 'revelation',
};

const OSIS_CODE_BY_BOOK_ID: Record<string, string> = Object.fromEntries(
  Object.entries(OSIS_CODES).map(([code, id]) => [id, code]),
);

function matchBookByIdentifier(identifier: string): BibleBook | null {
  const raw = String(identifier || '').trim();
  if (!raw) return null;
  // OSIS / USFM code such as "Gen", "1Sam", "John", "Ps.1".
  const compact = raw.replace(/[^A-Za-z0-9]/g, '');
  const codeHit = OSIS_CODES[compact] ?? OSIS_CODES[compact.replace(/^[0-9]/, (d) => d)];
  if (codeHit) {
    const book = BIBLE_BOOKS.find((b) => b.id === codeHit);
    if (book) return book;
  }
  // Numeric book number (1–66).
  if (/^\d+$/.test(raw)) {
    const index = Number(raw) - 1;
    if (index >= 0 && index < BIBLE_BOOKS.length) return BIBLE_BOOKS[index];
  }
  return resolveBookForReference(raw);
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_whole, code: string) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    });
}

function stripTags(value: string): string {
  return decodeXmlEntities(value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(attrString))) {
    const name = match[1].toLowerCase();
    attrs[name] = decodeXmlEntities(match[3] ?? match[4] ?? '');
  }
  return attrs;
}

/** Decode raw file bytes, respecting UTF-8/UTF-16 byte order marks. */
export function decodeImportBytes(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function detectFormat(text: string, filename: string): BibleImportFormat {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  const lowerName = filename.toLowerCase();
  if (trimmed.startsWith('{')) return 'json';
  if (/<osis\b|xmlns:osis|<osisText\b/i.test(trimmed)) return 'osis';
  if (/<bible\b[^>]*>[\s\S]*<b\s+[nc]=/i.test(trimmed) || /<opensong\b/i.test(trimmed)) {
    return 'opensong';
  }
  if (/<xmlbible\b|<biblebook\b/i.test(trimmed)) return 'zefania';
  if (/<usfx\b/i.test(trimmed)) return 'usfx';
  if (/^\\id\s/i.test(trimmed)) return 'usfm';
  if (lowerName.endsWith('.usfx') || lowerName.endsWith('.usfm') || lowerName.endsWith('.sfm')) {
    return /^\s*</.test(trimmed) ? 'usfx' : 'usfm';
  }
  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.toLowerCase() ?? '';
  if (firstLine.includes(',') && /book|chapter|verse|text|scripture/.test(firstLine)) {
    return 'csv';
  }
  // The file's own bytes decide the format before the extension is trusted:
  // XML that is none of the supported Bible formats is refused even if its
  // extension says .xml/.osis.
  if (trimmed.startsWith('<'))
    throw new TranslationImportError(
      'This XML file is not a Bible format ORIENS recognises (expected Zefania, OSIS, OpenSong or USFX).',
    );
  if (lowerName.endsWith('.csv')) return 'csv';
  if (lowerName.endsWith('.osis')) return 'osis';
  if (lowerName.endsWith('.xml')) return 'zefania';
  if (lowerName.endsWith('.json')) return 'json';
  return 'text';
}

function buildTranslation(
  books: Record<string, Record<string, string[]>>,
  meta: {
    name?: string;
    abbreviation?: string;
    language?: string;
    licence?: string;
    sourceUrl?: string;
  },
  fallback: { name: string; abbreviation: string },
  warnings: string[],
): BibleTranslation {
  const name = (meta.name || '').trim() || fallback.name;
  let abbreviation = (meta.abbreviation || '').trim();
  if (!abbreviation) {
    abbreviation = fallback.abbreviation;
    warnings.push(
      `No abbreviation was declared by the file; using "${abbreviation}". You can rename it after import.`,
    );
  }
  let licence = (meta.licence || '').trim();
  if (!licence) {
    licence = 'Not specified — verify your right to use this translation';
    warnings.push(
      'The file did not declare a licence. Confirm you are permitted to use this translation before projecting it.',
    );
  }
  const raw = validateTranslation({
    name,
    abbreviation,
    language: meta.language || 'Undetermined',
    licence,
    sourceUrl: meta.sourceUrl || '',
    books,
  });
  return raw;
}

function versesObjectToArray(
  objectForm: Record<string, Record<string, Record<string, string>>>,
): Record<string, Record<string, string[]>> {
  const books: Record<string, Record<string, string[]>> = {};
  for (const [bookId, chapters] of Object.entries(objectForm)) {
    const normalized: Record<string, string[]> = {};
    for (const [chapter, verses] of Object.entries(chapters)) {
      const maxVerse = Math.max(
        0,
        ...Object.keys(verses)
          .map(Number)
          .filter((n) => Number.isFinite(n) && n >= 1),
      );
      if (maxVerse === 0) continue;
      const list: string[] = Array.from({ length: maxVerse }, () => '');
      for (const [verse, text] of Object.entries(verses)) {
        const n = Number(verse);
        if (Number.isInteger(n) && n >= 1 && n <= maxVerse) list[n - 1] = text.trim();
      }
      if (list.some((entry) => entry)) normalized[chapter] = list;
    }
    if (Object.keys(normalized).length > 0) books[bookId] = normalized;
  }
  return books;
}

function parseZefaniaXml(
  text: string,
  _fallbackName: string,
): {
  books: Record<string, Record<string, string[]>>;
  meta: { name?: string; abbreviation?: string; language?: string; licence?: string };
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!/<(BIBLEBOOK|book|b)\b/i.test(text)) {
    throw new TranslationImportError(
      'No books were found in this XML file. Expected Zefania BIBLEBOOK elements.',
    );
  }
  const bibleTag = text.match(/<XMLBIBLE\b([^>]*)>/i) ?? text.match(/<bible\b([^>]*)>/i);
  const attrs = bibleTag ? parseAttributes(bibleTag[1] || '') : {};
  const titleMatch = text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const statusMatch = text.match(/<status\b[^>]*>([\s\S]*?)<\/status>/i);
  const name =
    attrs.translation ||
    attrs.biblename ||
    attrs.name ||
    (titleMatch ? stripTags(titleMatch[1]) : '');
  const abbreviation = attrs.bibleabbr || attrs.abbreviation || attrs.id || '';
  const language = attrs.language || attrs.lang || '';
  const licence = attrs.copyright || (statusMatch ? stripTags(statusMatch[1]) : '');

  const bookRegex = /<(BIBLEBOOK|book|b)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  let bookMatch: RegExpExecArray | null;
  let bookIndex = 1;
  let lastBook: BibleBook | null = null;
  let parsedBooks = 0;
  while ((bookMatch = bookRegex.exec(text))) {
    const bookAttrs = parseAttributes(bookMatch[2] || '');
    const identifier =
      bookAttrs.bname ||
      bookAttrs.name ||
      bookAttrs.n ||
      bookAttrs.bnumber ||
      bookAttrs.number ||
      bookAttrs.bno ||
      '';
    const book: BibleBook | null =
      (identifier ? matchBookByIdentifier(identifier) : null) ??
      (bookAttrs.bnumber ? matchBookByIdentifier(bookAttrs.bnumber) : null) ??
      lastBook ??
      BIBLE_BOOKS[bookIndex - 1] ??
      null;
    if (!book) {
      bookIndex += 1;
      continue;
    }
    lastBook = book;
    const bookXml = bookMatch[3] || '';
    const chapterRegex = /<(CHAPTER|chapter|c)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let chapterMatch: RegExpExecArray | null;
    let chapterIndex = 1;
    while ((chapterMatch = chapterRegex.exec(bookXml))) {
      const chapterAttrs = parseAttributes(chapterMatch[2] || '');
      const cRaw =
        chapterAttrs.cnumber || chapterAttrs.number || chapterAttrs.n || String(chapterIndex);
      const chapter = Number(String(cRaw).split('.').pop());
      if (!Number.isInteger(chapter) || chapter < 1) {
        chapterIndex += 1;
        continue;
      }
      const chapterXml = chapterMatch[3] || '';
      const verseRegex = /<(VERS|verse|v)\b([^>]*)>([\s\S]*?)(?:<\/\1>|(?=<(?:VERS|verse|v)\b))/gi;
      let verseMatch: RegExpExecArray | null;
      let verseIndex = 1;
      while ((verseMatch = verseRegex.exec(chapterXml))) {
        const verseAttrs = parseAttributes(verseMatch[2] || '');
        const vRaw = verseAttrs.vnumber || verseAttrs.number || verseAttrs.n || String(verseIndex);
        const verse = Number(String(vRaw).split('.').pop());
        const verseText = stripTags(verseMatch[3] || '');
        if (Number.isInteger(verse) && verse >= 1 && verseText) {
          const chapterMap = (objectForm[book.id] ??= {});
          const verseMap = (chapterMap[String(chapter)] ??= {});
          verseMap[String(verse)] = verseText;
        }
        verseIndex += 1;
      }
      chapterIndex += 1;
    }
    parsedBooks += 1;
    bookIndex += 1;
  }
  if (parsedBooks === 0) {
    throw new TranslationImportError(
      'No recognisable Bible books were found in the Zefania XML file.',
    );
  }
  return {
    books: versesObjectToArray(objectForm),
    meta: { name, abbreviation, language, licence },
    warnings,
  };
}

function sliceElements(xml: string, isStart: (tag: string, attrs: string) => boolean) {
  const slices: { bodyStart: number; attrs: Record<string, string> }[] = [];
  const regex = /<([a-zA-Z][\w:-]*)\b([^>]*?)(\/?)>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml))) {
    if (match[3] === '/') continue;
    if (!isStart(match[1].toLowerCase(), match[2] || '')) continue;
    slices.push({ bodyStart: regex.lastIndex, attrs: parseAttributes(match[2] || '') });
  }
  slices.forEach((slice, index) => {
    (slice as { end?: number }).end =
      index + 1 < slices.length ? slices[index + 1].bodyStart : xml.length;
  });
  return slices as { bodyStart: number; end: number; attrs: Record<string, string> }[];
}

function parseOsisXml(text: string, _fallbackName: string) {
  const warnings: string[] = [];
  const titleMatch = text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const name = titleMatch ? stripTags(titleMatch[1]) : '';
  const workMatch = text.match(/<work\b[^>]*>([\s\S]*?)<\/work>/i);
  const workInner = workMatch ? workMatch[1] : '';
  const workTitle = workInner.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const abbreviationMatch = text.match(/<identifier\b[^>]*type="OSIS"[^>]*>([^<]*)<\/identifier>/i);
  const meta = {
    name: name || (workTitle ? stripTags(workTitle[1]) : ''),
    abbreviation: abbreviationMatch ? stripTags(abbreviationMatch[1]) : '',
    language: '',
    licence: '',
  };
  const bookSlices = sliceElements(text, (tag, attrString) => {
    if (tag !== 'div') return false;
    const attrs = parseAttributes(attrString);
    if ((attrs.type || '').toLowerCase() === 'book') return true;
    return Boolean(attrs.osisid && matchBookByIdentifier(attrs.osisid));
  });
  if (bookSlices.length === 0) {
    throw new TranslationImportError('No book divisions were found in the OSIS XML file.');
  }
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  let bookIndex = 1;
  for (const bookSlice of bookSlices) {
    const bookXml = text.slice(bookSlice.bodyStart, bookSlice.end);
    const identifier = bookSlice.attrs.osisid || bookSlice.attrs.id || '';
    const bookMatch = matchBookByIdentifier(identifier);
    const book: BibleBook | undefined = bookMatch ?? BIBLE_BOOKS[bookIndex - 1];
    if (!book) {
      bookIndex += 1;
      continue;
    }
    // Chapters are <chapter> elements, possibly nested inside <div type="section">.
    const chapterSlices = sliceElements(bookXml, (tag) => tag === 'chapter');
    let chapterIndex = 1;
    for (const chapterSlice of chapterSlices) {
      const chapterXml = bookXml.slice(chapterSlice.bodyStart, chapterSlice.end);
      const osisId = chapterSlice.attrs.osisid || chapterSlice.attrs.n || '';
      const chapterNumberRaw = osisId ? osisId.split('.').pop() : '';
      const chapter = Number(chapterNumberRaw) || chapterIndex;
      const verseSlices = sliceElements(chapterXml, (tag) => tag === 'verse');
      let verseIndex = 1;
      for (const verseSlice of verseSlices) {
        const verseXml = chapterXml.slice(verseSlice.bodyStart, verseSlice.end);
        const verseOsis = verseSlice.attrs.osisid || verseSlice.attrs.n || '';
        const verseRaw = verseOsis ? verseOsis.split('.').pop() : '';
        const verse = Number(verseRaw) || verseIndex;
        const verseText = stripTags(verseXml);
        if (verseText) {
          const chapterMap = (objectForm[book.id] ??= {});
          const verseMap = (chapterMap[String(chapter)] ??= {});
          verseMap[String(verse)] = verseText;
        }
        verseIndex += 1;
      }
      chapterIndex += 1;
    }
    bookIndex += 1;
  }
  if (Object.keys(objectForm).length === 0) {
    throw new TranslationImportError('The OSIS file did not contain any recognisable verses.');
  }
  return { books: versesObjectToArray(objectForm), meta, warnings };
}

function parseOpenSongXml(text: string, _fallbackName: string) {
  const warnings: string[] = [];
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  const bookRegex = /<b\b([^>]*)>([\s\S]*?)<\/b>/gi;
  let bookMatch: RegExpExecArray | null;
  let bookIndex = 1;
  while ((bookMatch = bookRegex.exec(text))) {
    const attrs = parseAttributes(bookMatch[1] || '');
    const identifier = attrs.n || attrs.name || '';
    const book =
      matchBookByIdentifier(identifier) ??
      (bookIndex <= BIBLE_BOOKS.length ? BIBLE_BOOKS[bookIndex - 1] : null);
    if (!book) {
      bookIndex += 1;
      continue;
    }
    const body = bookMatch[2] || '';
    const chapterRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let chapterMatch: RegExpExecArray | null;
    let chapterIndex = 1;
    while ((chapterMatch = chapterRegex.exec(body))) {
      const chapterAttrs = parseAttributes(chapterMatch[1] || '');
      const chapter = Number(chapterAttrs.n) || chapterIndex;
      const chapterBody = chapterMatch[2] || '';
      const verseRegex = /<v\b([^>]*)>([\s\S]*?)<\/v>/gi;
      let verseMatch: RegExpExecArray | null;
      let verseIndex = 1;
      while ((verseMatch = verseRegex.exec(chapterBody))) {
        const verseAttrs = parseAttributes(verseMatch[1] || '');
        const verse = Number(verseAttrs.n) || verseIndex;
        const verseText = stripTags(verseMatch[2] || '');
        if (verseText) {
          const chapterMap = (objectForm[book.id] ??= {});
          const verseMap = (chapterMap[String(chapter)] ??= {});
          verseMap[String(verse)] = verseText;
        }
        verseIndex += 1;
      }
      chapterIndex += 1;
    }
    bookIndex += 1;
  }
  if (Object.keys(objectForm).length === 0) {
    throw new TranslationImportError(
      'No <b>/<c>/<v> verse elements were found in the OpenSong XML file.',
    );
  }
  const titleMatch = text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return {
    books: versesObjectToArray(objectForm),
    meta: {
      name: titleMatch ? stripTags(titleMatch[1]) : '',
      abbreviation: '',
      language: '',
      licence: '',
    },
    warnings,
  };
}

function stripUsfmMarkers(value: string): string {
  return value
    .replace(/\\f\b[\s\S]*?\\f\*/g, ' ')
    .replace(/\\x\b[\s\S]*?\\x\*/g, ' ')
    .replace(/\\w\s+([^|\\]*)(?:\|[^\\]*)?\\w\*/g, '$1')
    .replace(/\\\+?[a-z0-9]+\*?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseUsfmText(text: string, _filename: string) {
  const warnings: string[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  let currentBook: BibleBook | null = null;
  let currentChapter = '';
  let currentVerse = '';
  let bookIndex = 1;
  const appendVerse = (raw: string) => {
    const clean = stripUsfmMarkers(raw);
    if (!clean || !currentBook || !currentChapter || !currentVerse) return;
    const chapterMap = (objectForm[currentBook.id] ??= {});
    const verseMap = (chapterMap[currentChapter] ??= {});
    const existing = verseMap[currentVerse];
    verseMap[currentVerse] = existing ? `${existing} ${clean}` : clean;
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('\\id ')) {
      const code = (line.split(/\s+/)[1] || '').toUpperCase();
      currentBook = matchBookByIdentifier(code) ?? BIBLE_BOOKS[bookIndex - 1] ?? null;
      if (currentBook) bookIndex = BIBLE_BOOKS.indexOf(currentBook) + 2;
      currentChapter = '';
      currentVerse = '';
      continue;
    }
    if (line.startsWith('\\h ') || line.startsWith('\\toc2 ') || line.startsWith('\\toc1 ')) {
      if (!currentBook) {
        const heading = stripUsfmMarkers(line.replace(/^\\[a-z0-9]+\s+/, ''));
        const match = matchBookByIdentifier(heading) ?? BIBLE_BOOKS[bookIndex - 1];
        if (match) currentBook = match;
      }
      continue;
    }
    if (line.startsWith('\\c ')) {
      const chapter = (line.split(/\s+/)[1] || '1').replace(/[^\d]/g, '') || '1';
      currentChapter = chapter;
      currentVerse = '';
      continue;
    }
    if (line.startsWith('\\v ')) {
      const rest = line.slice(3);
      const parts = rest.split(/\s+/);
      currentVerse = String(parts[0] || '').replace(/[^\d]/g, '');
      appendVerse(parts.slice(1).join(' '));
      continue;
    }
    if (line.startsWith('\\')) {
      const rest = line.replace(/^\\\+?[a-z0-9]+\*?\s*/i, '');
      if (rest && !/^\\/.test(rest)) appendVerse(rest);
      continue;
    }
    appendVerse(line);
  }
  if (Object.keys(objectForm).length === 0) {
    throw new TranslationImportError(
      'No chapters or verses were found in the USFM file. Expected \\id, \\c and \\v markers.',
    );
  }
  const nameMatch = text.match(/\\h\s+([^\n]+)/);
  return {
    books: versesObjectToArray(objectForm),
    meta: {
      name: nameMatch ? stripUsfmMarkers(nameMatch[1]) : '',
      abbreviation: '',
      language: '',
      licence: '',
    },
    warnings,
  };
}

function parseUsfxXml(text: string) {
  const warnings: string[] = [];
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  const bookRegex = /<book\b([^>]*)>([\s\S]*?)<\/book>/gi;
  let bookMatch: RegExpExecArray | null;
  let bookIndex = 1;
  while ((bookMatch = bookRegex.exec(text))) {
    const attrs = parseAttributes(bookMatch[1] || '');
    const identifier = attrs.id || attrs.code || attrs.n || '';
    const book =
      matchBookByIdentifier(identifier) ??
      (bookIndex <= BIBLE_BOOKS.length ? BIBLE_BOOKS[bookIndex - 1] : null);
    if (!book) {
      bookIndex += 1;
      continue;
    }
    const body = bookMatch[2] || '';
    const chapterRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let chapterMatch: RegExpExecArray | null;
    let chapterIndex = 1;
    while ((chapterMatch = chapterRegex.exec(body))) {
      const chapterAttrs = parseAttributes(chapterMatch[1] || '');
      const chapter = Number(chapterAttrs.id || chapterAttrs.n) || chapterIndex;
      const chapterBody = chapterMatch[2] || '';
      const verseRegex = /<v\b([^>]*)>([\s\S]*?)<\/v>/gi;
      let verseMatch: RegExpExecArray | null;
      let verseIndex = 1;
      while ((verseMatch = verseRegex.exec(chapterBody))) {
        const verseAttrs = parseAttributes(verseMatch[1] || '');
        const verse = Number(verseAttrs.id || verseAttrs.n) || verseIndex;
        const verseText = stripTags(verseMatch[2] || '');
        if (verseText) {
          const chapterMap = (objectForm[book.id] ??= {});
          const verseMap = (chapterMap[String(chapter)] ??= {});
          verseMap[String(verse)] = verseText;
        }
        verseIndex += 1;
      }
      chapterIndex += 1;
    }
    bookIndex += 1;
  }
  if (Object.keys(objectForm).length === 0) {
    throw new TranslationImportError(
      'No <book>/<c>/<v> verse elements were found in the USFX XML file.',
    );
  }
  return {
    books: versesObjectToArray(objectForm),
    meta: { name: '', abbreviation: '', language: '', licence: '' },
    warnings,
  };
}

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const text = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function parseCsvBible(text: string) {
  const warnings: string[] = [];
  const rows = parseCsvRows(text);
  const header = (rows.shift() ?? []).map((cell) => cell.trim().toLowerCase());
  const columnOf = (...names: string[]) => header.findIndex((cell) => names.includes(cell));
  const bookCol = columnOf('book', 'bookname', 'book_name', 'b');
  const chapterCol = columnOf('chapter', 'ch', 'c');
  const verseCol = columnOf('verse', 'v', 'verse_number', 'versenumber');
  const textCol = columnOf('text', 'verse_text', 'scripture', 'content', 't');
  if (bookCol < 0 || chapterCol < 0 || verseCol < 0 || textCol < 0) {
    throw new TranslationImportError(
      'The CSV file needs a header row naming its book, chapter, verse and text columns.',
    );
  }
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  for (const cells of rows) {
    const bookName = String(cells[bookCol] ?? '').trim();
    const chapter = Number(String(cells[chapterCol] ?? '').trim());
    const verse = Number(String(cells[verseCol] ?? '').trim());
    const verseText = stripTags(String(cells[textCol] ?? '').trim());
    if (!bookName || !Number.isInteger(chapter) || !Number.isInteger(verse) || !verseText) continue;
    const book = matchBookByIdentifier(bookName);
    if (!book) continue;
    const chapterMap = (objectForm[book.id] ??= {});
    const verseMap = (chapterMap[String(chapter)] ??= {});
    verseMap[String(verse)] = verseText;
  }
  if (Object.keys(objectForm).length === 0) {
    throw new TranslationImportError(
      'No recognisable book, chapter and verse rows were found in the CSV file.',
    );
  }
  return {
    books: versesObjectToArray(objectForm),
    meta: { name: '', abbreviation: '', language: '', licence: '' },
    warnings,
  };
}

function parseSqliteBible(bytes: Uint8Array, _filename: string) {
  const warnings: string[] = [];
  let tables: SqliteTable[];
  try {
    tables = readSqliteTables(bytes);
  } catch (err) {
    throw new TranslationImportError(
      `That SQLite file could not be read: ${err instanceof Error ? err.message : 'unknown error'}`,
    );
  }
  const lower = (value: string) => value.toLowerCase();
  const bookColumns = ['book_name', 'bookname', 'book', 'book_number', 'booknumber', 'book_id'];
  const textColumns = ['text', 'scripture', 'verse_text', 'content'];
  const verseTable = tables.find((table) => {
    const cols = table.columns.map(lower);
    return (
      cols.includes('chapter') &&
      cols.includes('verse') &&
      cols.some((col) => bookColumns.includes(col)) &&
      cols.some((col) => textColumns.includes(col))
    );
  });
  if (!verseTable) {
    throw new TranslationImportError(
      'The SQLite file has no verse table: expected a table with book, chapter, verse and text columns.',
    );
  }
  const cols = verseTable.columns.map(lower);
  const bookCol = bookColumns.find((col) => cols.includes(col))!;
  const textCol = textColumns.find((col) => cols.includes(col))!;
  const bookNames = new Map<number, string>();
  for (const table of tables) {
    if (table === verseTable) continue;
    const tableCols = table.columns.map(lower);
    const numberCol = ['book_number', 'booknumber', 'number', 'id'].find((c) =>
      tableCols.includes(c),
    );
    const nameCol = ['book_name', 'bookname', 'name'].find((c) => tableCols.includes(c));
    if (!numberCol || !nameCol || tableCols.includes('verse')) continue;
    for (const row of table.rows) {
      const folded: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) folded[lower(key)] = value;
      const number = Number(folded[numberCol]);
      const name = String(folded[nameCol] ?? '').trim();
      if (Number.isFinite(number) && name) bookNames.set(number, name);
    }
  }
  const objectForm: Record<string, Record<string, Record<string, string>>> = {};
  for (const row of verseTable.rows) {
    const folded: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) folded[lower(key)] = value;
    const rawBook = String(folded[bookCol] ?? '').trim();
    let bookLabel = rawBook;
    if (/^\d+$/.test(rawBook)) {
      bookLabel = bookNames.get(Number(rawBook)) ?? rawBook;
    }
    const book = matchBookByIdentifier(bookLabel);
    if (!book) continue;
    const chapter = Number(String(folded.chapter ?? '').trim());
    const verse = Number(String(folded.verse ?? '').trim());
    const verseText = stripTags(String(folded[textCol] ?? '').trim());
    if (!Number.isInteger(chapter) || !Number.isInteger(verse) || !verseText) continue;
    const chapterMap = (objectForm[book.id] ??= {});
    const verseMap = (chapterMap[String(chapter)] ??= {});
    verseMap[String(verse)] = verseText;
  }
  if (Object.keys(objectForm).length === 0) {
    throw new TranslationImportError(
      'No recognisable book, chapter and verse rows were found in the SQLite Bible.',
    );
  }
  let name = '';
  for (const table of tables) {
    if (name) break;
    const tableCols = table.columns.map(lower);
    if (tableCols.includes('name') && !tableCols.includes('verse')) {
      const hit = table.rows
        .slice(0, 5)
        .map((row) => {
          const folded: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(row)) folded[lower(key)] = value;
          return String(folded.name ?? '').trim();
        })
        .find((value) => value.length > 1);
      if (hit) name = hit;
    }
  }
  return {
    books: versesObjectToArray(objectForm),
    meta: { name, abbreviation: '', language: '', licence: '' },
    warnings,
  };
}

function fallbackIdentity(filename: string): { name: string; abbreviation: string } {
  const base = filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const name = base ? `Imported Bible — ${base}` : 'Imported Bible';
  const rawAbbr = base
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  const abbreviation =
    rawAbbr.length >= 2 && rawAbbr.length <= 6
      ? rawAbbr
      : base
        ? base
            .replace(/[^A-Za-z0-9]/g, '')
            .slice(0, 6)
            .toUpperCase() || 'IMP'
        : 'IMP';
  return { name, abbreviation };
}

/**
 * Parse any supported Bible file. Format is detected from the file's own
 * contents first; the extension is only used as a fallback.
 */
export function parseTranslationImport(
  input: string | Uint8Array,
  filename = '',
): ImportedTranslationResult {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const fallback = fallbackIdentity(filename);

  // Binary formats are detected before text decoding.
  if (isSqliteBytes(bytes)) {
    const parsed = parseSqliteBible(bytes, filename);
    const translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format: 'sqlite', warnings: parsed.warnings };
  }

  const text = typeof input === 'string' ? input : decodeImportBytes(bytes);
  if (text.includes('\u0000')) {
    throw new TranslationImportError(
      'That file is not a supported Bible format. Supported imports are Zefania, OSIS, OpenSong and USFX XML, USFM, CSV, JSON and SQLite databases.',
    );
  }
  const format = detectFormat(text, filename);
  let translation: BibleTranslation;
  const warnings: string[] = [];

  if (format === 'json') {
    try {
      translation = parseTranslationJson(text.replace(/^\uFEFF/, ''));
    } catch (err) {
      if (err instanceof TranslationImportError) throw err;
      throw new TranslationImportError('Could not read the JSON Bible file.');
    }
    return { translation, format, warnings };
  }
  if (format === 'text') {
    translation = parseTranslationText(text);
    return { translation, format, warnings };
  }
  if (format === 'csv') {
    const parsed = parseCsvBible(text);
    translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format, warnings: parsed.warnings };
  }
  if (format === 'usfm') {
    const parsed = parseUsfmText(text, filename);
    translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format, warnings: parsed.warnings };
  }
  if (format === 'usfx') {
    const parsed = parseUsfxXml(text);
    translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format, warnings: parsed.warnings };
  }
  if (format === 'osis') {
    const parsed = parseOsisXml(text, filename);
    translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format, warnings: parsed.warnings };
  }
  if (format === 'opensong') {
    const parsed = parseOpenSongXml(text, filename);
    translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format, warnings: parsed.warnings };
  }
  if (format === 'zefania') {
    const parsed = parseZefaniaXml(text, filename);
    translation = buildTranslation(parsed.books, parsed.meta, fallback, parsed.warnings);
    return { translation, format, warnings: parsed.warnings };
  }
  throw new TranslationImportError('Unsupported Bible import format.');
}

/** Human-readable format label for toasts. */
export function importFormatLabel(format: BibleImportFormat): string {
  switch (format) {
    case 'zefania':
      return 'Zefania XML';
    case 'osis':
      return 'OSIS XML';
    case 'opensong':
      return 'OpenSong XML';
    case 'usfm':
      return 'USFM';
    case 'usfx':
      return 'USFX';
    case 'csv':
      return 'CSV';
    case 'json':
      return 'JSON';
    case 'sqlite':
      return 'SQLite database';
    default:
      return 'Text';
  }
}

function compareToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export interface DuplicateCheck {
  duplicate: boolean;
  existingId?: string;
  existingName?: string;
  reason?: string;
}

/**
 * Detect an existing translation with the same identity. Imports never
 * silently replace an existing translation; a duplicate is refused with a
 * clear reason instead.
 */
export function findDuplicateTranslation(
  candidate: Pick<BibleTranslation, 'meta'> & {
    meta: Pick<TranslationMeta, 'name' | 'abbreviation'>;
  },
  existing: TranslationMeta[],
): DuplicateCheck {
  const abbr = compareToken(candidate.meta.abbreviation);
  const name = compareToken(candidate.meta.name);
  for (const meta of existing) {
    const sameAbbr = abbr && compareToken(meta.abbreviation) === abbr;
    const sameName = name && compareToken(meta.name) === name;
    if (sameAbbr || sameName) {
      return {
        duplicate: true,
        existingId: meta.id,
        existingName: `${meta.name} (${meta.abbreviation})`,
        reason: `A translation named "${meta.name}" (${meta.abbreviation}) is already installed. Remove it first or rename this file's translation metadata; ORIENS never replaces an existing translation automatically.`,
      };
    }
  }
  return { duplicate: false };
}

/** Exposed for tests and diagnostics. */
export const BIBLE_IMPORT_FORMATS = [
  'Zefania XML',
  'OSIS XML',
  'OpenSong XML',
  'USFM',
  'USFX',
  'CSV',
  'JSON',
  'SQLite database',
] as const;

export { OSIS_CODE_BY_BOOK_ID };
