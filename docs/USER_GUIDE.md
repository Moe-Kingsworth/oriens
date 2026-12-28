# ORIENS user guide

This guide is for operators running a service. No programming knowledge is required.

## Getting ready

1. Start ORIENS (see the README) and open the Control Panel URL in your browser.
2. For OBS workflows, add **one Browser Source** in OBS Studio pointing at the Audience Output URL
   (`/#/output`; on Vercel append `?relay=ws%3A%2F%2F127.0.0.1%3A4173` — Settings → OBS & output
   generates the exact URL). No OBS WebSocket connection or OBS Studio scene controls is needed. For
   browser-only workflows, click **Output** (or **Full screen**) to open the audience screen in a
   second window.
3. On first online load, allow the service worker to install. After that, refreshing or opening
   ORIENS and the audience output works offline; bundled translations, local data and the local
   relay continue working without internet.
4. Check the status chips in the header: projection mode (Preview only / Projection on), audience
   display delivery status, local relay status and optional OBS diagnostics status.

All changes are saved automatically on this device (browser storage). Use **Settings → Data &
backup → Export backup** regularly to keep a copy.

## Internal preview and projection

ORIENS has **one internal preview** inside the control panel and **one persistent audience
output**. The internal preview is never shown to the audience unless published.

- **Before projection**: selecting Bible verses, hymns, choir lyrics, prayers, announcements,
  notes, testimonies, speakers, programme items or custom presentations updates only the internal
  preview. Nothing is sent to the audience output.
- **Project**: press **Project** (or `Enter` when not typing) to publish the currently selected
  content to the persistent audience output and enable projection mode. The OBS Browser Source
  displays it.
- **While projection is active**: selecting another item — including switching categories (for
  example Bible → Hymns) or selecting another verse, part or lyric line — automatically updates
  the same persistent audience output. No extra Browser Source, scene or Project press is needed.
- **Stop projection**: stops automatic audience-output updates but preserves the last published
  audience output on screen. Later selections update only the internal preview. Press **Project**
  again to publish the current selection and reactivate projection mode.
- **Clear output**: explicitly clears/blanks the audience output. This is separate from stopping
  projection.
- **Delivery status**: ORIENS shows whether the audience display acknowledged a published message
  (for example “Published — waiting for audience display acknowledgement” vs “Delivered”). A
  message being sent is never reported as received without the display's acknowledgement.
- **App updates**: a downloaded update waits in the background and never interrupts a service.
  The control panel shows **Apply update** when one is ready. While projection mode is active the
  button is disabled — stop projection first. Applying the update reloads only the control panel
  once; the audience output keeps showing the current content and restores the latest persisted
  output when reloaded. First installation happens automatically without a prompt.
- **ORIENS never changes OBS scenes or triggers transitions.** OBS Studio is solely responsible
  for scene selection and transitions; ORIENS Project is not an OBS transition.
- **Controls**: the internal preview and Home page offer **Project**, **Stop projection**,
  **Clear output** and **Clear preview** (internal preview only). Quick Actions offer `Previous` /
  `Next`, Fullscreen / Lower Third and the same projection controls, plus **Output** / **Full
  screen**. There are no app-level Blank, Hide, Show, Clear Live or Send to Live controls.
- **Keyboard shortcuts** (when not typing in a field): `→`/`PageDown` next slide, `←`/`PageUp`
  previous slide, `Space` next slide, `Enter` Project the selected content, `F` full-screen
  output. `B` and `H` do nothing and never modify the audience output or OBS scenes.
- **Enter and Bible entry**: in Bible autocomplete, `Enter` first accepts the highlighted
  suggestion and performs no second action. Once the Bible reference is resolved and selected,
  `Enter` opens it in the internal preview; press Project to publish it.

## Service programme

Create a programme for a Sunday service, midweek service, prayer meeting, special programme,
conference, convention or custom type. Set the title, date and start time, then add items:
service sections, hymns, Bible readings, prayer points, sermons, announcements, testimonies,
speakers, the announcement ticker, or custom text. Drag items (or use the arrows) to reorder.
Click **Preview** on an item to select it in the internal preview. For speaker items you can also prepare
the lower-third card; for the ticker item you can start/stop the ticker. Mark one programme as
**Active** so the Dashboard and add-to-programme buttons use it. ORIENS never sends programme
items directly to Live; take approved content Live with OBS Studio's OBS Studio scene controls.

## Bible

