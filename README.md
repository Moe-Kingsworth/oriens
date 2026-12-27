# ORIENS

**Proclaim His Word. Lead His Worship.**

ORIENS is an open-source church presentation and worship management system. It helps operators
run a live service from one clean control dashboard while projecting a separate, audience-facing
output in a browser window or an OBS Studio Browser Source.

![CI](https://github.com/Moe-Kingsworth/oriens/actions/workflows/ci.yml/badge.svg)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Highlights

- **OBS operator dock** — compact header with ORIENS branding and output/OBS status chips, pill
  tab navigation for every module, 16:9 Preview (published only to OBS Studio Preview), selectable
  programme list where items are prepared and published to OBS Studio Preview (then reviewed in
  OBS Studio and taken to Program only with OBS Studio's native Studio Mode transition), read-only
  Program status rows (on-screen content and lower third), Preview navigation and OBS Preview
  controls. The Dock never changes, hides, blanks, clears or replaces OBS Program content and
  never triggers an OBS transition. Sized for narrow OBS Browser Dock panels.
- **OBS Studio integration (optional)** — OBS WebSocket v5 connection with status indicator,
  automatic reconnection, and a scene-safe Preview-only browser-source setup/update/refresh that
  requires OBS Studio Mode to be enabled and never modifies a scene or source assigned to Program
  (including sources nested in Program groups). ORIENS never triggers the Preview-to-Program
  transition. ORIENS also works fully independently in a normal browser.
- **Service programme** — Sunday, midweek, prayer meetings, special programmes, conferences,
  conventions and custom service types. Sections, hymns, Bible readings, prayer points, sermons,
  announcements, testimonies, speakers and the ticker can be reordered (drag-and-drop or arrows),
  then prepared and published to OBS Studio Preview. OBS Studio's native Studio Mode transition
  controls when content goes from Preview to Program; ORIENS never triggers that transition.
- **Prayers** — a flat prayer list with title, prayer text, optional explicit prayer parts, Bible
  reference and scripture text (no forced categories, no CHOP schedules or date ranges). Create,
  edit, duplicate, reorder, delete and search; long or multi-part prayers split into readable
  slides with an outlined part indicator (1/4, 2/4 …) at the bottom-right. Operator-controlled
  part navigation; import .docx/.txt; published to OBS Studio Preview only.
- **Bible & scripture** — all 66 books with **13 bundled public-domain translations including the
  King James Version as the default**, working offline. Vertical book autocomplete from the first
  three letters, a horizontal book strip, and a keyboard-driven reference workflow: choose the
  book, type the chapter and press **Space** for the verse, press **Space** again for an optional
  ending verse, then **Enter** to fetch the passage (e.g. `John 3:16` or `John 3:16-17`). Space
  never inserts unwanted spaces or triggers unrelated shortcuts during reference entry. Also
  supports full-reference entry, verse ranges, **full-text search** (case-insensitive AND with
  quoted phrases), chapter navigation, instant translation switching, manual passage entry and
  dedicated **Settings → Bible** styling (reference highlight styles with visual previews, always
  bold reference, typography, background image/video with opacity, blur, scaling and overlay).
  Projected slides always show the Bible reference and translation name (e.g.
  `KJV · King James Version`). Each translation displays its name, abbreviation, source,
  copyright/licence and availability (`Bundled · offline` or `Imported`), plus any territorial or
  trademark notices. Churches can still import additional translations as JSON or text files.
- **Hymns & Songs** — add/edit/delete/search hymns, multiple verses and optional refrain plus
  structured lyric sections (Verse 1, Chorus, Refrain, Bridge … kept in written order), verse
  selection, slide-by-slide lyrics with a part indicator (3/6), title slides with credits,
  collections/tags, import/export of hymn collections and .docx/.txt import, and worship/choir
  sets (prepare a set or save it as a presentation). Five clearly labelled public-domain hymns are
  included as a starter library.
- **Choir Lyrics** — a dedicated manual line-by-line lyric workspace separate from Hymns/Songs:
  one lyric line per presentation step, explicit **Previous line** / **Next line** controls, and
  line selection. No automatic progression, no scrolling, no auto-cycling and no part-number
  indicator. Uses the shared OBS Studio Preview infrastructure and Fullscreen/Lower Third modes.
  Supports .docx/.txt import that preserves every line break.
- **Announcements & urgent scrolling text** — create/edit/delete announcements with dates, expiry
  dates, images, optional explicit announcement parts (part indicator 2/5 only for multi-part
  announcements), urgent flag and urgent scrolling text integrated into the urgent announcement
  behaviour. Scrolling text is part of urgent announcements (not a disconnected standalone
  feature); the independent ticker combines urgent announcements' scrolling text with optional
  custom text. Colours, speed, font size, opacity and position are configurable; update Preview
  without interrupting the current slide. Supports .docx/.txt import.
- **Speakers & lower thirds** — speaker photos from upload or the media library, name, ministerial
  title, description, independent show/hide toggles for every element, presets (pastor name only,
  photograph only, name and title, photo/name/title), and three layout styles (bar, card, minimal).
  The complete **Pastor Name, Title & Image** composition is resized in **Settings → Pastor Card**:
  overall card scale, independent card width/height, maximums, aspect-ratio lock, horizontal/vertical
  positioning, offsets, internal padding and spacing, image size/fit/position/radius/shape, and name
  and title font size/weight/colour/alignment/line spacing, with an immediate live visual preview.
  Sizing is canvas-relative and identical in Preview and the OBS output at every resolution.
- **Notes (with consolidated Sermon notes)** — consolidated home for service notes and useful
  Sermon Notes functionality. Each note contains exactly four sections: **Heading**, **Notes**,
  **Scriptural References** and **Independent styles** (each section has its own font, size,
  weight, line height, spacing, alignment, colour and transformation; editing one section never
  alters another). Notes are presented as lower thirds by default with an optional fullscreen
  format, outlined slide number, and the shared OBS Preview-only workflow. Sermon notes (markdown
  formatting, automatic Bible-reference detection, per-section selection, multi-slide splitting,
  add to programme) are available inside Notes as the **Sermon notes** tab, with existing Sermon
  records preserved; the standalone `/sermon-notes` route opens the Sermon notes tab inside
  Notes. Notes support .docx/.txt import preserving heading, notes and references.
- **Testimony** — a separate fullscreen production feature with an optional title, testifier’s
  name, content, scripture reference and image. Testimonies split into readable numbered slides,
  support individual slide selection, Preview/OBS Preview controls, search, duplicate, reorder and delete,
  and have independent styling in **Settings → Testimony**. Private operator notes are never
  shown in previews or output; legacy documented testimonies keep their explicit projected-content
  list.
- **Media library** — images, logos, backgrounds, videos, documents, speaker photos and assets;
  upload/drag-and-drop, search, category filters, preview, rename/tag, content-hash deduplication,
  file validation and a 250 MB per-file limit.
- **Presentations** — create presentations, add slides in eight layouts, edit, duplicate, delete and
  reorder slides (drag-and-drop or arrows), preview before preparing in OBS Preview, and
  auto-generate slides from Bible passages, hymns, prayer points, announcements, sermon notes,
  testimonies and speakers.
- **Preview / OBS Preview production system** — every feature prepares content in an independent
  Preview and publishes it to OBS Studio Preview; OBS Studio's native Studio Mode transition
  controls when content goes to Program (Live). ORIENS never triggers the transition, never sends
  content to Live, never changes the OBS Program scene, never modifies a Program source (including
  sources nested inside Program groups), and never blanks, hides, clears or replaces Program
  content. Preview and Live have separate states, clearing Preview never clears Live, and feature
  switching never replaces the current Live output. Navigation is a single grouped pill bar
  (Control, Content, Library, System) with one entry per workspace; the previous duplicate
  quick-access drawer and standalone Sermon Notes page were removed.
- **Global appearance, feature settings, presets & Light Mode** — a dedicated Settings page with
  sections for General, Presets, Bible, Prayers, Announcements, Hymns, Notes, Testimony, Choir
  Lyrics, Pastor Card, Animations and OBS output. Each feature’s typography, background (solid/gradient/uploaded image/video,
  opacity, blur, positioning, scaling, overlay, video speed/loop), layout, outlined slide number,
  reference highlighting and animation are configured independently. Saved presets include Sunday
  Service, Midweek Service, CHOP, Special Programme and Custom, and can be created, renamed,
  edited, duplicated, applied and deleted. Light Mode uses the church website’s warm parchment
  palette and is independent from the OBS presentation theme.
- **Backups & import/export** — full JSON backup with optional inline media and translations,
  hymn collection import/export, translation import/export, announcement export.
- **Accessible, responsive, offline-friendly** — local-first storage, keyboard shortcuts, labelled
  controls, focus styles, skip link and a responsive layout for tablets.

## Quick start

Requirements: **Node.js 20 or newer** (Node 22 is used in CI) and npm.

```bash
git clone https://github.com/Moe-Kingsworth/oriens.git
cd oriens
npm install

# Development (hot reload, live relay included)
npm run dev            # http://127.0.0.1:5173

# Production build + local server (live relay included)
npm run build
npm start              # http://127.0.0.1:4173
```

Open `http://127.0.0.1:4173/` for the operator dashboard. The audience output is served at
`http://127.0.0.1:4173/#/output` — open it in a second window (the **Output** / **Full screen**
buttons do this for you) or use it as an OBS Browser Source.

> Why a local server? The operator and the audience output are deliberately separate documents.
> The bundled Node server (and the Vite dev/preview servers) provide a small WebSocket relay at
> `/live` so an OBS Browser Source — which has its own browser storage — receives live slides,
> ticker, lower thirds and media. When the app is hosted as pure static files without the relay
> (e.g. Vercel), operator and output tabs in the same browser still sync via BroadcastChannel +
> localStorage; an OBS Browser Source uses the existing local relay through the optional
> **Live relay URL** setting. See [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md).

## Deploying to Vercel

ORIENS deploys as a static Vite site with no server, database or environment variables. The
included `vercel.json` sets the Vite framework, build command (`npm run build`), output directory
(`dist`), SPA rewrite and cache/security headers.

- **Operator / Dock:** `https://YOUR-VERCEL-DOMAIN/`
- **Audience / OBS Output:** `https://YOUR-VERCEL-DOMAIN/#/output` (same route — no duplicate page)

Direct navigation and refresh work on both routes (hash routing + SPA fallback). All 13 bundled
Bible translations are served from `/translations/*.json` on the same deployment and remain
offline-capable; KJV stays the default.

**Live relay on static hosting:** operator and same-browser output windows sync automatically.
An OBS Browser Source is a separate embedded browser, so on Vercel it needs a reachable relay:
run the existing relay with `npm start` on the OBS computer and set **Settings → OBS Studio →
Live relay URL** to `ws://127.0.0.1:4173`. Output URLs then include `?relay=…` automatically
(e.g. `https://YOUR-VERCEL-DOMAIN/#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173`). Chromium-based
browsers allow HTTPS pages to connect to loopback OBS WebSocket (`ws://127.0.0.1:4455`) and the
loopback relay; non-loopback `ws://` hosts are blocked as mixed content on HTTPS. No secrets or
OBS passwords belong in Vercel environment variables.

Full deployment, browser-limitation and verification details are in
[docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md).

## OBS integration in one minute

1. Run `npm run build && npm start` and open the operator dashboard.
2. In OBS Studio enable **Studio Mode** (it has its own Preview and Program panes) and choose the
   scene you use as Program.
3. In OBS Studio: **Tools → WebSocket Server Settings**, enable the server and note the port and
   password (OBS Studio 28+ / obs-websocket 5.x).
4. In ORIENS: **Settings → OBS Studio**, enter address/port/password and click **Connect to OBS**.
5. Click **Set up OBS Preview source** — ORIENS requires Studio Mode to be enabled and creates or
   updates a Browser Source named `ORIENS Presentation Preview` in a dedicated scene outside
   Program, sized to your configured display resolution and pointing at the Preview URL
   (`#/output?view=preview`), and makes that scene OBS's current Preview scene. Program is never
   modified.
6. Prepare content from the dashboard or any library, then press **Enter** (when not typing) or
   **OBS Preview** to publish it to OBS Studio Preview. Review it in OBS Studio, then use OBS
   Studio's own Studio Mode transition to take it to Program (Live).

ORIENS never changes the OBS Program scene, never modifies a source assigned to Program (including
sources nested in Program groups), never blanks, hides, clears or replaces Program content, and
never triggers the Preview-to-Program Studio Mode transition. OBS Studio alone controls that
transition. OBS is optional. Full details and troubleshooting are in
[docs/OBS_INTEGRATION.md](docs/OBS_INTEGRATION.md).

## Content import (Phase 2)

Notes, Prayers, Announcements, Hymns/Songs and Choir Lyrics accept **.docx** (Word) and **.txt**
uploads. The import dialog reads the file, parses the workspace structure (Note heading / notes /
references; Prayer parts and scripture; Announcement parts, detail rows and urgent scrolling text;
Hymn verses, choruses and section labels in written order; Choir Lyrics one line per row), shows a
preview for inspection and correction, validates each item and saves only after confirmation.
Existing records are never overwritten or discarded: conflicts with existing titles are reported
and imported items are added as new records with fresh IDs. Reading or parsing failures show a
clear message and leave the workspace unchanged.

## Preview keyboard shortcuts

Shortcuts are ignored while typing in a field or when a dialog is open.

| Key              | Action                                                                   |
| ---------------- | ------------------------------------------------------------------------ |
| `→` / `PageDown` | Next Preview slide — the resulting selection is published to OBS Preview |
| `←` / `PageUp`   | Previous Preview slide — published to OBS Preview                        |
| `Space`          | Next Preview slide (when not typing in a field)                          |
| `Enter`          | Publish the selected Preview content to OBS Studio Preview               |
| `F`              | Open full-screen audience output                                         |

`B` and `H` no longer blank or hide anything — no shortcut modifies the Live store or OBS Program.
Inside the Bible reference input the keys are handled by the reference workflow instead: `Space`
advances from chapter to verse (and from verse to ending verse), `Enter` first accepts a
highlighted autocomplete suggestion (with no second action), and once the reference is resolved
and selected `Enter` publishes that passage to OBS Studio Preview. `Enter` never sends content to
Program.

Output window: double-click or press `F` to toggle full screen.

## Bible and hymn licensing

### Bundled Bible translations (offline)

ORIENS bundles **13 complete English translations** from eBible.org's public-domain Verse Per Line
archives, stored locally in `public/translations/` and available offline:

| Abbr.   | Translation                        | Licence / condition                                                                                        |
| ------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **KJV** | King James Version (default)       | Public domain outside the UK; UK Crown letters patent restrict printing/importing printed copies in the UK |
| WEB     | World English Bible                | Public Domain; "World English Bible" is a trademark of eBible.org                                          |
| ASV     | American Standard Version (1901)   | Public Domain                                                                                              |
| WEBSTER | Noah Webster Bible (1833)          | Public Domain                                                                                              |
| YLT     | Young's Literal Translation (1898) | Public Domain                                                                                              |
| DARBY   | Darby Translation (1890)           | Public Domain                                                                                              |
| DRA     | Douay-Rheims 1899 American Edition | Public Domain; 66 protocanonical books only, Vulgate verse numbering                                       |
| BBE     | Bible in Basic English (1949/1964) | Public Domain in the United States per eBible.org                                                          |
| GNV     | Geneva Bible (1599)                | Public Domain (original spelling)                                                                          |
| RV      | Revised Version (1895)             | Public Domain                                                                                              |
| BSB     | Berean Standard Bible              | Public Domain (dedicated 30 April 2023 by BSB Publishing, LLC)                                             |
| MSB     | Majority Standard Bible            | Public Domain                                                                                              |
| WMB     | World Messianic Bible              | Public Domain; "World Messianic Bible" is a trademark of eBible.org                                        |

- No copyrighted translations are bundled. Copyrighted versions (NIV, ESV, NASB, NKJV, NLT, CSB,
  etc.) are excluded; churches may import them only with documented permission.
- Every bundled translation records its name, abbreviation, source URL and archive, archive
  SHA-256, retrieval date, copyright/licence text, territorial restrictions and trademark notices
  in `src/lib/bible/bundledCatalog.ts` and in each `public/translations/*.json` file.
- The KJV is the default translation and is selected on first run.
- Full licensing conditions, verification method and the future integration path for additional
  translations are in [docs/BIBLE_TRANSLATIONS.md](docs/BIBLE_TRANSLATIONS.md).
- Add or import further translations you are licensed to use as JSON or plain-text files — see
  [docs/BIBLE_IMPORT.md](docs/BIBLE_IMPORT.md).

### Hymn lyrics

Hymn lyrics are not included except five clearly labelled public-domain hymns (Amazing Grace, Holy
Holy Holy, Blessed Assurance, It Is Well with My Soul, To God Be the Glory). Add or import only
lyrics you are licensed to use.

## Data, privacy and external services

- All library data, settings and media are stored **locally in the browser** using IndexedDB. There
  is no account system, no telemetry, no analytics, no mandatory backend and no paid service.
- No external fonts, CDNs or network requests are used at runtime.
- The optional local relay server (`server/index.mjs` or the Vite dev/preview plugin) keeps only
  the latest live-state snapshot and a temporary in-memory media cache **for the lifetime of the
  server process**. Nothing is written by the relay to disk.
- Optional external dependency: **OBS Studio** with its WebSocket server (for integration) and/or a
  Browser Source. OBS is not required.
- Backups: inline media in a backup is limited to 20 MB per file; larger files are skipped and
  reported so backups stay manageable.

## Scripts

| Command                                   | Purpose                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `npm run dev`                             | Vite development server with live relay (port 5173)                         |
| `npm run build`                           | Typecheck and build the production bundle into `dist/`                      |
| `npm start`                               | Serve `dist/` with the live relay on port 4173 (`PORT`/`HOST` configurable) |
| `npm run preview`                         | Vite preview of the build with the live relay (port 4173)                   |
| `npm run lint`                            | ESLint                                                                      |
| `npm run format` / `npm run format:check` | Prettier write / check                                                      |
| `npm run typecheck`                       | TypeScript strict check                                                     |
| `npm run test`                            | Vitest test suite (run once)                                                |
| `npm run test:watch`                      | Vitest watch mode                                                           |
| `npm run check`                           | Lint, typecheck, test and build                                             |

## Project structure

```text
src/
  lib/                 Framework-free business logic
    bible/             66-book metadata, reference parsing, bundled catalogue/loader,
                       full-text search, translation import/lookup
    slides/            Slide generation from every library + programme resolution
    live/              Live-state snapshot builder, relay/BroadcastChannel sync, media relay
    obs/               Testable OBS WebSocket controller + obs-websocket-js adapter
    storage/           IndexedDB repository, in-memory test repository, data normalisation
    markdown / text    Lightweight formatting and slide chunking
    importExport       Backup and hymn collection import/export
  store/               Zustand stores (app data, live state, Bible translation, OBS, UI toasts)
  components/          Reusable UI, app shell, presentation stage (slide/lower third/ticker)
  pages/               Control (Dashboard), Programme, Presentations, Bible, Hymns, Choir Lyrics,
                       Prayers, Announcements, Notes, Testimonies, Speakers, Media, Settings, Output
public/translations/   Bundled offline Bible translation JSON files + SOURCES.md
scripts/               build-bundled-translations.mjs (verifiable download/extraction pipeline)
server/
  relay.mjs            Live WebSocket relay + media cache middleware
  index.mjs            Production static server with relay
tests/                 Vitest tests (business logic, bundled translations, persistence, OBS, relay, rendering)
docs/                  Architecture, OBS guide, Bible translations and import format, user guide
```

## Testing and quality

- `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` and `npm run build`
  are all expected to pass locally and are enforced by GitHub Actions (`.github/workflows/ci.yml`).
- The test suite covers slide generation and navigation/state transitions, ticker composition,
  Bible metadata/reference parsing, bundled translation catalogue/files/loading, KJV default and
  translation switching, verse retrieval, full-text search, translation-labelled slide projection,
  translation import/validation/lookup, persistence (IndexedDB + store reload), backup round-trips,
  hymn collection import/export, media validation and deduplication, the OBS controller
  (connection, reconnect/back-off, source creation/update, visibility, refresh) against a fake OBS
  socket, the live relay WebSocket protocol and media cache, OBS Preview scene safety (including
  native Studio Mode Preview/Program swaps and refusal when scene assignments cannot be verified),
  Phase 2 workspace behaviour (Notes sections and styles, Prayer/Announcement/Hymn part numbers,
  urgent scrolling text, manual Choir Lyrics, .docx/.txt import parsing and validation),
  and slide rendering (including testimony privacy).

## Known limitations

- **OBS WebSocket** behaviour is verified against a protocol-faithful fake socket in unit tests and
  in a headless Chromium HTTPS→loopback test against a fake OBS v5 JSON server; it has not been
  exercised against a running OBS Studio instance on Windows in this environment. The Browser
  Source path is verified end-to-end with an isolated browser context (including the deployed
  `?relay=` URL).
- **Static hosting (Vercel):** there is no `/live` relay on Vercel. Operator and same-browser
  output windows sync automatically via BroadcastChannel/localStorage; an OBS Browser Source
  (separate browser storage) needs the existing local relay configured in Settings → OBS Studio
  (see [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md)). From an HTTPS deployment,
  Chromium-based browsers allow direct OBS WebSocket connections only to loopback addresses
  (`127.0.0.1`/`localhost`); non-loopback `ws://` hosts are blocked as mixed content, and other
  browsers may block loopback too — use local `http://` mode in that case.
- The Live output queue is held in the operator tab's memory. Reloading the operator page clears
  the operator's Live output queue/status (all library data, settings and media persist locally).
  ORIENS cannot and does not modify the OBS Program scene or its sources.
- The relay's media cache is in memory only and resets if the server process restarts. The operator
  re-pushes media referenced by the live state automatically after the relay reconnects.
- Theme background images, speaker photos and announcement images support images; videos can be
  shown on media slides and as background-category media, not as the global theme background.
- In-browser document preview supports PDF, plain text/markdown and images. Other office document
  types (`.docx`, `.pptx`, `.xlsx`) can be uploaded and downloaded for use in an external viewer,
  but are not rendered inline.
- Bible data uses chapter verse arrays indexed from verse 1. Sparse text imports (e.g. importing
  only John 3:16) pad earlier verse positions with empty strings; bundled modern translations with
  omitted verses (e.g. Matthew 17:21) keep blank placeholders so numbering stays accurate and hide
  omitted verse numbers from selectors.
- The KJV is public domain outside the United Kingdom; UK Crown letters patent restrict printing or
  importing printed copies in the UK (shown in the app and documented in
  [docs/BIBLE_TRANSLATIONS.md](docs/BIBLE_TRANSLATIONS.md)). DRA follows Vulgate verse numbering and
  excludes deuterocanonical books/chapters, and BBE's public-domain status is documented as
  United States public domain per eBible.org.
- Bundled translation files total roughly 52 MB in `public/translations/` (copied to `dist/` on
  build) and are loaded lazily on first selection; the active translation is fetched locally and
  cached in memory.
- No service worker / installable PWA; ORIENS is served locally or from any static host (relay
  features require the local server).
- Backup export inline media is capped at 20 MB per file; very large media files must be kept
  alongside the backup or re-uploaded.
- Accessibility follows good practice (semantic landmarks, labels, focus styles, keyboard shortcuts,
  skip link), but has not yet been audited with assistive technology or automated axe checks.

## Documentation

- [User guide](docs/USER_GUIDE.md)
- [Architecture decisions](docs/ARCHITECTURE.md)
- [OBS integration](docs/OBS_INTEGRATION.md)
- [Vercel deployment and static-hosting guide](docs/VERCEL_DEPLOYMENT.md)
- [Bundled Bible translations and licensing](docs/BIBLE_TRANSLATIONS.md)
- [Bible translation import format](docs/BIBLE_IMPORT.md)
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md)

## License

MIT — see [LICENSE](LICENSE).
