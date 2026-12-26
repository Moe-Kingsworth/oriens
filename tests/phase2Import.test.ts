import { describe, expect, it } from 'vitest';
import {
  buildImportedRecord,
  parseImport,
  parseNotesImport,
  parsePrayersImport,
  parseAnnouncementsImport,
  parseHymnsImport,
  parseChoirImport,
  readImportFile,
  validateImportDraft,
  type ImportFileContent,
} from '../src/lib/import/contentImport';

function lines(text: string): ImportFileContent {
  return { name: 'sample.txt', lines: text.replace(/\r\n?/g, '\n').split('\n') };
}

/** Build a minimal .docx (ZIP with word/document.xml) for import tests. */
async function buildDocx(paragraphs: string[], compressed = true): Promise<File> {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`)
    .join('')}</w:body></w:document>`;
  const encoder = new TextEncoder();
  const raw = encoder.encode(xml);
  let payload = raw;
  if (compressed) {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    await writer.write(raw);
    await writer.close();
    payload = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }
  const name = encoder.encode('word/document.xml');
  const localHeader = new Uint8Array(30 + name.length);
  const lv = new DataView(localHeader.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(8, compressed ? 8 : 0, true);
  lv.setUint32(18, payload.length, true);
  lv.setUint32(22, raw.length, true);
  lv.setUint16(26, name.length, true);
  localHeader.set(name, 30);
  const central = new Uint8Array(46 + name.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(10, compressed ? 8 : 0, true);
  cv.setUint32(20, payload.length, true);
  cv.setUint32(24, raw.length, true);
  cv.setUint16(28, name.length, true);
  cv.setUint32(42, 0, true);
  central.set(name, 46);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, localHeader.length + payload.length, true);
  const all = new Uint8Array(localHeader.length + payload.length + central.length + eocd.length);
  all.set(localHeader, 0);
  all.set(payload, localHeader.length);
  all.set(central, localHeader.length + payload.length);
  all.set(eocd, localHeader.length + payload.length + central.length);
  return new File([all], 'notes.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

describe('DOCX and TXT file reading', () => {
  it('extracts paragraph lines from a compressed .docx file', async () => {
    const file = await buildDocx(['Faith pleases God', 'Hebrews 11:6', 'Trust God today']);
    const content = await readImportFile(file);
    expect(content.lines).toEqual(['Faith pleases God', 'Hebrews 11:6', 'Trust God today']);
  });

  it('extracts lines from an uncompressed (stored) .docx file', async () => {
    const file = await buildDocx(['Stored line one', 'Stored line two'], false);
    const content = await readImportFile(file);
    expect(content.lines).toEqual(['Stored line one', 'Stored line two']);
  });

  it('reads plain text files and preserves line breaks', async () => {
    const file = new File(['Line 1\r\nLine 2\nLine 3'], 'lyrics.txt', { type: 'text/plain' });
    const content = await readImportFile(file);
    expect(content.lines).toEqual(['Line 1', 'Line 2', 'Line 3']);
  });

  it('rejects unsupported and corrupted files with clear messages', async () => {
    await expect(
      readImportFile(new File(['x'], 'sheet.xlsx', { type: 'application/vnd.ms-excel' })),
    ).rejects.toThrow(/unsupported file type/i);
    await expect(readImportFile(new File(['not a zip'], 'broken.docx'))).rejects.toThrow(
      /valid \.docx/i,
    );
  });
});

describe('Notes import parsing', () => {
  it('preserves heading, notes and scriptural references from labelled sections', () => {
    const parsed = parseNotesImport(
      lines(
        'Heading: Faith pleases God\nNotes: Without faith it is impossible to please Him.\nScriptural References: Hebrews 11:6, Romans 10:17',
      ),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].heading).toBe('Faith pleases God');
    expect(parsed.drafts[0].text).toBe('Without faith it is impossible to please Him.');
    expect(parsed.drafts[0].references).toEqual(['Hebrews 11:6', 'Romans 10:17']);
  });

  it('splits blank-line blocks and detects references', () => {
    const parsed = parseNotesImport(
      lines('First Note\nRead John 3:16 today.\n\nSecond Note\nStand firm in Romans 8:28.'),
    );
    expect(parsed.drafts.map((d) => d.heading)).toEqual(['First Note', 'Second Note']);
    expect(parsed.drafts[0].references).toEqual(['John 3:16']);
    expect(parsed.drafts[0].text).toContain('Read John 3:16 today.');
  });
});

describe('Prayers import parsing', () => {
  it('keeps meaningful prayer parts and scripture references', () => {
    const parsed = parsePrayersImport(
      lines(
        'Intercession 1 — Father, thank You for Your grace — John 14:27\n\nPart two of the prayer\n\nPart three of the prayer\nScripture: Peace I leave with you.\n\nIntercession 2 — Lord, strengthen Your church — Ephesians 4:1-3\n\nBody two',
      ),
    );
    expect(parsed.drafts).toHaveLength(2);
    expect(parsed.drafts[0].parts).toHaveLength(3);
    expect(parsed.drafts[0].parts[0]).toContain('Father, thank You for Your grace');
    expect(parsed.drafts[1].parts[0]).toContain('Lord, strengthen Your church');
    expect(parsed.drafts[0].reference).toBeTruthy();
  });
});

describe('Announcements import parsing', () => {
  it('preserves label, title, detail rows and scrolling text without splitting ordinary lines', () => {
    const parsed = parseAnnouncementsImport(
      lines(
        'This Week | Thanksgiving Service\nJoin us on Sunday at 9 AM\nSunday | 8:00 AM | First Service\nSunday | 10:00 AM | Second Service\nScroll text: Youth vigil Friday at 10 PM',
      ),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].label).toBe('This Week');
    expect(parsed.drafts[0].title).toBe('Thanksgiving Service');
    expect(parsed.drafts[0].items).toEqual([
      { label: 'Sunday', description: '8:00 AM | First Service' },
      { label: 'Sunday', description: '10:00 AM | Second Service' },
    ]);
    expect(parsed.drafts[0].scrollText).toBe('Youth vigil Friday at 10 PM');
    // Ordinary body line stays in the same slide (no unintended parts).
    expect(parsed.drafts[0].parts).toEqual([]);
    expect(parsed.drafts[0].description).toBe('Join us on Sunday at 9 AM');
    expect(parsed.drafts[0].urgent).toBe(false);
  });

  it('keeps a normal multi-line announcement as one announcement and one slide', () => {
    const parsed = parseAnnouncementsImport(
      lines(
        'Sunday Service\nJoin us this Sunday for our worship service.\nThe service begins at 9:00 AM.\nInvite your family and friends.',
      ),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].title).toBe('Sunday Service');
    expect(parsed.drafts[0].parts).toEqual([]);
    expect(parsed.drafts[0].description).toBe(
      'Join us this Sunday for our worship service.\nThe service begins at 9:00 AM.\nInvite your family and friends.',
    );
  });

  it('preserves explicitly labelled parts as separate parts', () => {
    const parsed = parseAnnouncementsImport(
      lines('Announcement\nPart 1: First slide content\nPart 2: Second slide content'),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].parts).toEqual(['First slide content', 'Second slide content']);
  });

  it('preserves explicitly separated parts (separator and blank-line in editor)', () => {
    const parsed = parseAnnouncementsImport(
      lines(
        'Announcement\nFirst paragraph line one\nFirst paragraph line two\n---\nSecond part content',
      ),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].parts).toEqual([
      'First paragraph line one\nFirst paragraph line two',
      'Second part content',
    ]);
  });

  it('detects explicit urgent markers without inferring from ordinary sentences', () => {
    const urgentParsed = parseAnnouncementsImport(
      lines(
        'Urgent Notice\nUrgent: Youth vigil Friday at 10 PM\nJoin us this Friday at 10 PM for our youth vigil.\nUrgent prayer is important.',
      ),
    );
    expect(urgentParsed.drafts).toHaveLength(1);
    expect(urgentParsed.drafts[0].urgent).toBe(true);
    expect(urgentParsed.drafts[0].scrollText).toBe('Youth vigil Friday at 10 PM');
    expect(urgentParsed.drafts[0].description).toContain('Join us this Friday');
    expect(urgentParsed.drafts[0].description).toContain('Urgent prayer is important.');

    const ordinary = parseAnnouncementsImport(
      lines('Ordinary Notice\nThis is an urgent reminder to bring your Bible.\nNo marker here.'),
    );
    expect(ordinary.drafts[0].urgent).toBe(false);
    expect(ordinary.drafts[0].scrollText).toBe('');
  });

  it('supports explicit Urgent: yes/no flag values and preserves scroll text', () => {
    const parsed = parseAnnouncementsImport(
      lines('Notice\nUrgent: yes\nScroll text: Friday at 10 PM'),
    );
    expect(parsed.drafts[0].urgent).toBe(true);
    expect(parsed.drafts[0].scrollText).toBe('Friday at 10 PM');
    const off = parseAnnouncementsImport(lines('Notice\nUrgent: no\nBody text'));
    expect(off.drafts[0].urgent).toBe(false);
  });
});

