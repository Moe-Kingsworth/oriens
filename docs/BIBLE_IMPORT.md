# Importing Bible translations

ORIENS already bundles **13 public-domain translations** (King James Version by default, plus WEB,
ASV, YLT, Darby, Douay-Rheims 1899, BSB and more) that work offline. See
[BIBLE_TRANSLATIONS.md](BIBLE_TRANSLATIONS.md) for the full list, sources and licensing
conditions.

This document explains how to add **additional** translations that you are legally permitted to
use — for example a public-domain translation not in the bundled list, or a copyrighted
translation (NIV, ESV, NASB, NKJV, etc.) for which your church has documented permission. Imported
translations are stored locally in IndexedDB on this device; ORIENS displays each translation's
name, abbreviation, language, licence and source URL wherever it is used.

> **Licensing responsibility:** Only import translations whose licence permits your use. Keep the
> `licence` and `sourceUrl` fields accurate. Consider naming the source in your service credits if
> the licence requires attribution. Never paste or import text you are not licensed to use.

## How to import

1. Open **Bible** in ORIENS and click **Manage translations**.
2. Click **Import translation** and choose one or more files (see supported formats below).
3. ORIENS detects the format from the file's own bytes (the extension is only a fallback),
   validates the translation identity, books, chapters and verses, stores the text locally in
   IndexedDB, and selects the last imported translation as the active one.
4. Use the **Active translation** selector, abbreviation chips or Quick Actions to switch
   translations.

You can export the active translation (bundled or imported) back to the JSON format from Manage
translations, and remove imported translations you no longer need. Bundled translations are built
in and cannot be removed. Importing never modifies, deletes or silently replaces an existing
translation: a file with the same name or abbreviation as an installed translation is refused and
reported with a clear message. Review every import message before trusting the result.

## Supported formats

| Format           | Detection                                                      | Notes                                                                                                                  |
| ---------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **JSON**         | Content starts with `{` or `.json`                             | Documented below; always supported.                                                                                    |
| **Plain text**   | Line format documented below                                   | `.txt` fallback; always supported.                                                                                     |
| **Zefania XML**  | `<XMLBIBLE>` / `<BIBLEBOOK>`                                   | Reads `bnumber`/`bname`, `CHAPTER`, `VERS` and header metadata.                                                        |
| **OSIS XML**     | `<osis>` / `<osisText>`                                        | Handles nested section `<div>`s and `osisID` book/chapter/verse references.                                            |
| **OpenSong XML** | `<bible>` with `<b n>`/`<c n>`/`<v n>`                         | XML entities and tags are decoded.                                                                                     |
| **USFM**         | `\id` marker or `.usfm`/`.sfm` extension                       | Reads `\id`, `\h`, `\c`, `\v`; strips inline markers, word markers and footnotes.                                      |
| **USFX**         | `<usfx>` or `.usfx` extension                                  | Reads `<book id>`, `<c id>`, `<v id>`.                                                                                 |
| **CSV**          | Header row naming book, chapter, verse, text columns or `.csv` | Handles quoted fields with commas; column names may vary (`book`/`book_name`/`b`, `text`/`scripture`/`verse_text`).    |
| **SQLite**       | File header `SQLite format 3`                                  | Pure-JS reader for tables with `book`, `chapter`, `verse`, `text` columns and optional book-name table (OpenLP-style). |

A file that is not one of these formats is refused with a message describing what was expected;
ORIENS never claims to have imported a file it could not parse. Licence, territorial and trademark
notices supplied by the file are preserved and displayed in Manage translations. When a file does
not declare a licence, the import uses a clear "Not specified" placeholder and warns you — it does
not invent a licence.

## JSON format

```json
{
  "name": "My Licensed Translation",
  "abbreviation": "MLT",
  "language": "English",
  "licence": "Public Domain",
  "sourceUrl": "https://example.org/translation",
  "books": {
    "John": {
      "3": ["Verse 1 text…", "Verse 2 text…", "For God so loved the world…"]
    }
  }
}
```

Rules:

- `name`, `abbreviation` and `licence` are **required** non-empty strings.
- `language` and `sourceUrl` are optional strings.
- `books` is an object keyed by book. Keys may be full book names (`"1 Corinthians"`),
  ORIENS book ids (`"1-corinthians"`) or common abbreviations (`"1 Cor"`). Unknown books are
  skipped; the import fails if no recognised book/chapter/verse data remains.
- Each book maps chapter numbers (`"3"`) to verse data:
  - **Array form (recommended):** `[verse 1, verse 2, …]` — index 0 is verse 1. Verse text should
    be plain text without verse numbers.
  - **Object form:** `{ "1": "verse 1", "2": "verse 2" }` — gaps become empty strings.
- Chapter numbers outside the book's canonical chapter count are skipped.
- Each chapter is stored as an array indexed from verse 1. If you import a partial chapter (for
  example only verses 16–17), earlier positions are padded with empty strings so verse numbers
  stay accurate. For full-chapter browsing, import every verse of each chapter you include.

## Plain-text format

Recommended for quick imports and scripts:

```text
# Name: My Licensed Translation
# Abbreviation: MLT
# Language: English
# Licence: Public Domain
# Source: https://example.org/translation

John 3:16 For God so loved the world, that he gave his only begotten Son…
John 3:17 For God sent not his Son into the world to condemn the world…
```

- Header lines start with `#` and use `Name:`, `Abbreviation:`, `Language:`, `Licence:` and
  `Source:`. `Name`, `Abbreviation` and `Licence` are required.
- Verse lines are `Book Chapter:Verse Text…`. Book names and common abbreviations are accepted.
- One verse per line. Lines that cannot be parsed are ignored; the import fails if no verses are
  found.

## Minimal example file

Save this as `sample-bible.json` and import it from the Bible page:

```json
{
  "name": "Sample Public Domain",
  "abbreviation": "SPD",
  "language": "English",
  "licence": "Public Domain",
  "sourceUrl": "https://example.org/sample",
  "books": {
    "John": {
      "3": [
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "For God so loved the world.",
        "God sent not his Son into the world to condemn the world."
      ]
    }
  }
}
```

(The empty strings hold positions 1–15 so verse 16 and 17 are numbered correctly.)

## Manual passages

You do not need a translation to project scripture from the Bible page or the programme editor:

- On the **Bible** page, use **Manual passage** to type/paste a reference, translation/source
  label and text, then **Project passage** or **Save passage**.
- The programme editor's Bible item accepts a pasted passage in **Pasted passage text**
  (used when no translation is loaded, or to override the translation for that item).
- The presentation editor's **Add from library → Bible** also offers a pasted-text override.

## Scripture display controls

On the Bible page, **Scripture display** lets you adjust font size, font family, text colour,
scripture reference colour, alignment, vertical position and layout (`Scripture` reference above
text, or simple `Content`). These are applied as per-slide overrides so they do not change your
global theme. Global defaults for font, colours and references live in **Settings → Appearance**.
