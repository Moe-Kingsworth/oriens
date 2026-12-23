#!/usr/bin/env node
/**
 * Build ORIENS's bundled, public-domain Bible translations.
 *
 * Downloads the verified eBible.org "Verse Per Line" (VPL) archives, checks
 * their structure against ORIENS's 66-book metadata, extracts plain verse
 * text, and writes:
 *   - public/translations/<id>.json  (offline-ready translation data)
 *   - src/lib/bible/bundledCatalog.ts (generated catalogue metadata)
 *   - public/translations/SOURCES.md  (provenance and licence summary)
 *
 * Usage:
 *   node scripts/build-bundled-translations.mjs [--cache <dir>]
 *
 * Requires network access to eBible.org. The generated files are committed, so
 * this script only needs to be re-run when updating or adding translations.
 * Only public-domain translations whose status was verified on eBible.org (and
 * the publisher's site where available) are listed below.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RETRIEVED = new Date().toISOString().slice(0, 10);

const cacheArgIndex = process.argv.indexOf('--cache');
const CACHE_DIR =
  cacheArgIndex >= 0 && process.argv[cacheArgIndex + 1]
    ? path.resolve(process.argv[cacheArgIndex + 1])
    : path.join(os.tmpdir(), 'oriens-bible-sources');

/** USFM book codes used in eBible.org VPL files -> ORIENS book ids. */
const USFM_CODES = {
  GEN: 'genesis',
  EXO: 'exodus',
  LEV: 'leviticus',
  NUM: 'numbers',
  DEU: 'deuteronomy',
  JOS: 'joshua',
  JDG: 'judges',
  RUT: 'ruth',
  '1SA': '1-samuel',
  '2SA': '2-samuel',
  '1KI': '1-kings',
  '2KI': '2-kings',
  '1CH': '1-chronicles',
  '2CH': '2-chronicles',
  EZR: 'ezra',
  NEH: 'nehemiah',
  EST: 'esther',
  JOB: 'job',
  PSA: 'psalms',
  PRO: 'proverbs',
  ECC: 'ecclesiastes',
  SOL: 'song-of-solomon',
  ISA: 'isaiah',
  JER: 'jeremiah',
  LAM: 'lamentations',
  EZE: 'ezekiel',
  DAN: 'daniel',
  HOS: 'hosea',
  JOE: 'joel',
  AMO: 'amos',
  OBA: 'obadiah',
  JON: 'jonah',
  MIC: 'micah',
  NAH: 'nahum',
  HAB: 'habakkuk',
  ZEP: 'zephaniah',
  HAG: 'haggai',
  ZEC: 'zechariah',
  MAL: 'malachi',
  MAT: 'matthew',
  MAR: 'mark',
  LUK: 'luke',
  JOH: 'john',
  ACT: 'acts',
  ROM: 'romans',
  '1CO': '1-corinthians',
  '2CO': '2-corinthians',
  GAL: 'galatians',
  EPH: 'ephesians',
  PHI: 'philippians',
  COL: 'colossians',
  '1TH': '1-thessalonians',
  '2TH': '2-thessalonians',
  '1TI': '1-timothy',
  '2TI': '2-timothy',
  TIT: 'titus',
  PHM: 'philemon',
  HEB: 'hebrews',
  JAM: 'james',
  '1PE': '1-peter',
  '2PE': '2-peter',
  '1JO': '1-john',
  '2JO': '2-john',
  '3JO': '3-john',
  JUD: 'jude',
  REV: 'revelation',
};

/**
 * Verified public-domain translations. Source identifiers are eBible.org
 * translation IDs (see https://ebible.org/Scriptures/translations.csv).
 */
