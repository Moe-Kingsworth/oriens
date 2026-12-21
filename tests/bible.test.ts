import { describe, expect, it } from 'vitest';
import {
  BIBLE_BOOKS,
  booksByTestament,
  findScriptureReferences,
  formatReference,
  getChapterCount,
  getVerseCount,
  parseReference,
  resolveBook,
  searchBooks,
} from '../src/lib/bible/books';
import {
  getPassage,
  parseTranslationFile,
  parseTranslationJson,
  parseTranslationText,
  serializeTranslation,
  TranslationImportError,
} from '../src/lib/bible/translations';

describe('Bible books metadata', () => {
  it('contains all 66 books with correct testament split', () => {
    expect(BIBLE_BOOKS).toHaveLength(66);
    expect(booksByTestament('old')).toHaveLength(39);
    expect(booksByTestament('new')).toHaveLength(27);
  });

  it('has known chapter and verse counts', () => {
    expect(getChapterCount('genesis')).toBe(50);
    expect(getChapterCount('psalms')).toBe(150);
    expect(getChapterCount('revelation')).toBe(22);
    expect(getVerseCount('john', 3)).toBe(36);
    expect(getVerseCount('psalms', 119)).toBe(176);
    expect(getVerseCount('obadiah', 1)).toBe(21);
  });

  it('finds books by the first three letters', () => {
    expect(searchBooks('Gen')[0].id).toBe('genesis');
    expect(searchBooks('Joh').map((b) => b.id)).toEqual(['john', '1-john', '2-john', '3-john']);
    expect(searchBooks('Jon').map((b) => b.id)).toEqual(['jonah']);
    expect(searchBooks('Cor').map((b) => b.id)).toEqual(['1-corinthians', '2-corinthians']);
    expect(searchBooks('Rev')[0].id).toBe('revelation');
    expect(searchBooks('1 cor')[0].id).toBe('1-corinthians');
    expect(resolveBook('Psalm')?.id).toBe('psalms');
    expect(resolveBook('non-existent-book')).toBeNull();
  });

  it('parses single references, ranges and whole chapters', () => {
    expect(parseReference('John 3:16')).toMatchObject({
      bookId: 'john',
      chapter: 3,
      verseStart: 16,
      verseEnd: 16,
    });
    expect(parseReference('1 Cor 13:4-7')).toMatchObject({
      bookId: '1-corinthians',
      chapter: 13,
      verseStart: 4,
      verseEnd: 7,
    });
    expect(parseReference('Psalm 23')).toMatchObject({
      bookId: 'psalms',
      chapter: 23,
      verseStart: null,
      verseEnd: null,
    });
    expect(parseReference('John 3:99')).toBeNull();
    expect(parseReference('Genesis 51:1')).toBeNull();
    expect(parseReference('')).toBeNull();
  });

  it('formats references', () => {
    expect(formatReference('john', 3, 16, 16)).toBe('John 3:16');
    expect(formatReference('john', 3, 16, 18)).toBe('John 3:16-18');
    expect(formatReference('psalms', 23)).toBe('Psalms 23');
  });

  it('finds references embedded in free text', () => {
    const matches = findScriptureReferences('As it says in Genesis 1:1 and Romans 8:28-30.');
    expect(matches.map((m) => m.parsed.bookId)).toEqual(['genesis', 'romans']);
  });
});

const SAMPLE_TRANSLATION = {
  name: 'Sample Public Domain Version',
  abbreviation: 'SPDV',
  language: 'English',
  licence: 'Public Domain',
  sourceUrl: 'https://example.org/spdv',
  books: {
    John: {
      '3': [
        'Verse one text.',
        'Verse two text.',
        'For God so loved the world.',
        'Verse four text.',
      ],
    },
    Genesis: {
      '1': { '1': 'In the beginning.', '2': 'And the earth was empty.' },
    },
  },
};

