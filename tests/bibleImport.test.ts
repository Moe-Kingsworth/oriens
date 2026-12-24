import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  findDuplicateTranslation,
  importFormatLabel,
  parseTranslationImport,
} from '../src/lib/bible/importer';
import { BIBLE_IMPORT_FORMATS } from '../src/lib/bible/importer';
import { getVerse } from '../src/lib/bible/translations';

const ZEFANIA = `<?xml version="1.0" encoding="UTF-8"?>
<XMLBIBLE translation="Zefania Test Version" bibleabbr="ZTV" language="English" copyright="Public Domain">
  <TITLE>Zefania Test Version</TITLE>
  <BIBLEBOOK bnumber="43" bname="John" sname="John">
    <CHAPTER cnumber="3">
      <VERS vnumber="16">For God so loved the world.</VERS>
      <VERS vnumber="17">Verse seventeen text.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
</XMLBIBLE>`;

const OSIS = `<?xml version="1.0" encoding="UTF-8"?>
<osis xmlns:osis="http://www.bibletechnologies.net/2003/OSIS/namespace">
  <osisText osisIDWork="OSISTest">
    <work><title>OSIS Test Version</title></work>
    <header/>
    <div type="book" osisID="Gen">
      <chapter osisID="Gen.1">
        <verse osisID="Gen.1.1">In the beginning God created.</verse>
      </chapter>
    </div>
    <div type="book" osisID="John">
      <div type="section">
        <chapter osisID="John.3">
          <verse osisID="John.3.16">For God so loved the world in OSIS.</verse>
        </chapter>
      </div>
    </div>
  </osisText>
</osis>`;

const OPENSONG = `<?xml version="1.0" encoding="UTF-8"?>
<bible>
  <b n="John">
    <c n="3">
      <v n="16">For God so loved the world in OpenSong.</v>
    </c>
  </b>
</bible>`;

const USFM = `\\id JHN
\\h John
\\c 3
\\v 16 For God so loved the world in USFM.
\\v 17 And verse seventeen continues
\\w with a word\\w* and inline marks.
`;

const USFX = `<?xml version="1.0" encoding="UTF-8"?>
<usfx>
  <book id="JHN">
    <c id="3">
      <v id="16">For God so loved the world in USFX.</v>
    </c>
  </book>
</usfx>`;

const CSV = `book,chapter,verse,text
John,3,16,"For God so loved the world, in CSV."
John,3,17,Verse seventeen in CSV.`;