const TRANSLATIONS = [
  {
    id: 'kjv',
    file: 'kjv.json',
    eBibleId: 'eng-kjv2006',
    name: 'King James Version',
    abbreviation: 'KJV',
    language: 'English',
    licence: 'Public Domain (outside the United Kingdom)',
    copyrightNotice:
      'Public domain outside the United Kingdom. Standardized 1769 text, protocanonical 66 books, distributed by eBible.org and the Crosswire Bible Society.',
    territorialRestrictions:
      'United Kingdom: Letters patent issued by King James (with no expiration date) restrict printing this translation or importing printed copies into the UK; Cambridge University Press, Oxford University Press and Collins hold exclusive rights there. This restriction has no effect outside the UK.',
    licenceUrl: 'https://www.cambridge.org/about-us/who-we-are/queens-printers-patent',
    notes:
      'Default translation. Supplied words appear in [brackets]. Leading paragraph marks (¶) were removed from the VPL source for clean projection.',
    isDefault: true,
  },
  {
    id: 'web',
    file: 'web.json',
    eBibleId: 'eng-web',
    name: 'World English Bible',
    abbreviation: 'WEB',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'Dedicated to the Public Domain by Michael Paul Johnson and the World English Bible contributors (eBible.org).',
    trademarkNotice:
      '"World English Bible" is a trademark of eBible.org. The text may be copied, published and distributed freely; if the text is changed, do not call the result the World English Bible.',
    notes:
      '2020 stable text edition. 66 protocanonical books extracted; deuterocanonical books in the source archive are outside ORIENS’s 66-book canon.',
  },
  {
    id: 'asv',
    file: 'asv.json',
    eBibleId: 'eng-asv',
    name: 'American Standard Version',
    abbreviation: 'ASV',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'The American Standard Version (1901) is in the Public Domain. Distributed by eBible.org.',
    notes:
      '1901 revision. Supplied words appear in [brackets]. Verses omitted by this translation are left blank.',
  },
  {
    id: 'webster',
    file: 'webster.json',
    eBibleId: 'engwebster',
    name: 'Noah Webster Bible (1833)',
    abbreviation: 'WEBSTER',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'Public domain (Noah Webster, 1833; revised Common Version). Distributed by eBible.org.',
    notes: 'Also known as Webster’s Revised Bible.',
  },
  {
    id: 'ylt',
    file: 'ylt.json',
    eBibleId: 'engylt',
    name: "Young's Literal Translation",
    abbreviation: 'YLT',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice: 'Public domain (Robert Young, 1862/1898). Distributed by eBible.org.',
    notes: '1898 edition of Young’s Literal Translation of the Holy Bible.',
  },
  {
    id: 'darby',
    file: 'darby.json',
    eBibleId: 'engDBY',
    name: 'Darby Translation',
    abbreviation: 'DARBY',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice: 'Public domain (J. N. Darby, 1890). Distributed by eBible.org.',
    notes:
      'Supplied words appear in [brackets]. Verses omitted by this translation are left blank.',
  },
  {
    id: 'dra',
    file: 'dra.json',
    eBibleId: 'engDRA',
    name: 'Douay-Rheims 1899 American Edition',
    abbreviation: 'DRA',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'Public domain (1899 American Edition, translated from the Latin Vulgate). Distributed by eBible.org.',
    notes:
      '66 protocanonical books only: deuterocanonical books and the deuterocanonical additions numbered as Esther 11–16 and Daniel 13–14 are omitted. Retains Douay-Rheims (Vulgate) verse numbering where it differs.',
  },
  {
    id: 'bbe',
    file: 'bbe.json',
    eBibleId: 'engBBE',
    name: 'Bible in Basic English',
    abbreviation: 'BBE',
    language: 'English',
    licence: 'Public Domain (public domain in the United States per eBible.org)',
    copyrightNotice:
      'The Bible in Basic English was printed in 1965 by Cambridge Press without a copyright notice and distributed in America, falling into the public domain in the United States under the UCC convention of the time; eBible.org distributes it as Public Domain.',
    notes: '1949/1964 Bible in Basic English, translated by S. H. Hooke.',
  },
  {
    id: 'gnv',
    file: 'gnv.json',
    eBibleId: 'enggnv',
    name: 'Geneva Bible (1599)',
    abbreviation: 'GNV',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'Public domain (1599). This digital copy is freely available world-wide with no copyright restrictions, courtesy of eBible.org.',
    notes: 'Original 1599 spelling is retained.',
  },
  {
    id: 'rv',
    file: 'rv.json',
    eBibleId: 'eng-rv',
    name: 'Revised Version (1895)',
    abbreviation: 'RV',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'Public domain (1895). This work is in the Public Domain and may be copied and used freely (eBible.org).',
    notes:
      '66 protocanonical books extracted from the source archive with Apocrypha. Supplied words appear in [brackets]; verses omitted by this translation are left blank.',
  },
  {
    id: 'bsb',
    file: 'bsb.json',
    eBibleId: 'engbsb',
    name: 'Berean Standard Bible',
    abbreviation: 'BSB',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'The Berean Standard Bible was officially placed into the public domain on April 30, 2023 by BSB Publishing, LLC (Berean Bible). No licence is required for any use.',
    licenceUrl: 'https://berean.bible/licensing.htm',
    notes:
      'The eBible.org engbsb text was verified against the publisher’s public-domain dedication. Verses omitted by this translation are left blank.',
  },
  {
    id: 'msb',
    file: 'msb.json',
    eBibleId: 'engmsb',
    name: 'Majority Standard Bible',
    abbreviation: 'MSB',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice:
      'This text has been dedicated to the public domain by the Berean Bible Translation Committee; produced in cooperation with Bible Hub, Discovery Bible, unfoldingWord, Bible Aquifer, OpenBible.com and the Berean Bible Translation Committee.',
    notes: 'Majority-text edition; see https://majoritybible.com/.',
  },
  {
    id: 'wmb',
    file: 'wmb.json',
    eBibleId: 'engwmb',
    name: 'World Messianic Bible',
    abbreviation: 'WMB',
    language: 'English',
    licence: 'Public Domain',
    copyrightNotice: 'Dedicated to the Public Domain by its contributors (eBible.org).',
    trademarkNotice:
      '"World Messianic Bible" is a trademark of eBible.org. The text is not copyrighted and may be freely copied and distributed; if the text is changed, do not call the result the World Messianic Bible.',
    notes: 'August 2022 stable text, U.S.A. spelling.',
  },
];

