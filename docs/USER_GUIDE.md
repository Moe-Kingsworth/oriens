# ORIENS user guide

This guide is for operators running a service. No programming knowledge is required.

## Getting ready

1. Start ORIENS (see the README). Open the operator dashboard in your browser.
2. Click **Output** (or **Full screen output**) to open the audience screen in a second window,
   or set up OBS (see [OBS_INTEGRATION.md](OBS_INTEGRATION.md)).
3. Check the status chips in the dock header: **LIVE / BLANK / OFF AIR**, the audience output
   status and the OBS connection status (shows **OBS On** when connected).

All changes are saved automatically on this device (browser storage). Use **Settings → Data &
backup → Export backup** regularly to keep a copy.

## Running a live service

- **Dock**: the compact control header shows ORIENS branding, broadcast state, audience output
  and OBS connection chips, and pill tabs for every module. The Dock page shows the 16:9 live
  preview, active output rows (on screen and lower third) with hide/clear and **Clear all**
  actions, the active service programme (click an item to preview it before **Send to output**),
  up-next preview, OBS Studio controls and the speaker lower-third card. It is designed to fit
  a narrow OBS **Docks → Custom Browser Docks** panel.
- **Presenting anything**: open a library item (hymn, Bible passage, prayer point, sermon section,
  announcement, testimony, speaker) or a programme item and click **Present**. It becomes the live
  queue; use **Next/Previous** to move through its slides.
- **Controls**: `Next`, `Previous`, `Blank` (black screen), `Hide` / `Show`, `Output` (open window),
  `Full screen`, and `Clear`.
- **Keyboard shortcuts** (when not typing in a field):
  `→`/`PageDown` next, `←`/`PageUp` previous, `B` blank, `H` hide/show, `F` full-screen output.
- **Hide vs Blank**: Blank covers everything in black. Hide removes the slide and makes the output
  canvas transparent for OBS (the ticker and lower third can remain visible). In a browser output
  window, use Blank if you want black.

## Service programme

Create a programme for a Sunday service, midweek service, prayer meeting, special programme,
conference, convention or custom type. Set the title, date and start time, then add items:
service sections, hymns, Bible readings, prayer points, sermons, announcements, testimonies,
speakers, the announcement ticker, or custom text. Drag items (or use the arrows) to reorder.
Click **Present** on an item to send it live; for speaker items you can also show the lower third;
for the ticker item you can start/stop the ticker. Mark one programme as **Active** so the
Dashboard and add-to-programme buttons use it.

## Bible

- ORIENS opens with the **King James Version (KJV)** as the default translation. Thirteen
  public-domain translations are bundled and work offline: KJV, WEB, ASV, WEBSTER, YLT, DARBY,
  DRA, BBE, GNV, RV, BSB, MSB and WMB. See [BIBLE_TRANSLATIONS.md](BIBLE_TRANSLATIONS.md) for
  sources and licensing conditions.
- Switch translations at any time with the **Active translation** dropdown or the abbreviation
  chips. The translation details panel shows its name, abbreviation, language, verse count,
  licence, copyright notice, source links and any territorial or trademark notices (for example
  the KJV UK Crown letters patent restriction).
- **Browse**: pick a book from the Old or New Testament grid, or type its name / first three
  letters in the search box (press Enter to select the first match). Use **Reference jump** for
  references like `John 3:16-18` or `Psalm 23`. Select chapter, **From verse** and **To verse**,
  then **Project passage**. Verse selectors list the verses that actually exist in the active
  translation (omitted verses such as Matthew 17:21 in some translations are hidden).
- **Search text**: switch to the **Search text** tab to search the full text of the active
  translation. All words must match (case-insensitive); wrap a phrase in double quotes for exact
  wording (e.g. `"still waters"`). Each result shows its reference and text with **Open** (jumps to
  the passage) and **Present** (projects that verse immediately).
- Adjust **Scripture display** (layout, font, size, colours, alignment, position) before
  presenting — it updates the preview.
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
- Click **Present selected**.
- To prepare a worship or choir session, tick hymns in the library list to build a **worship /
  choir set**, then **Present set** or **Save as presentation**.
- Use **Import** and **Export** for hymn collection JSON files. Only add lyrics you are licensed
  to use.

## Prayer points & intercessions

Five default categories are provided: **Intercession 1** to **Intercession 5**. Rename any
category to fit your service (no weekday names are assumed). Add prayer points with a title,
description/prayer guide, Bible reference and scripture text. Use **Present** to project a point
(long descriptions and scriptures split into multiple slides automatically); **Save & present** in
the editor does both at once. Use the calendar button to add a point to the active programme.

## Announcements & ticker

- Create announcements with a title, description, date, optional expiry date and optional image.
  Mark an announcement **Urgent** to include it in the ticker.
- **Present announcement** projects it; **Add to programme** adds it to the active programme.
- **Scrolling announcement ticker** is independent of the current slide. Enable it, write custom
  text, choose whether to include urgent announcements, and style its speed, font size, colours,
  opacity and position. Changes appear on the output immediately without interrupting the slide.

## Speakers & lower thirds

Add a speaker with name, title/position, optional description and a photo (upload or choose from
the media library). Click **Show lower third** to display the graphic over the presentation;
**Hide lower third** removes it.

Under **Elements & layout**, use presets (**Pastor name only**, **Photograph only**, **Name and
title**, **Photo, name and title**) or toggle photo, name, title and description independently to
build a custom layout. Choose **Bar**, **Card** or **Minimal** style. Adjust panel, name, title and
accent colours, font size, corner radius and horizontal position. The live preview reflects your
changes.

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

## Testimonies

Two separate workflows:

- **Ordinary testimony** — enter the testifier's name and private details for the operator. On
  screen, **only** `TESTIMONY` and the name are shown; the details are never projected.
- **Documented testimony** — enter the name and private details, upload private documents and
  supporting images, and preview documents for the operator. Nothing is shown publicly unless you
  explicitly add it to **Projected content**: a title card, a text excerpt you type, or an image
  you choose. Present with **Present projected content**.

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
- Click **Present** to project from the selected slide, or **Present this slide** in the preview.
- Each slide can override alignment, vertical position, font, colours and background. Text bodies
  support the same formatting as sermon notes.

## Settings

- **Appearance** — theme presets, background colour/image, font colour, scripture reference colour,
  accent colour, font family, font size, alignment, line spacing, vertical position and padding.
- **Display & layouts** — aspect ratio (16:9, 16:10, 4:3), resolution presets or custom width/height,
  and default layout for new slides.
- **Lower third & ticker** — appearance settings for lower thirds and the ticker (enable toggle).
- **OBS Studio** — connection settings and actions, audience output URL, optional live relay URL
  for static hosting such as Vercel (when using an OBS Browser Source), and connection guide.
- **Data & backup** — library overview, export/import full backup, restore default settings.

The **Live preview** panel shows the current output or a sample slide using the current theme.

## Backups and portability

- **Export backup** downloads a JSON file with all libraries, settings, presentations, programmes,
  imported translations and (optionally) media up to 20 MB per file. Larger media is listed as
  skipped.
- **Import backup** replaces all current data on this device (after confirmation) and restores
  saved media and translations.
- Hymn collections have their own import/export on the Hymns page; Bible translations can be
  exported on the Bible page; announcements can be exported as JSON on the Announcements page.
