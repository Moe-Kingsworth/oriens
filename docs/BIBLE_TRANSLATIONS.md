# Bundled Bible translations

ORIENS bundles **13 complete English Bible translations** that are in the public domain (or
dedicated to the public domain) and can be redistributed. They are included as local static files
in `public/translations/` (copied into `dist/translations/` on build), so every bundled translation
is available offline with no network access or external service.

**Default translation:** King James Version (KJV, `kjv`). It is selected automatically on a fresh
install and whenever a previously selected translation is no longer available.

## Translations included

| Abbr.   | Name                               | Source (eBible.org ID) | Licence status                                    | Verses |
| ------- | ---------------------------------- | ---------------------- | ------------------------------------------------- | -----: |
| KJV     | King James Version                 | `eng-kjv2006`          | Public domain outside the UK (see UK note below)  | 31,102 |
| WEB     | World English Bible                | `eng-web`              | Public Domain (trademark note)                    | 31,098 |
| ASV     | American Standard Version (1901)   | `eng-asv`              | Public Domain                                     | 31,086 |
| WEBSTER | Noah Webster Bible (1833)          | `engwebster`           | Public Domain                                     | 31,102 |
| YLT     | Young's Literal Translation (1898) | `engylt`               | Public Domain                                     | 31,102 |
| DARBY   | Darby Translation (1890)           | `engDBY`               | Public Domain                                     | 31,099 |
| DRA     | Douay-Rheims 1899 American Edition | `engDRA`               | Public Domain (66-book protocanon only)           | 31,233 |
| BBE     | Bible in Basic English (1949/1964) | `engBBE`               | Public Domain in the United States per eBible.org | 31,102 |
| GNV     | Geneva Bible (1599)                | `enggnv`               | Public Domain                                     | 31,090 |
| RV      | Revised Version (1895)             | `eng-rv`               | Public Domain                                     | 31,086 |
| BSB     | Berean Standard Bible              | `engbsb`               | Public Domain (dedicated 30 April 2023)           | 31,086 |
| MSB     | Majority Standard Bible            | `engmsb`               | Public Domain                                     | 31,098 |
| WMB     | World Messianic Bible (2022)       | `engwmb`               | Public Domain (trademark note)                    | 31,098 |

Verse counts are non-empty verses in the 66-book protocanonical files. Some translations omit
certain verses (e.g. Matthew 17:21) or use different verse numbering; those positions are kept as
blank placeholders internally so verse numbers stay accurate, and omitted verse numbers are hidden
from the verse selectors in the Bible page.

## Sources and verification