describe('Hymns import parsing', () => {
  it('preserves verses, choruses and section labels in written order', () => {
    const parsed = parseHymnsImport(
      lines(
        'Amazing Grace\nWords: John Newton\nVerse 1\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\nChorus\nPraise the Lord\nPraise the Lord\n\nVerse 2\nTwas grace that taught my heart to fear',
      ),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].title).toBe('Amazing Grace');
    expect(parsed.drafts[0].author).toBe('John Newton');
    expect(parsed.drafts[0].sections.map((s) => s.label)).toEqual(['Verse 1', 'Chorus', 'Verse 2']);
    expect(parsed.drafts[0].sections[1].text).toBe('Praise the Lord\nPraise the Lord');
  });
});

describe('Choir lyrics import parsing', () => {
  it('keeps every lyric line when no explicit title is supplied (filename is the default title)', () => {
    const parsed = parseChoirImport({
      name: 'Great Is Thy Faithfulness.txt',
      lines: [
        'Great is Thy faithfulness',
        'O God my Father',
        'There is no shadow of turning with Thee',
        'Thou changest not, Thy compassions, they fail not',
      ],
    });
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].title).toBe('Great Is Thy Faithfulness');
    expect(parsed.drafts[0].lines).toEqual([
      'Great is Thy faithfulness',
      'O God my Father',
      'There is no shadow of turning with Thee',
      'Thou changest not, Thy compassions, they fail not',
    ]);
  });

  it('extracts an explicit Title: heading and keeps every actual lyric line', () => {
    const parsed = parseChoirImport(
      lines(
        'Title: Great Is Thy Faithfulness\nGreat is Thy faithfulness, O God my Father\nThere is no shadow of turning with Thee\nMorning by morning new mercies I see',
      ),
    );
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.drafts[0].title).toBe('Great Is Thy Faithfulness');
    expect(parsed.drafts[0].lines).toEqual([
      'Great is Thy faithfulness, O God my Father',
      'There is no shadow of turning with Thee',
      'Morning by morning new mercies I see',
    ]);
  });

  it('supports an explicit Choir: title marker', () => {
    const parsed = parseChoirImport(
      lines('Choir: Covenant Choir\nFirst lyric line\nSecond lyric line'),
    );
    expect(parsed.drafts[0].title).toBe('Covenant Choir');
    expect(parsed.drafts[0].lines).toEqual(['First lyric line', 'Second lyric line']);
  });

  it('retains every line break and ignores empty lines consistently', () => {
    const parsed = parseChoirImport(lines('First line\n\nSecond line\n   \nThird line\n\n'));
    expect(parsed.drafts[0].title).toBe('Sample');
    expect(parsed.drafts[0].lines).toEqual(['First line', 'Second line', 'Third line']);
  });
});

