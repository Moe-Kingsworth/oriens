# ORIENS user guide

This guide is for operators running a service. No programming knowledge is required.

## Getting ready

1. Start ORIENS (see the README). Open the operator dashboard in your browser.
2. For OBS workflows, enable **Studio Mode** in OBS Studio (it has its own Preview and Program
   panes) and set up the OBS Preview source in **Settings → OBS output** (see
   [OBS_INTEGRATION.md](OBS_INTEGRATION.md)). For browser-only workflows, click **Output** (or
   **Full screen**) to open the audience screen in a second window.
3. Check the status chips in the dock header: the broadcast/output status of OBS Program, the
   audience output status and the OBS connection status (shows **OBS On** when connected).

All changes are saved automatically on this device (browser storage). Use **Settings → Data &
backup → Export backup** regularly to keep a copy.

## Preparing a live service

ORIENS prepares content and publishes it to **OBS Studio Preview**. OBS Studio's native Studio
Mode transition is what takes content from Preview to Program (Live). ORIENS never sends content
directly to Live, never changes the OBS Program scene or its sources, and never triggers an OBS
transition.

- **Dock**: the compact control header shows ORIENS branding, output status, audience output and
  OBS connection chips, and pill tabs for every module. The Dock page shows the 16:9 Preview
  (published only to OBS Preview), read-only status rows for what is currently on OBS Program
  (on-screen content and lower third), the active service programme (click an item to prepare it
  in OBS Preview), up-next Preview slide, OBS Studio Preview controls and the speaker lower-third
  card. It is designed to fit a narrow OBS **Docks → Custom Browser Docks** panel.
- **Preparing anything**: open a library item (hymn, Bible passage, prayer point, sermon section,
  announcement, testimony, speaker) or a programme item and click **Preview** / **Present** /
  **Send to Preview**. It loads into the shared Preview and is published to OBS Studio Preview;
  use **Next/Previous** to move through its slides.
- **Controls**: `Next`, `Previous`, `OBS Preview` (publish the prepared Preview to OBS Studio
  Preview), `Discard` / `Clear preview` (clears only Preview), `Output` (open window) and
  `Full screen`. There are no app-level Blank, Hide, Show, Clear Live or Send to Live controls.
- **Keyboard shortcuts** (when not typing in a field): `→`/`PageDown` next Preview slide,
  `←`/`PageUp` previous Preview slide, `Enter` publish the selected Preview content to OBS
  Studio Preview, `F` full-screen output. Arrow and page keys publish the resulting selection to
  OBS Preview. `B` and `H` do nothing — no shortcut modifies Live or OBS Program.
- **Enter and Bible entry**: in Bible autocomplete, `Enter` first accepts the highlighted
  suggestion and performs no second action. Once the Bible reference is resolved and selected,
  `Enter` prepares and publishes that passage to OBS Studio Preview. `Enter` never sends content
  directly to Program.
- **Taking content Live**: review the prepared content in OBS Studio's Preview pane, then use
  OBS Studio's own Studio Mode transition to move it to Program.
- **Studio Mode is required for OBS Preview**: ORIENS only sets up, updates, refreshes or assigns
  its OBS Preview source while OBS Studio Mode is enabled. If Studio Mode is disabled in OBS
  Studio, ORIENS refuses the operation without changing any scene or source and shows a message
  asking you to enable Studio Mode in OBS Studio. ORIENS never enables Studio Mode itself and
  never falls back to the old current-scene Browser Source workflow.

## Service programme

Create a programme for a Sunday service, midweek service, prayer meeting, special programme,
conference, convention or custom type. Set the title, date and start time, then add items:
service sections, hymns, Bible readings, prayer points, sermons, announcements, testimonies,
speakers, the announcement ticker, or custom text. Drag items (or use the arrows) to reorder.
Click **Preview** on an item to prepare it in OBS Preview. For speaker items you can also prepare
the lower-third card; for the ticker item you can start/stop the ticker. Mark one programme as
**Active** so the Dashboard and add-to-programme buttons use it. ORIENS never sends programme
items directly to Live; take approved content Live with OBS Studio's Studio Mode transition.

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
  **Enter** to prepare and publish the passage to OBS Studio Preview — e.g. `John 3:16` or
  `John 3:16-17`. Space never inserts a stray space during the workflow; you can still paste or
  type a full reference like `John 3:16-18` or `Psalm 23`. Use the horizontal book strip below the
  input to pick a book without typing its full name. Select chapter, **From verse** and **To
  verse**, or **Send to Preview** when ready. `Enter` never sends content directly to Program.
- **Search text**: switch to the **Search text** tab to search the full text of the active
  translation. All words must match (case-insensitive); wrap a phrase in double quotes for exact
  wording (e.g. `"still waters"`). Each result shows its reference and text with **Open** (jumps to
  the passage) and **Present** (prepares that verse in OBS Preview immediately).
- Styling (reference highlighting and position, typography, background image/video with opacity,
  blur, scaling, positioning, overlay and video controls, plus animation) is configured in
  **Settings → Bible** so the production panel stays uncluttered.