describe('Bible translation importer', () => {
  it('lists exactly the supported formats', () => {
    expect(BIBLE_IMPORT_FORMATS).toEqual(
      expect.arrayContaining([
        'Zefania XML',
        'OSIS XML',
        'OpenSong XML',
        'USFM',
        'USFX',
        'CSV',
        'JSON',
        'SQLite database',
      ]),
    );
    expect(importFormatLabel('zefania')).toBe('Zefania XML');
    expect(importFormatLabel('sqlite')).toBe('SQLite database');
  });

  it('imports Zefania XML with identity and licence metadata', () => {
    const result = parseTranslationImport(ZEFANIA, 'zefania.xml');
    expect(result.format).toBe('zefania');
    expect(result.translation.meta.name).toBe('Zefania Test Version');
    expect(result.translation.meta.abbreviation).toBe('ZTV');
    expect(result.translation.meta.licence).toBe('Public Domain');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe('For God so loved the world.');
    expect(getVerse(result.translation, 'john', 3, 17)).toBe('Verse seventeen text.');
  });

  it('imports OSIS XML including sectioned books', () => {
    const result = parseTranslationImport(OSIS, 'osis.xml');
    expect(result.format).toBe('osis');
    expect(result.translation.meta.name).toBe('OSIS Test Version');
    expect(getVerse(result.translation, 'genesis', 1, 1)).toBe('In the beginning God created.');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe('For God so loved the world in OSIS.');
  });

  it('imports OpenSong XML', () => {
    const result = parseTranslationImport(OPENSONG, 'opensong.xml');
    expect(result.format).toBe('opensong');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe(
      'For God so loved the world in OpenSong.',
    );
  });

  it('imports USFM with inline markers stripped', () => {
    const result = parseTranslationImport(USFM, 'bible.usfm');
    expect(result.format).toBe('usfm');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe('For God so loved the world in USFM.');
    expect(getVerse(result.translation, 'john', 3, 17)).toContain('with a word');
  });

  it('imports USFX XML', () => {
    const result = parseTranslationImport(USFX, 'bible.usfx');
    expect(result.format).toBe('usfx');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe('For God so loved the world in USFX.');
  });

  it('imports CSV and handles quoted commas', () => {
    const result = parseTranslationImport(CSV, 'bible.csv');
    expect(result.format).toBe('csv');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe('For God so loved the world, in CSV.');
    expect(getVerse(result.translation, 'john', 3, 17)).toBe('Verse seventeen in CSV.');
  });

  it('imports JSON and line-based text through the same entry point', () => {
    const json = JSON.stringify({
      name: 'JSON Test',
      abbreviation: 'JSN',
      language: 'English',
      licence: 'Public Domain',
      books: { John: { '3': ['JSON verse.'] } },
    });
    expect(parseTranslationImport(json, 'bible.json').format).toBe('json');
    expect(getVerse(parseTranslationImport(json, 'bible.json').translation, 'john', 3, 1)).toBe(
      'JSON verse.',
    );

    const text = [
      '# Name: Text Test',
      '# Abbreviation: TXT',
      '# Licence: Public Domain',
      'John 3:16 Text verse.',
    ].join('\n');
    expect(parseTranslationImport(text, 'bible.txt').format).toBe('text');
  });

  it('reports clear errors for unsupported or malformed files', () => {
    expect(() => parseTranslationImport('not a bible at all', 'notes.txt')).toThrow(
      /No verses were found/,
    );
    expect(() => parseTranslationImport('<html><body>Hello</body></html>', 'page.xml')).toThrow(
      /not a Bible format/,
    );
    expect(() =>
      parseTranslationImport(
        '<xmlbible><BIBLEBOOK bname="John"><CHAPTER></CHAPTER></BIBLEBOOK></xmlbible>',
        'bad.xml',
      ),
    ).toThrow(/No recognised Bible books|No recognisable Bible books/);
    expect(() => parseTranslationImport('book,chapter\nJohn,3', 'bad.csv')).toThrow(/header row/);
  });

  it('imports SQLite Bible databases (verse tables with a book-name table)', () => {
    const bytes = new Uint8Array(
      readFileSync(path.resolve(process.cwd(), 'tests/fixtures/sample-bible.sqlite')),
    );
    const result = parseTranslationImport(bytes, 'sample-bible.sqlite');
    expect(result.format).toBe('sqlite');
    expect(getVerse(result.translation, 'john', 3, 16)).toBe(
      'For God so loved the world, that he gave his only begotten Son.',
    );
    expect(getVerse(result.translation, 'psalms', 23, 1)).toBe(
      'The LORD is my shepherd; I shall not want.',
    );
  });

  it('reports clear errors for a SQLite file without a verse table', () => {
    const bytes = new Uint8Array(
      readFileSync(path.resolve(process.cwd(), 'tests/fixtures/sample-not-bible.sqlite')),
    );
    expect(() => parseTranslationImport(bytes, 'sample-not-bible.sqlite')).toThrow(
      /verse table|SQLite/i,
    );
  });

  it('imports USFM/USFX by extension even when content has no \\id marker', () => {
    const usfx = '<usfx><book id="JHN"><c id="3"><v id="16">Verse text.</v></c></book></usfx>';
    expect(parseTranslationImport(usfx, 'bible.usfx').format).toBe('usfx');
    const usfm = '\\id JHN\n\\c 3\n\\v 16 Verse text.\n';
    expect(parseTranslationImport(usfm, 'bible.usfm').format).toBe('usfm');
  });

  it('warns when a file does not declare a licence instead of inventing one', () => {
    const result = parseTranslationImport(OPENSONG, 'opensong.xml');
    expect(result.translation.meta.licence).toMatch(/Not specified/);
    expect(result.warnings.some((w) => /licence/i.test(w))).toBe(true);
  });

  it('detects duplicate translations without replacing existing ones', () => {
    const existing = [
      {
        id: 'kjv',
        name: 'King James Version',
        abbreviation: 'KJV',
        language: 'English',
        licence: 'Public Domain',
        sourceUrl: '',
        verseCount: 31102,
        importedAt: '',
        availability: 'bundled' as const,
      },
      {
        id: 'tr_custom',
        name: 'Custom Bible',
        abbreviation: 'CB',
        language: 'English',
        licence: 'Used by permission',
        sourceUrl: '',
        verseCount: 100,
        importedAt: '',
        availability: 'imported' as const,
      },
    ];
    const duplicated = parseTranslationImport(
      ZEFANIA.replace('Zefania Test Version', 'Custom Bible').replace('ZTV', 'CB'),
      'dup.xml',
    );
    const check = findDuplicateTranslation(duplicated.translation, existing);
    expect(check.duplicate).toBe(true);
    expect(check.existingId).toBe('tr_custom');
    expect(check.reason).toMatch(/never replaces/);

    const unique = findDuplicateTranslation(duplicated.translation, existing.slice(0, 1));
    expect(unique.duplicate).toBe(false);
  });
});
