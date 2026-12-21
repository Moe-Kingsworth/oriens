# Importing Bible translations

SHILOH does not bundle, scrape or ship any Bible translation text. It ships only factual
book/chapter/verse metadata for all 66 books. Churches import translations they are legally
permitted to use, and SHILOH displays each translation's name, abbreviation, language, licence and
source URL wherever it is used.

> **Licensing responsibility:** Only import translations whose licence permits your use (for
> example public-domain translations, or translations your church has licensed). Keep the
> `licence` and `sourceUrl` fields accurate. Consider naming the source in your service credits if
> the licence requires attribution.

## How to import

1. Open **Bible** in SHILOH.
2. Click **Import translation**.
3. Choose a `.json` file (primary format) or a plain `.txt` file (simple line format).
4. SHILOH validates the file, stores the text locally in IndexedDB, and selects it as the active
   translation.
5. Use the **Active translation** selector or abbreviation chips to switch translations.

You can export the active translation back to the JSON format on the Bible page, and remove a
translation you no longer need.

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
  SHILOH book ids (`"1-corinthians"`) or common abbreviations (`"1 Cor"`). Unknown books are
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