- **Primary source:** [eBible.org](https://ebible.org/) — the Verse Per Line (VPL) archives at
  `https://ebible.org/Scriptures/<eBibleId>_vpl.zip`.
- **Catalogue verification:** eBible.org's public catalogue
  (`https://ebible.org/Scriptures/translations.csv`) marks each translation above as
  `Redistributable=True`, copyright `public domain`, licence `Public Domain` (BBE's eBible
  copyright field is also `public domain`). Each archive also contains an `*_about.htm` file with
  the translation's title, licence and any notices; these were reviewed for each translation.
- **Retrieval date:** 2026-12-21. The exact archive URL and SHA-256 checksum of every downloaded
  archive are recorded per translation in `src/lib/bible/bundledCatalog.ts` and inside each
  `public/translations/<id>.json` file (`sourceArchiveUrl`, `sourceArchiveSha256`,
  `sourceRetrieved`). `public/translations/SOURCES.md` summarises provenance.
- **Reproducible build:** `scripts/build-bundled-translations.mjs` downloads the archives, verifies
  all 66 books and canonical chapter counts, removes VPL paragraph marks (`¶`), validates key
  verses, writes the JSON data files, the generated catalogue and `SOURCES.md`. Re-run with
  `node scripts/build-bundled-translations.mjs`.
- **No fabricated or AI-generated text:** every verse comes verbatim from the downloaded public
  domain archives (only formatting/numbering markers were normalised).

## Licensing conditions and notices

### King James Version (KJV) — default

- The standardised 1769 text (protocanonical 66 books) is in the public domain **outside the
  United Kingdom**, distributed by eBible.org and the Crosswire Bible Society.
- **United Kingdom territorial restriction:** Letters patent issued by King James (with no
  expiration date) mean that printing this translation or importing printed copies into the UK
  requires permission; Cambridge University Press, Oxford University Press and Collins hold the
  exclusive rights there. This royal decree has no effect outside the UK. ORIENS displays this
  notice alongside the KJV in the Bible page.
- Supplied words are shown in `[brackets]` as in the source text. Leading paragraph marks (`¶`)
  were removed for projection; no wording was changed.

### World English Bible (WEB) and World Messianic Bible (WMB)

- Both texts are dedicated to the Public Domain (WEB: 2020 stable text edition; WMB: August 2022
  stable text, U.S.A. spelling). The WEB 66 protocanonical books were extracted from the archive;
  its deuterocanonical books are outside ORIENS's 66-book canon.
- **Trademark notice:** "World English Bible" and "World Messianic Bible" are trademarks of
  eBible.org. The texts are not copyrighted and may be freely copied and distributed. If the text
  is changed, the result must not be called the World English Bible / World Messianic Bible.
  ORIENS does not modify the text and displays the trademark notice in the translation details.

### Berean Standard Bible (BSB)

- Officially placed into the public domain on **30 April 2023** by BSB Publishing, LLC (Berean
  Bible). No licence is required for any use. Verified against the publisher's licensing page
  (<https://berean.bible/licensing.htm>) and the eBible.org catalogue.

### Majority Standard Bible (MSB)

- Dedicated to the public domain by the Berean Bible Translation Committee (produced in
  cooperation with Bible Hub, Discovery Bible, unfoldingWord, Bible Aquifer, OpenBible.com and
  the Berean Bible Translation Committee); see <https://majoritybible.com/>.

### American Standard Version (ASV), Young's Literal Translation (YLT), Darby Translation (DARBY),

### Revised Version (RV), Noah Webster Bible (WEBSTER), Geneva Bible (GNV)

- Published between 1599 and 1901; public domain worldwide (eBible.org distributes them as Public
  Domain / freely copyable with no copyright restrictions). Supplied words in ASV, Darby and RV
  appear in `[brackets]`. The RV 66 protocanonical books were extracted from the archive with
  Apocrypha; GNV retains original 1599 spelling.

### Douay-Rheims 1899 American Edition (DRA)

- Public domain (1899 American Edition, translated from the Latin Vulgate).
- ORIENS's canon covers the 66 protocanonical books. DRA's deuterocanonical books (Tobit, Judith,
  Wisdom, Sirach, Baruch, 1–2 Maccabees, extra Greek additions coded separately) and the
  deuterocanonical additions numbered as Esther 11–16 and Daniel 13–14 are **not** included.
- DRA retains its Vulgate-based verse numbering and chapter text where it differs from Protestant
  Bibles (for example, many Psalm numbers and verse counts differ). References shown in ORIENS
  match the DRA text itself.

### Bible in Basic English (BBE)

- eBible.org distributes the 1949/1964 Bible in Basic English (translated by S. H. Hooke) as
  Public Domain. Its about page records that it was printed in 1965 by Cambridge Press without a
  copyright notice and distributed in America, entering the public domain in the United States
  under the UCC convention of the time. The licence is shown as "Public Domain (public domain in
  the United States per eBible.org)" to make the basis explicit.

## Translations investigated but not bundled

The following well-known translations are **copyrighted and not licensed for redistribution**, so
they are not bundled and no text from them is included: NIV, ESV, NASB, NKJV, NLT, CSB, HCSB,
AMP, MSG, GNT, NRSV, NET (custom licence; eBible marks redistribution restricted), and similar
modern translations. The eBible.org catalogue marks these `Redistributable=False` or with
`All Rights Reserved` / restrictive licences.

Also not bundled for completeness reasons: Open English Bible (public domain but only a partial
Old Testament — NT + 5,954 OT verses), Tyndale New Testament/Pentateuch (partial), JPS 1917,
Leeser, Metrical/Masoretic Tanakh and Noyes (Old Testament only), and the many variant editions of
WEB/WMB/KJV (British/Catholic/Updated/Paragraph variants) that duplicate bundled translations.

eBible.org also distributes a few complete translations under Creative Commons licences (for
example the Free Bible Version, Literal Standard Version and Unlocked Literal Bible under
CC BY-SA 4.0, and the Orthodox Jewish Bible under CC BY). Those are redistributable when their
attribution/share-alike terms are honoured, but ORIENS keeps the bundled set strictly public
domain to keep licensing simple for churches. They can be imported as licensed files, or bundled
by extending the script while recording their CC terms in `licence`, `licenceUrl` and
`copyrightNotice`.

**Future integration path:** add any translation as a normal import on the Bible page (JSON or
line-based text — see [BIBLE_IMPORT.md](BIBLE_IMPORT.md)) once you have documented permission or a
valid licence. To bundle another public-domain translation with the app, add its verified eBible
VPL configuration to `scripts/build-bundled-translations.mjs`, run the script, and update this
document. The Bible module requires no code changes: the catalogue and file format are data-driven
and every bundled file is validated by automated tests on load.

## Architecture for adding translations

- `src/lib/bible/bundledCatalog.ts` — generated metadata for each bundled translation (name,
  abbreviation, language, licence, copyright/licence notices, territorial and trademark notices,
  source name/URL, archive URL + SHA-256, retrieval date, verse count, default flag).
- `src/lib/bible/bundled.ts` — validates bundled files (`parseBundledTranslationFile`), builds
  `TranslationMeta` entries (`availability: 'bundled'`) and lazily loads files from
  `translations/<file>` via `loadBundledTranslation`. Loaded translations are cached in memory.
- `src/lib/bible/search.ts` — cached full-text index for the active translation (case-insensitive
  AND search with quoted phrase support).
- `src/store/bibleStore.ts` — active translation state: defaults to KJV, restores a stored valid
  choice, falls back to KJV if a stored/imported translation disappears, and loads bundled or
  imported translations through the same path.
- `src/lib/storage/normalize.ts` — always merges bundled translation metadata into app data and
  marks legacy/imported translations `availability: 'imported'`.
- `src/pages/BiblePage.tsx` — reading, search, switching, licensing display, and projecting slides
  whose footer carries the translation name and abbreviation (e.g. `KJV · King James Version`).
- Imported translations (existing JSON / line format) continue to be stored in IndexedDB and can
  be exported/removed on the Bible page; bundled translations are read-only and cannot be removed.