- ORIENS opens with the **King James Version (KJV)** as the default translation. Thirteen
  public-domain translations are bundled and work offline: KJV, WEB, ASV, WEBSTER, YLT, DARBY,
  DRA, BBE, GNV, RV, BSB, MSB and WMB. See [BIBLE_TRANSLATIONS.md](BIBLE_TRANSLATIONS.md) for
  sources and licensing conditions.
- Switch translations at any time with the **Active translation** dropdown or the abbreviation
  chips. The translation details panel shows its name, abbreviation, language, verse count,
  licence, copyright notice, source links and any territorial or trademark notices (for example
  the KJV UK Crown letters patent restriction).
- **Reference input & keyboard workflow**: type the first three letters of a book (e.g. `Joh`) to
  see matching books vertically, choose one with ↑ ↓ and Enter (or click). In book autocomplete,
  `Enter` first accepts the highlighted suggestion and performs no second action. Then type the
  chapter number and press **Space** to move to verse entry, type the verse number and press
  **Space** to move to ending-verse entry (for a range), type the ending verse, and press
  **Enter** to prepare and publish the passage to the internal preview — e.g. `John 3:16` or
  `John 3:16-17`. Space never inserts a stray space during the workflow; you can still paste or
  type a full reference like `John 3:16-18` or `Psalm 23`. Use the horizontal book strip below the
  input to pick a book without typing its full name. Select chapter, **From verse** and **To
  verse**, or **Send to Preview** when ready. `Enter` never sends content directly to Program.
- **Search text**: switch to the **Search text** tab to search the full text of the active
  translation. All words must match (case-insensitive); wrap a phrase in double quotes for exact
  wording (e.g. `"still waters"`). Each result shows its reference and text with **Open** (jumps to
  the passage) and **Present** (prepares that verse in internal preview immediately).
- Styling (reference highlighting and position, typography, background image/video with opacity,
  blur, scaling, positioning, overlay and video controls, plus animation) is configured in
  **Settings → Bible** so the production panel stays uncluttered.
- Projected scripture slides carry the Bible reference in the reference colour and the translation
  name in the footer (e.g. `KJV · King James Version`).
- Import additional translations you are licensed to use with **Import translation** (see
  [BIBLE_IMPORT.md](BIBLE_IMPORT.md)), or use **Manual passage** to paste text and project it
  without importing anything. Imported translations can be exported or removed; bundled ones are
  read-only.

## Hymns & Songs

- Search or filter by collection; select a hymn to edit its title, author, composer, collection,
  tags, verses and optional refrain, and structured lyric sections (**Verse 1**, **Chorus**,
  **Refrain**, **Bridge** …) kept in the exact order written.
- Tick the verses/sections to include, whether to include the refrain, and whether to include a
  title slide showing credits. Long verses split across slides automatically.
- Click **Present selected** or a slide preview to prepare it in internal preview. Selecting a hymn or
  navigating its lyric sections updates the internal preview only — OBS Studio's own OBS Studio scene controls
  transition controls when it goes Live.
- Multi-part hymns show an outlined **part indicator** (e.g. `3/6`) at the bottom-right of the
  audience presentation; single-part hymns do not. Navigation is always operator-controlled — there
  is no automatic progression.
- To prepare a worship or choir session, tick hymns in the library list to build a **worship /
  choir set**, then **Preview set** or **Save as presentation**.
- Use **Import JSON** / **Export** for hymn collection JSON files, or **Import (.docx / .txt)** to
  import a Word or text file with lyric section labels. Only add lyrics you are licensed to use.

## Choir Lyrics

Choir Lyrics is a dedicated manual line-by-line presentation workspace, separate from Hymns &
Songs. It is intended for choir operators displaying lyrics during a performance.

- Create a choir lyric set with a title and one lyric line per row (or import a .docx/.txt file;
  every line break becomes a separate presentation line).
- Selecting a set prepares the first line in the internal preview. Use **Previous line** and
  **Next line** to move one line at a time; only the currently selected line is displayed in the
  audience output.
- There is no automatic progression, no scrolling ticker, no auto-cycling animation and no
  part-number indicator. The operator decides when to advance. Editing lyrics does not trigger an
  OBS transition and never modifies Program.
- Supports the shared **Fullscreen** and **Lower Third** presentation modes through the Preview
  panel format switch.

## Prayers

- Create and manage prayer items with a title, prayer text, optional explicit **prayer parts**
  (separate parts with a blank line), scripture reference and Bible text. Edit existing prayers,
  duplicate, reorder, search, delete and preserve all records.
- Selecting a prayer prepares it in the internal preview; **Save & preview** in the editor does both
  at once. Long or multi-part prayers split into slides automatically when no explicit parts are
  given.