describe('Bible translations', () => {
  it('validates and normalises a JSON translation', () => {
    const translation = parseTranslationJson(JSON.stringify(SAMPLE_TRANSLATION));
    expect(translation.meta.name).toBe('Sample Public Domain Version');
    expect(translation.meta.abbreviation).toBe('SPDV');
    expect(translation.meta.licence).toBe('Public Domain');
    expect(translation.meta.verseCount).toBe(6);
    expect(translation.books.john['3'][2]).toBe('For God so loved the world.');
    expect(translation.books.genesis['1']).toEqual([
      'In the beginning.',
      'And the earth was empty.',
    ]);
  });

  it('requires name, abbreviation and licence', () => {
    expect(() => parseTranslationJson('{"abbreviation":"X","licence":"PD","books":{}}')).toThrow(
      TranslationImportError,
    );
    expect(() => parseTranslationJson('{"name":"X","licence":"PD","books":{}}')).toThrow(
      /abbreviation/,
    );
    expect(() => parseTranslationJson('{"name":"X","abbreviation":"X","books":{}}')).toThrow(
      /licence/,
    );
  });

  it('rejects invalid JSON and empty translations', () => {
    expect(() => parseTranslationJson('not json')).toThrow(/valid JSON/);
    expect(() =>
      parseTranslationJson(JSON.stringify({ ...SAMPLE_TRANSLATION, books: { UnknownBook: {} } })),
    ).toThrow(/No recognised Bible books/);
  });

  it('parses the documented line-based text format', () => {
    const text = [
      '# Name: Text Translation',
      '# Abbreviation: TT',
      '# Language: English',
      '# Licence: CC0',
      '# Source: https://example.org/tt',
      '',
      'John 3:16 For God so loved the world.',
      'John 3:17 God sent not his Son.',
    ].join('\n');
    const translation = parseTranslationText(text);
    expect(translation.meta.abbreviation).toBe('TT');
    expect(translation.books.john['3'].slice(15)).toEqual([
      'For God so loved the world.',
      'God sent not his Son.',
    ]);
    const passage = getPassage(translation, 'john', 3, 16, 17);
    expect(passage?.reference).toBe('John 3:16-17');
    expect(passage?.verses).toEqual([
      { number: 16, text: 'For God so loved the world.' },
      { number: 17, text: 'God sent not his Son.' },
    ]);
  });

  it('auto-detects format from file name/content', () => {
    const fromJson = parseTranslationFile(JSON.stringify(SAMPLE_TRANSLATION), 'any.txt');
    expect(fromJson.meta.abbreviation).toBe('SPDV');
    const fromText = parseTranslationFile(
      '# Name: A\n# Abbreviation: A\n# Licence: PD\nJohn 3:16 Hello',
      'a.txt',
    );
    expect(fromText.meta.name).toBe('A');
  });

  it('retrieves passages for single verses, ranges and whole chapters', () => {
    const translation = parseTranslationJson(JSON.stringify(SAMPLE_TRANSLATION));
    const single = getPassage(translation, 'john', 3, 3, 3);
    expect(single).toMatchObject({ reference: 'John 3:3', text: 'For God so loved the world.' });
    expect(single?.verses).toEqual([{ number: 3, text: 'For God so loved the world.' }]);

    const range = getPassage(translation, 'john', 3, 3, 4);
    expect(range?.reference).toBe('John 3:3-4');
    expect(range?.verses).toHaveLength(2);

    const chapter = getPassage(translation, 'john', 3);
    expect(chapter?.reference).toBe('John 3');
    expect(chapter?.verses).toHaveLength(4);

    expect(getPassage(translation, 'matthew', 1, 1, 1)).toBeNull();
    expect(getPassage(null, 'john', 3)).toBeNull();
  });

  it('round-trips through serialise/parse', () => {
    const translation = parseTranslationJson(JSON.stringify(SAMPLE_TRANSLATION));
    const reparsed = parseTranslationJson(serializeTranslation(translation));
    expect(reparsed.meta.name).toBe(translation.meta.name);
    expect(reparsed.meta.verseCount).toBe(translation.meta.verseCount);
    expect(reparsed.books.john['3']).toEqual(translation.books.john['3']);
  });
});
