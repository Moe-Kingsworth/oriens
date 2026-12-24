import { describe, expect, it } from 'vitest';
import {
  formatVerseReferenceLabel,
  parseAndResolveReference,
  parseBibleReference,
  resolveReferenceInTranslation,
} from '../src/lib/bible/reference';
import { parseTranslationJson } from '../src/lib/bible/translations';
import { biblePassageToSlides } from '../src/lib/slides/generate';

const kjvLike = parseTranslationJson(
  JSON.stringify({
    name: 'Test Version',
    abbreviation: 'TST',
    language: 'English',
    licence: 'Public Domain',
    books: {
      John: {
        '3': [
          'Verse 1',
          'Verse 2',
          'Verse 3',
          'Verse 4',
          'Verse 5',
          'Verse 6',
          'Verse 7',
          'Verse 8',
          'Verse 9',
          'Verse 10',
          'Verse 11',
          'Verse 12',
          'Verse 13',
          'Verse 14',
          'Verse 15',
          'For God so loved the world.',
          'Verse 17',
          'Verse 18',
          'Verse 19',
          'Verse 20',
          'Verse 21',
        ],
        '4': ['Chapter four verse one', 'Chapter four verse two'],
      },
      Genesis: { '1': ['In the beginning.'] },
    },
  }),
);