- Multi-part prayers show an outlined **part indicator** (e.g. `1/4`, `2/4`, `3/4`, `4/4`) at the
  bottom-right of the audience presentation. Single-part prayers show no indicator.
- When a prayer is prepared, the Selected prayer card shows the current part and **Previous part**
  / **Next part** controls. Navigation always updates the internal preview only; there is no
  automatic progression and no Send to Live control.
- Supports **Fullscreen** and **Lower Third** modes; use **Add to programme** to include a prayer
  in the active service programme. **Import (.docx / .txt)** is available for prayer documents.

## Announcements & urgent scrolling text

- Create announcements with a title, description, date, optional expiry date, image, optional
  explicit **parts** (each part is its own slide) and optional **urgent scrolling text**.
- Selecting an announcement prepares it in the internal preview; navigating its parts updates OBS
  Preview only. Multi-part announcements show an outlined part indicator (e.g. `2/5`) at the
  bottom-right; single-slide announcements do not.
- **Urgent Announcement** and **Scrolling Text** are integrated: an urgent announcement's scrolling
  text feeds the ticker and can be prepared directly with **Urgent scrolling preview**. Scrolling
  text is not a disconnected standalone feature and never triggers an OBS transition or modifies
  Program.
- The independent ticker also supports custom text, choosing whether to include urgent
  announcements, and styling its speed, font size, colours, opacity and position in
  **Settings → Ticker**. Changes appear in Preview without interrupting the slide.
- Use **Add to programme** to add an announcement to the active programme, and
  **Import (.docx / .txt)** to import announcements preserving parts, detail rows and scrolling
  text.

## Speakers & lower thirds

Add a speaker with name, title/position, optional description and a photo (upload or choose from
the media library). Selecting a speaker or clicking **Preview lower third** prepares the speaker
card in the shared Preview and publishes it to the internal preview only. **Clear preview** removes
it from Preview. There are no lower-third actions that modify Live or OBS Program.

Under **Elements & layout**, use presets (**Pastor name only**, **Photograph only**, **Name and
title**, **Photo, name and title**) or toggle photo, name, title and description independently to
build a custom layout. Choose **Bar**, **Card** or **Minimal** style. The page preview reflects your
changes.

### Pastor Name, Title & Image sizing (Settings → Pastor Card)

The complete Pastor Name, Title & Image composition (image, name, title, container, internal
spacing and position) is resized from the dedicated **Settings → Pastor Card** section, not inside
the production panel:

- **Overall card scale**, **card width (%)**, **card height (%)**, **card maximum width/height (%)**,
  optional **aspect-ratio lock**, horizontal/vertical position, offsets and internal padding/spacing.
- **Image** width, height, aspect lock, fit (cover/contain/fill), position, border radius and shape
  (circle/rounded/square) without distorting the photograph.
- **Text** name font size/weight/colour, title font size/weight/colour, alignment and line spacing.
- A **live visual preview** uses the same canvas scaling and renderer as the presentation, so the
  card size shown matches Preview and the OBS browser-source output at any supported display
  resolution. All sizing persists across reloads and is independent of the Bible, Prayers,
  Announcements, Hymns, Notes and Testimony settings.

## Notes

Notes is the consolidated home for general service notes and Sermon Notes functionality. Each
note contains **exactly four content sections**:

1. **Heading** — the note heading.
2. **Notes** — the note body text.
3. **Scriptural References** — one or more scripture references shown in their own section.
4. **Independent styles** — Heading, Notes and Scriptural References each have independent
   typography, colour and alignment controls in **Settings → Notes → Notes section styles**.
   Changing one section never alters the other two.

Selecting a note prepares it in the internal preview; editing refreshes Preview and internal preview
without ever modifying Program. Notes support **Lower Third** (default) and **Fullscreen** modes
via the Preview format switch. Use **Import (.docx / .txt)** to import notes preserving heading,
notes and references.

### Sermon notes (consolidated into Notes)

The **Sermon notes** tab inside Notes provides the full Sermon Notes workflow: create a sermon
with title, speaker and date, add sections with headings, formatted notes and Bible references,
choose which sections to present, prepare them in the internal preview and add them to the active
programme. Formatting supports `**bold**`, `*italic*`, `# Heading` and `- bullet`; Bible
references typed in the text are detected and shown in the configured reference colour. Existing
Sermon records are preserved. Sermon notes are opened from the **Sermon notes** tab inside Notes;
the legacy `#/sermon-notes` route opens that tab directly.

## Testimony

Testimony is a full production feature alongside Bible, Prayers, Announcements, Hymns and Notes.