- Projected scripture slides carry the Bible reference in the reference colour and the translation
  name in the footer (e.g. `KJV · King James Version`).
- Import additional translations you are licensed to use with **Import translation** (see
  [BIBLE_IMPORT.md](BIBLE_IMPORT.md)), or use **Manual passage** to paste text and project it
  without importing anything. Imported translations can be exported or removed; bundled ones are
  read-only.

## Hymns & choir ministration

- Search or filter by collection; select a hymn to edit its title, author, composer, collection,
  tags, verses and optional refrain.
- Tick the verses to include, whether to include the refrain after each verse, and whether to
  include a title slide showing credits. Long verses split across slides automatically.
- Click **Present selected** to prepare it in OBS Preview.
- To prepare a worship or choir session, tick hymns in the library list to build a **worship /
  choir set**, then **Present set** or **Save as presentation**.
- Use **Import** and **Export** for hymn collection JSON files. Only add lyrics you are licensed
  to use.

## Prayer points & intercessions

Five default categories are provided: **Intercession 1** to **Intercession 5**. Rename any
category to fit your service (no weekday names are assumed). Add prayer points with a title,
description/prayer guide, Bible reference and scripture text. Use **Present** to prepare a point
in OBS Preview (long descriptions and scriptures split into multiple slides automatically);
**Save & present** in the editor does both at once. Use the calendar button to add a point to the
active programme.

## Announcements & ticker

- Create announcements with a title, description, date, optional expiry date and optional image.
  Mark an announcement **Urgent** to include it in the ticker.
- **Present announcement** prepares it in OBS Preview; **Add to programme** adds it to the active
  programme.
- **Scrolling announcement ticker** is independent of the current slide. Enable it, write custom
  text, choose whether to include urgent announcements, and style its speed, font size, colours,
  opacity and position. Changes appear on the output immediately without interrupting the slide.

## Speakers & lower thirds

Add a speaker with name, title/position, optional description and a photo (upload or choose from
the media library). Selecting a speaker or clicking **Preview lower third** prepares the speaker
card in the shared Preview and publishes it to OBS Studio Preview only. **Clear preview** removes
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

## Sermon notes

Create a sermon with title, speaker and date, then add sections. Each section has a heading, notes
and optional Bible references. Notes support lightweight formatting:

- `**bold**`, `*italic*`
- `# Heading` / `## Heading`
- `- bullet`
- Bible references typed in the text (e.g. `John 3:16`, `Romans 8:28-30`) are detected and shown in
  the configured scripture reference colour.

Choose which sections to present (and whether to include the sermon title slide). Long sections
split across multiple slides with formatting preserved. **Add to programme** inserts the sermon
into the active programme.

## Testimony

Testimony is a full production feature alongside Bible, Prayers, Announcements, Hymns and Notes.

- Create a testimony with an optional **title**, **testifier’s name**, **content**,
  **scripture reference** and **image**; optional fields can be left empty. Keep private operator
  notes in the private field — they are never projected.
- Each testimony becomes one or more numbered fullscreen slides (title slide plus readable content
  slides) with the reference outlined slide number at the bottom right.
- Selecting a testimony previews only that testimony; editing it updates the same Preview deck and
  keeps the active slide. Select individual slides, preview them in **Testimony Preview**, then
  press **Enter** or **OBS Preview** to publish them to OBS Studio Preview. OBS Studio's Studio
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
- Click **Present** to prepare the deck in OBS Preview from the selected slide, or **Present this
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
- **Bible / Prayers / Announcements / Hymns / Notes / Testimony** — independent presentation
  appearance for each feature: typography, background (broadcast graphic, solid colour, gradient,
  uploaded image or video with opacity, blur, scaling, positioning, overlay and video controls),
  layout and positioning, reference highlight styles (Bible and Prayers — the reference is always
  bold), the outlined bottom-right slide number (Announcements, Hymns, Notes and Testimony), and
  the Notes lower-third layout.
- **Animations** — per-feature fade, slide, zoom, dissolve or none, with duration, direction,
  easing and whether the animation applies to every slide or only when presentation content
  changes.
- **OBS output** — display resolution/aspect ratio, default slide layout, OBS Studio connection
  (connection details and Preview-source setup/status only; no Program-scene source controls),
  Preview and audience output URLs, optional live relay URL for static hosting such as Vercel, and
  guide.
- **Lower 3rd & ticker** — ticker appearance settings (speaker lower-third appearance and sizing are in Pastor Card).
- **Data & backup** — library overview, export/import full backup, restore default settings.

The preview panel shows the current output, the selected feature’s live Preview content, or a
sample slide using the current theme.

## Backups and portability

- **Export backup** downloads a JSON file with all libraries, settings, presentations, programmes,
  imported translations and (optionally) media up to 20 MB per file. Larger media is listed as
  skipped.
- **Import backup** replaces all current data on this device (after confirmation) and restores
  saved media and translations.
- Hymn collections have their own import/export on the Hymns page; Bible translations can be
  exported on the Bible page; announcements can be exported as JSON on the Announcements page.