const LINE_RE = /^([1-4]?[A-Z][A-Z0-9]{1,2}) (\d+):(\d+)(?: (.*))?$/;

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/** Minimal ZIP reader (supports stored and deflate entries). */
function readZipEntry(zipBuffer, namePredicate) {
  let eocd = -1;
  for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP end-of-central-directory not found');
  const entryCount = zipBuffer.readUInt16LE(eocd + 10);
  let offset = zipBuffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < entryCount; i++) {
    if (zipBuffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Bad ZIP central directory');
    const method = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(offset + 24);
    const nameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const localOffset = zipBuffer.readUInt32LE(offset + 42);
    const name = zipBuffer.toString('utf8', offset + 46, offset + 46 + nameLen);
    if (namePredicate(name)) {
      if (zipBuffer.readUInt32LE(localOffset) !== 0x04034b50)
        throw new Error('Bad ZIP local header');
      const localNameLen = zipBuffer.readUInt16LE(localOffset + 26);
      const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = zipBuffer.subarray(dataStart, dataStart + compressedSize);
      let data;
      if (method === 0) data = Buffer.from(compressed);
      else if (method === 8) data = zlib.inflateRawSync(compressed);
      else throw new Error(`Unsupported ZIP compression method ${method}`);
      if (data.length !== uncompressedSize) throw new Error('ZIP entry size mismatch');
      return { name, data };
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('Requested ZIP entry not found');
}

function parseVpl(text) {
  const books = {};
  let skippedDeuterocanon = 0;
  let strippedParagraphs = 0;
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    const match = LINE_RE.exec(line);
    if (!match) throw new Error(`Unrecognised VPL line: ${line.slice(0, 80)}`);
    const bookId = USFM_CODES[match[1]];
    if (!bookId) {
      skippedDeuterocanon++;
      continue;
    }
    const chapter = Number(match[2]);
    const verse = Number(match[3]);
    let verseText = (match[4] ?? '').trim();
    if (verseText.startsWith('¶')) {
      verseText = verseText.replace(/^¶+\s*/, '');
      strippedParagraphs++;
    }
    if (!books[bookId]) books[bookId] = {};
    if (!books[bookId][chapter]) books[bookId][chapter] = {};
    if (books[bookId][chapter][verse] !== undefined) {
      throw new Error(`Duplicate verse ${match[1]} ${chapter}:${verse}`);
    }
    books[bookId][chapter][verse] = verseText;
  }
  // Convert sparse verse objects to arrays indexed from verse 1 and trim
  // trailing blank verses (e.g. numbering placeholders at chapter ends).
  const normalized = {};
  for (const [bookId, chapters] of Object.entries(books)) {
    normalized[bookId] = {};
    for (const [chapter, verses] of Object.entries(chapters)) {
      const maxVerse = Math.max(...Object.keys(verses).map(Number));
      const arr = Array.from({ length: maxVerse }, (_, i) => verses[i + 1] ?? '');
      while (arr.length > 0 && arr[arr.length - 1] === '') arr.pop();
      if (arr.length === 0) throw new Error(`Empty chapter ${bookId} ${chapter}`);
      normalized[bookId][chapter] = arr;
    }
  }
  return { books: normalized, skippedDeuterocanon, strippedParagraphs };
}

function loadCanonicalChapterCounts() {
  const ts = fs.readFileSync(path.join(ROOT, 'src/lib/bible/verseCounts.ts'), 'utf8');
  const counts = {};
  for (const match of ts.matchAll(/['"]?([a-z0-9-]+)['"]?: \[([\s\S]*?)\]/g)) {
    counts[match[1]] = (match[2].match(/\d+/g) ?? []).map(Number);
  }
  if (Object.keys(counts).length !== 66) throw new Error('Could not read canonical verse counts');
  return counts;
}

async function downloadArchive(sourceId, cacheDir) {
  const url = `https://ebible.org/Scriptures/${sourceId}_vpl.zip`;
  const cachePath = path.join(cacheDir, `${sourceId}_vpl.zip`);
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 100000) {
    return { buffer: fs.readFileSync(cachePath), url, cached: true };
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed for ${url}: HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cachePath, buffer);
  return { buffer, url, cached: false };
}

async function main() {
  const canonical = loadCanonicalChapterCounts();
  const outputDir = path.join(ROOT, 'public/translations');
  fs.mkdirSync(outputDir, { recursive: true });

  const catalog = [];
  const summaryLines = [];
  for (const config of TRANSLATIONS) {
    process.stdout.write(`Building ${config.id} (${config.eBibleId})... `);
    const { buffer, url } = await downloadArchive(config.eBibleId, CACHE_DIR);
    const archiveSha = sha256(buffer);
    const { name: entryName, data } = readZipEntry(buffer, (n) => n.endsWith('_vpl.txt'));
    const { books, skippedDeuterocanon, strippedParagraphs } = parseVpl(
      data.toString('utf8').replace(/^﻿/, ''),
    );

    // Some editions (e.g. Douay-Rheims) number deuterocanonical additions as
    // extra chapters inside Esther (11–16) and Daniel (13–14). ORIENS's canon
    // metadata covers the 66 protocanonical books with their standard chapter
    // counts, so omit chapters beyond the canonical count.
    let skippedExtraChapters = 0;
    for (const [bookId, chapters] of Object.entries(books)) {
      const canonicalCount = canonical[bookId]?.length ?? 0;
      for (const chapterKey of Object.keys(chapters)) {
        if (Number(chapterKey) > canonicalCount) {
          delete chapters[chapterKey];
          skippedExtraChapters++;
        }
      }
    }

    const bookIds = Object.keys(books);
    const missingBooks = Object.keys(canonical).filter((b) => !books[b]);
    const extraBooks = bookIds.filter((b) => !canonical[b]);
    if (missingBooks.length || extraBooks.length) {
      throw new Error(
        `Book mismatch for ${config.id}: missing=${missingBooks.join(',')} extra=${extraBooks.join(',')}`,
      );
    }
    let verseTexts = 0;
    let emptySlots = 0;
    for (const [bookId, chapters] of Object.entries(books)) {
      const canonicalChapters = canonical[bookId];
      if (Object.keys(chapters).length !== canonicalChapters.length) {
        throw new Error(
          `Chapter count mismatch for ${config.id} ${bookId}: ${Object.keys(chapters).length} vs ${canonicalChapters.length}`,
        );
      }
      for (const arr of Object.values(chapters)) {
        for (const text of arr) {
          if (text.trim()) verseTexts++;
          else emptySlots++;
        }
      }
    }
    for (const [bookId, chapter, verse] of [
      ['genesis', 1, 1],
      ['john', 3, 16],
      ['psalms', 23, 1],
      ['revelation', 22, 21],
    ]) {
      if (!books[bookId]?.[chapter]?.[verse - 1]) {
        throw new Error(`Sanity check failed for ${config.id}: ${bookId} ${chapter}:${verse}`);
      }
    }

    const payload = {
      format: 'oriens-bundled-translation',
      formatVersion: 1,
      id: config.id,
      name: config.name,
      abbreviation: config.abbreviation,
      language: config.language,
      licence: config.licence,
      copyrightNotice: config.copyrightNotice,
      territorialRestrictions: config.territorialRestrictions ?? '',
      trademarkNotice: config.trademarkNotice ?? '',
      licenceUrl: config.licenceUrl ?? '',
      notes: config.notes ?? '',
      sourceName: `eBible.org (${config.eBibleId}, VPL)`,
      sourceUrl: `https://ebible.org/find/details.php?id=${config.eBibleId}`,
      sourceArchiveUrl: url,
      sourceArchiveSha256: archiveSha,
      sourceRetrieved: RETRIEVED,
      sourceEntry: entryName,
      verseCount: verseTexts,
      books,
    };
    fs.writeFileSync(path.join(outputDir, config.file), JSON.stringify(payload));

    catalog.push({
      id: config.id,
      file: config.file,
      name: config.name,
      abbreviation: config.abbreviation,
      language: config.language,
      licence: config.licence,
      copyrightNotice: config.copyrightNotice,
      territorialRestrictions: config.territorialRestrictions ?? '',
      trademarkNotice: config.trademarkNotice ?? '',
      licenceUrl: config.licenceUrl ?? '',
      notes: config.notes ?? '',
      sourceName: payload.sourceName,
      sourceUrl: payload.sourceUrl,
      sourceArchiveUrl: url,
      sourceArchiveSha256: archiveSha,
      sourceRetrieved: RETRIEVED,
      verseCount: verseTexts,
      isDefault: Boolean(config.isDefault),
    });
    summaryLines.push(
      `| ${config.abbreviation} | ${config.name} | ${config.licence} | ${verseTexts.toLocaleString('en-US')} | \`${config.eBibleId}\` |`,
    );
    console.log(
      `ok (${verseTexts} verses, ${emptySlots} omitted-verse placeholders, ${skippedDeuterocanon} non-canonical lines skipped, ${skippedExtraChapters} deuterocanonical chapters skipped, ${strippedParagraphs} ¶ removed, sha256 ${archiveSha.slice(0, 12)}…)`,
    );
  }

  const catalogSource = `// GENERATED by scripts/build-bundled-translations.mjs — do not edit by hand.\n// Last generated: ${RETRIEVED}\n\nexport interface BundledTranslationInfo {\n  id: string;\n  file: string;\n  name: string;\n  abbreviation: string;\n  language: string;\n  licence: string;\n  copyrightNotice: string;\n  territorialRestrictions: string;\n  trademarkNotice: string;\n  licenceUrl: string;\n  notes: string;\n  sourceName: string;\n  sourceUrl: string;\n  sourceArchiveUrl: string;\n  sourceArchiveSha256: string;\n  sourceRetrieved: string;\n  verseCount: number;\n  isDefault: boolean;\n}\n\nexport const BUNDLED_TRANSLATIONS: BundledTranslationInfo[] = ${JSON.stringify(catalog, null, 2)};\n`;
  fs.writeFileSync(path.join(ROOT, 'src/lib/bible/bundledCatalog.ts'), catalogSource);

  const sourcesMd = `# Bundled Bible translation sources\n\nGenerated by \`scripts/build-bundled-translations.mjs\` on ${RETRIEVED}.\nAll files were downloaded from eBible.org's public VPL archives\n(\`https://ebible.org/Scriptures/<id>_vpl.zip\`), whose catalogue\n(\`https://ebible.org/Scriptures/translations.csv\`) marks each translation\nbelow as \`Redistributable=True\`, copyright \`public domain\`, licence \`Public Domain\`\n(except BBE, whose eBible copyright field is also \`public domain\` with the\nUS public-domain explanation recorded in its about page).\n\n| Abbr | Name | Licence | Verses | eBible ID |\n| --- | --- | --- | ---: | --- |\n${summaryLines.join('\n')}\n\nSee \`docs/BIBLE_TRANSLATIONS.md\` for full licensing conditions, territorial\nrestrictions and trademark notices.\n`;
  fs.writeFileSync(path.join(outputDir, 'SOURCES.md'), sourcesMd);
  console.log(`\nWrote ${catalog.length} translations, bundledCatalog.ts and SOURCES.md.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