- Create a testimony with an optional **title**, **testifier’s name**, **content**,
  **scripture reference** and **image**; optional fields can be left empty. Keep private operator
  notes in the private field — they are never projected.
- Each testimony becomes one or more numbered fullscreen slides (title slide plus readable content
  slides) with the reference outlined slide number at the bottom right.
- Selecting a testimony previews only that testimony; editing it updates the same Preview deck and
  keeps the active slide. Select individual slides, preview them in **Testimony Preview**, then
  press **Enter** or **internal preview** to publish them to the internal preview. OBS Studio's Studio
  Mode controls when content goes Live.
- Each row's **Add to programme** action adds that specific testimony to the active programme.
- Search, duplicate, reorder and delete testimonies from the list. **Add to programme** inserts the
  testimony into the active service programme.
- Testimony styling (typography, background, layout, outlined slide number, animation) is
  configured independently in **Settings → Testimony** and never changes Notes settings. Older
  documented testimonies keep their explicitly chosen projected content list.

## Media library

Upload images, logos, backgrounds, videos, documents, speaker photos and assets (drag-and-drop or
**Choose files**; up to 250 MB each). Use the **Upload as** selector or auto-detect. Duplicate files
(same content) are reused automatically. Search, filter by category, preview, rename, change
category and add tags. Uploaded assets can be selected from announcements, speakers, testimonies,
slide editors and theme backgrounds.

## Presentations

- **New presentation** creates a deck. In the editor, add slides manually (Title, Content,
  Scripture, Hymn, Announcement, Prayer, Media, Blank), edit any field in **Edit slide**, duplicate
  or delete slides, and reorder with drag-and-drop or the arrows.
- **Add from library** generates slides automatically from a hymn (choose verses/refrain/title), a
  Bible passage (from your loaded translation or pasted text), a prayer point, an announcement,
  sermon sections, a testimony (privacy rules apply) or a speaker.
- Click **Present** to prepare the deck in internal preview from the selected slide, or **Present this
  slide** in the preview.
- Each slide can override alignment, vertical position, font, colours and background. Text bodies
  support the same formatting as sermon notes.

## Settings

- **General** — operator interface theme (Dark Mode or the church-website warm parchment Light
  Mode; independent from the OBS presentation theme), presentation themes and global background,
  colour and typography controls.
- **Presets** — saved presentation configurations (Sunday Service, Midweek Service, CHOP, Special
  Programme, Custom): create, rename, edit, duplicate, apply and delete presets.
- **Pastor Card** — complete sizing and appearance for the Pastor Name, Title & Image lower third
  (overall scale, width/height, maximums, aspect lock, positioning, padding/spacing, image and text
  controls) with an immediate live visual preview at the configured canvas resolution.
- **Bible / Prayers / Announcements / Hymns / Notes / Testimony / Choir Lyrics** — independent
  presentation appearance for each feature: typography, background (broadcast graphic, solid
  colour, gradient, uploaded image or video with opacity, blur, scaling, positioning, overlay and
  video controls), layout and positioning, reference highlight styles (Bible and Prayers — the
  reference is always bold), the outlined bottom-right slide number (Announcements, Hymns, Notes
  and Testimony), the Notes lower-third layout and the Notes section styles (Heading, Notes,
  Scriptural References).
- **Animations** — per-feature fade, slide, zoom, dissolve or none, with duration, direction,
  easing and whether the animation applies to every slide or only when presentation content
  changes.
- **General** also contains display resolution/aspect ratio and the default slide layout.
- **OBS output** — the two OBS URLs (Control Panel and single Audience Output Browser Source),
  optional read-only OBS WebSocket diagnostics (never used for publishing), optional local relay
  URL for static hosting such as Vercel, and the two-URL setup guide.
- **Ticker** — ticker appearance settings (speaker lower-third appearance and sizing are in Pastor Card).
- **Data & backup** — library overview, export/import full backup, restore default settings.

The internal preview shows the currently selected content using the current theme; the audience
output changes only when Project is pressed or projection mode is active.

## Backups and portability

- **Export backup** downloads a JSON file with all libraries, settings, presentations, programmes,
  imported translations and (optionally) media up to 20 MB per file. Larger media is listed as
  skipped.
- **Import backup** replaces all current data on this device (after confirmation) and restores
  saved media and translations.
- Hymn collections have their own import/export on the Hymns page; Bible translations can be
  exported on the Bible page; announcements can be exported as JSON on the Announcements page.
- Word (.docx) and text (.txt) import is available on Notes, Prayers, Announcements, Hymns and
  Choir Lyrics. Imported content is previewed and editable before saving; existing records are
  never overwritten and conflicts are reported.