describe('Import validation and conflict handling', () => {
  it('detects existing title conflicts without overwriting', () => {
    const parsed = parseImport('notes', lines('Faith pleases God\nTrust Him today.'), {
      notes: [
        { id: 'n1', heading: 'Faith pleases God', text: 'Original', createdAt: '', updatedAt: '' },
      ],
    });
    expect(parsed.conflicts).toEqual(['Faith pleases God']);
    expect(parsed.drafts).toHaveLength(1);
  });

  it('validates drafts before saving', () => {
    expect(validateImportDraft('choir', { title: 'Set', lines: ['Line one'] })).toBeNull();
    expect(validateImportDraft('choir', { title: '', lines: ['Line one'] })).toMatch(/title/);
    expect(
      validateImportDraft('hymns', { title: 'Hymn', author: '', sections: [], refrain: '' }),
    ).toMatch(/lyric section/);
    expect(
      validateImportDraft('hymns', {
        title: 'Hymn',
        author: '',
        sections: [{ label: 'Verse 1', text: 'Line' }],
        refrain: '',
      }),
    ).toBeNull();
    expect(
      validateImportDraft('prayers', {
        title: '',
        text: '',
        parts: [],
        reference: '',
        scriptureText: '',
      }),
    ).toMatch(/title or prayer text/);
  });

  it('builds structured records with fresh ids for each workspace', () => {
    const prayer = buildImportedRecord('prayers', {
      title: 'Prayer',
      text: 'A\n\nB',
      parts: ['A', 'B'],
      reference: 'John 14:27',
      scriptureText: 'Peace I leave with you.',
    });
    expect(prayer.parts).toEqual(['A', 'B']);
    expect(prayer.title).toBe('Prayer');

    const hymn = buildImportedRecord('hymns', {
      title: 'Hymn',
      author: 'Author',
      sections: [
        { label: 'Verse 1', text: 'Line one' },
        { label: 'Chorus', text: 'Chorus line' },
      ],
      refrain: '',
    });
    expect(hymn.sections).toHaveLength(2);
    expect(hymn.verses).toEqual(['Line one']);

    const announcement = buildImportedRecord('announcements', {
      title: 'Notice',
      description: 'A\nB',
      label: 'This Week',
      parts: ['A', 'B'],
      items: [],
      scrollText: 'Urgent text',
      urgent: true,
    });
    expect(announcement.parts).toEqual(['A', 'B']);
    expect(announcement.scrollText).toBe('Urgent text');
    expect(announcement.urgent).toBe(true);

    const ordinary = buildImportedRecord('announcements', {
      title: 'Ordinary',
      description: 'Body',
      label: 'Notice',
      parts: [],
      items: [],
      scrollText: '',
      urgent: false,
    });
    expect(ordinary.urgent).toBe(false);

    const choir = buildImportedRecord('choir', {
      title: 'Choir',
      lines: ['Line one', 'Line two'],
    });
    expect(choir.lines).toEqual(['Line one', 'Line two']);
  });
});