describe('Bible reference parser', () => {
  it('parses whole chapters, single verses and verse ranges', () => {
    expect(parseBibleReference('John 3')).toMatchObject({
      bookId: 'john',
      spans: [{ chapterStart: 3, verseStart: null, chapterEnd: 3, verseEnd: null }],
    });
    expect(parseBibleReference('John 3:16')).toMatchObject({
      bookId: 'john',
      spans: [{ chapterStart: 3, verseStart: 16, chapterEnd: 3, verseEnd: 16 }],
      display: 'John 3:16',
    });
    expect(parseBibleReference('John 3:16-21')).toMatchObject({
      spans: [{ chapterStart: 3, verseStart: 16, chapterEnd: 3, verseEnd: 21 }],
      display: 'John 3:16-21',
    });
  });

  it('parses chapter ranges, verse lists and mixed lists/ranges', () => {
    expect(parseBibleReference('John 3-4')).toMatchObject({
      spans: [{ chapterStart: 3, verseStart: null, chapterEnd: 4, verseEnd: null }],
      display: 'John 3-4',
    });
    expect(parseBibleReference('John 3:16,18,20')).toMatchObject({
      spans: [
        { chapterStart: 3, verseStart: 16, chapterEnd: 3, verseEnd: 16 },
        { chapterStart: 3, verseStart: 18, chapterEnd: 3, verseEnd: 18 },
        { chapterStart: 3, verseStart: 20, chapterEnd: 3, verseEnd: 20 },
      ],
      display: 'John 3:16,18,20',
    });
    expect(parseBibleReference('John 3:16-4:2')).toMatchObject({
      isCrossChapter: true,
      spans: [{ chapterStart: 3, verseStart: 16, chapterEnd: 4, verseEnd: 2 }],
      display: 'John 3:16-4:2',
    });
    expect(parseBibleReference('John 3 16')).toMatchObject({
      display: 'John 3:16',
    });
    expect(parseBibleReference('John 3:16-18,21')).toMatchObject({
      spans: [
        { chapterStart: 3, verseStart: 16, chapterEnd: 3, verseEnd: 18 },
        { chapterStart: 3, verseStart: 21, chapterEnd: 3, verseEnd: 21 },
      ],
      display: 'John 3:16-18,21',
    });
  });

  it('accepts abbreviations, numbered books, spacing and separators', () => {
    expect(parseBibleReference('1 Cor 13:4-7')).toMatchObject({
      bookId: '1-corinthians',
      display: '1 Corinthians 13:4-7',
    });
    expect(parseBibleReference('  2   sam  5:1 ')).toMatchObject({ bookId: '2-samuel' });
    expect(parseBibleReference('Gen 1.1')).toMatchObject({
      bookId: 'genesis',
      display: 'Genesis 1:1',
    });
    expect(parseBibleReference('Song of Solomon 2:1')).toMatchObject({
      bookId: 'song-of-solomon',
    });
    expect(parseBibleReference('First John 4:8')).toMatchObject({ bookId: '1-john' });
  });

  it('rejects invalid references', () => {
    expect(parseBibleReference('')).toBeNull();
    expect(parseBibleReference('John')).toBeNull();
    expect(parseBibleReference('Zebra 3:16')).toBeNull();
    expect(parseBibleReference('Genesis 51:1')).toBeNull();
    expect(parseBibleReference('John 3:99')).toBeNull();
    expect(parseBibleReference('John 3:20-16')).toBeNull();
    expect(parseBibleReference('John 3:16-4:99')).toBeNull();
  });

  it('validates against the translation contents rather than KJV limits', () => {
    const extended = parseTranslationJson(
      JSON.stringify({
        name: 'Extended Version',
        abbreviation: 'EXT',
        language: 'English',
        licence: 'Public Domain',
        books: {
          John: {
            '3': [
              'One',
              'Two',
              'Three',
              'Four',
              'Five',
              'Six',
              'Seven',
              'Eight',
              'Nine',
              'Ten',
              'Eleven',
              'Twelve',
              'Thirteen',
              'Fourteen',
              'Fifteen',
              'Sixteen',
              'Seventeen',
              'Eighteen',
              'Nineteen',
              'Twenty',
              'Twenty one',
              'Twenty two',
              'Twenty three',
              'Twenty four',
              'Twenty five',
            ],
          },
        },
      }),
    );
    // A verse beyond the KJV John 3 limit exists in this translation.
    const result = parseAndResolveReference('John 3:25', extended);
    expect(result.error).toBeNull();
    expect(result.resolved?.verses).toEqual([
      { bookId: 'john', chapter: 3, number: 25, text: 'Twenty five' },
    ]);
    // The same reference is reported unavailable in a translation that lacks it.
    const missing = parseAndResolveReference('John 3:25', kjvLike);
    expect(missing.resolved?.error?.code).toBe('verse-unavailable');
    expect(missing.resolved?.verses).toEqual([]);
  });

  it('resolves single verses, ranges, lists and cross-chapter ranges in order', () => {
    const single = resolveReferenceInTranslation(parseBibleReference('John 3:16')!, kjvLike);
    expect(single.verses).toEqual([
      { bookId: 'john', chapter: 3, number: 16, text: 'For God so loved the world.' },
    ]);

    const range = resolveReferenceInTranslation(parseBibleReference('Genesis 1:6')!, kjvLike);
    // A verse that does not exist is reported missing, never substituted.
    expect(range.ok).toBe(false);
    expect(range.error?.code).toBe('verse-unavailable');

    const list = resolveReferenceInTranslation(
      parseBibleReference('Genesis 1:1,John 3:16')!,
      kjvLike,
    );
    expect(list.ok).toBe(true);
    expect(list.verses.map((v) => `${v.bookId}:${v.chapter}:${v.number}`)).toEqual([
      'genesis:1:1',
      'john:3:16',
    ]);

    const listSameBook = resolveReferenceInTranslation(
      parseBibleReference('John 3:16,18,20')!,
      kjvLike,
    );
    expect(listSameBook.verses.map((v) => v.number)).toEqual([16, 18, 20]);

    const cross = resolveReferenceInTranslation(parseBibleReference('John 3:20-4:2')!, kjvLike);
    expect(cross.verses.map((v) => `${v.chapter}:${v.number}`)).toEqual([
      '3:20',
      '3:21',
      '4:1',
      '4:2',
    ]);
    expect(cross.verses[0].text).toBe('Verse 20');
    expect(cross.verses[2].text).toBe('Chapter four verse one');
  });

  it('reports a missing chapter without substituting content', () => {
    const result = parseAndResolveReference('John 5:1', kjvLike);
    expect(result.error).toMatch(/John 5/);
    expect(result.resolved?.error?.code).toBe('verse-unavailable');
  });

  it('formats verse reference labels for runs, lists and cross-chapter passages', () => {
    expect(
      formatVerseReferenceLabel('john', [
        { chapter: 3, verse: 16 },
        { chapter: 3, verse: 17 },
        { chapter: 3, verse: 18 },
      ]),
    ).toBe('John 3:16-18');
    expect(
      formatVerseReferenceLabel('john', [
        { chapter: 3, verse: 16 },
        { chapter: 3, verse: 18 },
      ]),
    ).toBe('John 3:16,18');
    expect(
      formatVerseReferenceLabel('john', [
        { chapter: 3, verse: 36 },
        { chapter: 4, verse: 1 },
      ]),
    ).toBe('John 3:36-4:1');
  });
});

describe('Bible pagination and slide metadata', () => {
  const verses = [
    { number: 16, text: 'For God so loved the world.' },
    { number: 17, text: 'Verse 17' },
    { number: 18, text: 'Verse 18' },
    { number: 19, text: 'Verse 19' },
  ];

  it('renders one or two verses per page with a two-line maximum', () => {
    const oneLine = biblePassageToSlides(
      {
        bookId: 'john',
        chapter: 3,
        reference: 'John 3:16-19',
        verses,
        linesPerPage: 1,
        translationLabel: 'TST · Test Version',
      },
      {},
    );
    expect(oneLine).toHaveLength(4);
    expect(oneLine[0].bible?.startVerse).toBe(16);
    expect(oneLine[0].bible?.verseCount).toBe(1);

    const twoLines = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: 'John 3:16-19',
      verses,
      linesPerPage: 2,
      translationLabel: 'TST · Test Version',
      translationId: 'tst',
      translationAbbreviation: 'TST',
      translationName: 'Test Version',
    });
    expect(twoLines).toHaveLength(2);
    expect(twoLines[0].reference).toBe('John 3:16-17');
    expect(twoLines[1].reference).toBe('John 3:18-19');
    expect(twoLines[0].bible).toMatchObject({
      startVerse: 16,
      verseCount: 2,
      rawText: 'For God so loved the world. Verse 17',
      renderedText: 'For God so loved the world. Verse 17',
      translationId: 'tst',
      translationAbbreviation: 'TST',
      translationName: 'Test Version',
    });

    const clamped = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: 'John 3:16-19',
      verses,
      linesPerPage: 5,
    });
    // Maximum two lines per page.
    expect(clamped).toHaveLength(2);
  });

  it('handles cross-chapter pages and preserves verse ranges', () => {
    const cross = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: 'John 3:20-4:2',
      verses: [
        { number: 20, text: 'Twenty' },
        { number: 21, text: 'Twenty one' },
      ],
      verseChapters: [3, 3],
      linesPerPage: 2,
    });
    expect(cross[0].reference).toBe('John 3:20-21');
  });

  it('matches dual translation verses by reference and reports missing verses', () => {
    const slides = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: 'John 3:16-17',
      verses: [
        { number: 16, text: 'Primary 16' },
        { number: 17, text: 'Primary 17' },
      ],
      linesPerPage: 2,
      translationLabel: 'TST · Test Version',
      translationId: 'tst',
      translationAbbreviation: 'TST',
      translationName: 'Test Version',
      dual: {
        translationId: 'sec',
        translationAbbreviation: 'SEC',
        translationName: 'Secondary Version',
        translationLabel: 'SEC · Secondary Version',
        verses: [{ chapter: 3, number: 17, text: 'Secondary 17' }],
        missing: [{ chapter: 3, verse: 16 }],
      },
    });
    expect(slides).toHaveLength(1);
    const dual = slides[0].bible?.dual;
    expect(dual?.translationId).toBe('sec');
    expect(dual?.translationAbbreviation).toBe('SEC');
    expect(dual?.verses).toEqual([{ chapter: 3, verse: 17, text: 'Secondary 17' }]);
    expect(dual?.missing).toEqual([{ chapter: 3, verse: 16 }]);
    expect(dual?.notice).toMatch(/not available in SEC/);
  });

  it('never substitutes an unrelated secondary verse when a verse is missing', () => {
    const slides = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: 'John 3:16',
      verses: [{ number: 16, text: 'Primary 16' }],
      linesPerPage: 1,
      dual: {
        translationId: 'sec',
        translationAbbreviation: 'SEC',
        translationName: 'Secondary Version',
        translationLabel: 'SEC · Secondary Version',
        verses: [],
        missing: [{ chapter: 3, verse: 16 }],
      },
    });
    const dual = slides[0].bible?.dual;
    expect(dual?.verses).toEqual([]);
    expect(dual?.missing).toEqual([{ chapter: 3, verse: 16 }]);
    expect(dual?.notice).toBeTruthy();
  });
});

describe('Bible reference parser edge cases', () => {
  it('parses whole chapters and ranges within one chapter without verses', () => {
    expect(parseBibleReference('Psalm 23')?.display).toBe('Psalms 23');
    expect(parseBibleReference('John 3-4')?.display).toBe('John 3-4');
    // Whole-chapter span covered by a same-chapter range.
    expect(parseBibleReference('John 3:1-3')?.spans[0]).toMatchObject({
      chapterStart: 3,
      verseStart: 1,
      chapterEnd: 3,
      verseEnd: 3,
    });
  });

  it('handles dot verse separators and unicode dashes', () => {
    expect(parseBibleReference('John 3.16')?.display).toBe('John 3:16');
    expect(parseBibleReference('John 3:16–18')?.display).toBe('John 3:16-18');
    expect(parseBibleReference('Genesis 1:1—3')?.display).toBe('Genesis 1:1-3');
  });

  it('handles spaced chapter and verse, and mixed list-range references', () => {
    expect(parseBibleReference('John 3 16')?.display).toBe('John 3:16');
    expect(parseBibleReference('John 3 16-18')?.display).toBe('John 3:16-18');
    expect(parseBibleReference('John 3:16-18,21')?.isList).toBe(true);
    expect(parseBibleReference('John 3:16,18-20')?.spans).toHaveLength(2);
  });

  it('rejects a reversed range and a cross-chapter range through a nonexistent chapter', () => {
    expect(parseBibleReference('John 3:21-16')).toBeNull();
    expect(parseBibleReference('John 3:16-99:2')).toBeNull();
  });

  it('resolves a whole chapter from translation contents (including omitted verses)', () => {
    const sparse = parseTranslationJson(
      JSON.stringify({
        name: 'Sparse',
        abbreviation: 'SPR',
        language: 'English',
        licence: 'Public Domain',
        books: { John: { '3': ['', 'Second only.', ''] } },
      }),
    );
    const result = resolveReferenceInTranslation(parseBibleReference('John 3')!, sparse);
    expect(result.ok).toBe(true);
    expect(result.verses.map((v) => v.number)).toEqual([2]);
  });
});
