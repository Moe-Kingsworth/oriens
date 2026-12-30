# ORIENS

**Proclaim His Word. Lead His Worship.**

ORIENS is an open-source church presentation and worship management system. It helps operators
run a live service from one clean control dashboard while projecting a separate, audience-facing
output in a browser window or an OBS Studio Browser Source.

![CI](https://github.com/Moe-Kingsworth/oriens/actions/workflows/ci.yml/badge.svg)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Highlights

- **OBS operator dock** — compact header with ORIENS branding and projection/output status chips,
  grouped workspace navigation, one internal control-panel preview and contextual Quick Actions.
  Selections update only the internal preview until **Project** is pressed; while projection mode
  is active, further selections (including across categories) automatically update the single
  persistent audience output. **Stop projection** preserves the last published output; **Clear
  output** is explicit. ORIENS never changes OBS scenes or triggers transitions.
- **OBS Studio integration (optional)** — OBS Studio needs only two URLs: the Control Panel and the
  single Audience Output Browser Source (`/#/output`). Ordinary publishing does not use OBS
  WebSocket, scene allocation, Program inspection or Studio Mode; OBS Studio is solely
  responsible for scene selection and transitions. WebSocket connection is optional read-only
  diagnostics.
- **Offline support** — a service worker precaches the app shell, built JS/CSS, locally bundled
  fonts, the audience output and all 13 bundled Bible translations; refreshing or opening routes
  offline works after one online visit. IndexedDB/local state, imports, media and local relay
  communication work without internet.
- **Service programme** — Sunday, midweek, prayer meetings, special programmes, conferences,
  conventions and custom service types. Sections, hymns, Bible readings, prayer points, sermons,
  announcements, testimonies, speakers and the ticker can be reordered (drag-and-drop or arrows),
  selected into the internal preview, and published with Project.
- **Prayers** — a flat prayer list with title, prayer text, optional explicit prayer parts, Bible
  reference and scripture text (no forced categories, no CHOP schedules or date ranges). Create,
  edit, duplicate, reorder, delete and search; long or multi-part prayers split into readable
  slides with an outlined part indicator (1/4, 2/4 …) at the bottom-right. Operator-controlled
  part navigation; import .docx/.txt; prepared in the internal preview; Project publishes to the audience output.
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
  indicator. Uses the internal preview and single audience output with Fullscreen/Lower Third modes.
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
  format, outlined slide number, and the shared internal-preview/projection workflow. Sermon notes (markdown
  formatting, automatic Bible-reference detection, per-section selection, multi-slide splitting,
  add to programme) are available inside Notes as the **Sermon notes** tab, with existing Sermon
  records preserved; the standalone `/sermon-notes` route opens the Sermon notes tab inside
  Notes. Notes support .docx/.txt import preserving heading, notes and references.
- **Testimony** — a separate fullscreen production feature with an optional title, testifier’s
  name, content, scripture reference and image. Testimonies split into readable numbered slides,
  support individual slide selection, internal preview and Project controls, search, duplicate, reorder and delete,
  and have independent styling in **Settings → Testimony**. Private operator notes are never
  shown in previews or output; legacy documented testimonies keep their explicit projected-content
  list.
- **Media library** — images, logos, backgrounds, videos, documents, speaker photos and assets;
  upload/drag-and-drop, search, category filters, preview, rename/tag, content-hash deduplication,
  file validation and a 250 MB per-file limit.
- **Presentations** — create presentations, add slides in eight layouts, edit, duplicate, delete and
  reorder slides (drag-and-drop or arrows), preview before preparing in the internal preview, and
  auto-generate slides from Bible passages, hymns, prayer points, announcements, sermon notes,
  testimonies and speakers.
- **Internal preview + single persistent audience output** — every feature selects content into
  one internal control-panel preview. Pressing **Project** publishes the selection to the single
  persistent audience output and activates projection mode; selecting anything else while active
  updates the same output automatically. Stopping projection preserves the last output; Clear
  output explicitly blanks it. The output is delivered over BroadcastChannel, the local relay and
  IndexedDB persistence with session identity, monotonic sequence numbers, timestamps, duplicate
  and stale-message rejection, `DISPLAY_HELLO`/`STATE_SYNC` recovery, state replay and
  `DELIVERY_ACK` delivery confirmation. ORIENS never calls OBS scene/transition methods.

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
> IndexedDB persistence; an OBS Browser Source uses the existing local relay through the optional
> **Local relay URL** setting. See [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md).

## Deploying to Vercel

ORIENS deploys as a static Vite site with no server, database or environment variables. The
included `vercel.json` sets the Vite framework, build command (`npm run build`), output directory
(`dist`), SPA rewrite and cache/security headers.

- **Operator / Dock:** `https://YOUR-VERCEL-DOMAIN/`
- **Audience / OBS Output:** `https://YOUR-VERCEL-DOMAIN/#/output` (same route — no duplicate page)

Direct navigation and refresh work on both routes (hash routing + SPA fallback). All 13 bundled
Bible translations are served from `/translations/*.json` on the same deployment and remain
offline-capable; KJV stays the default.

**Local relay on static hosting:** operator and same-browser output windows sync automatically.
An OBS Browser Source is a separate embedded browser, so on Vercel it needs a reachable relay:
run the existing relay with `npm start` on the OBS computer and set **Settings → OBS & output →
Local relay URL** to `ws://127.0.0.1:4173`. Output URLs then include `?relay=…` automatically
(e.g. `https://YOUR-VERCEL-DOMAIN/#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173`). Chromium-based
browsers allow HTTPS pages to connect to loopback OBS WebSocket (`ws://127.0.0.1:4455`) and the
loopback relay; non-loopback `ws://` hosts are blocked as mixed content on HTTPS. No secrets or
OBS passwords belong in Vercel environment variables.

Full deployment, browser-limitation and verification details are in
[docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md).

## Offline support

After one online visit, ORIENS works without internet: start ORIENS from your browser cache and
refresh offline, open the audience output, use all 13 bundled Bible translations, Bible search,
hymns, choir lyrics, prayers, announcements, notes/sermon notes, testimonies, speakers, custom
presentations, local media/imports, settings, internal preview and local relay projection. Only
inherently external services (e.g. external links) require internet. The production server and
service worker cache the app shell, built assets and fonts locally; see
[docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md).

**Safe app updates:** a newly downloaded service worker waits; it is never auto-activated and
the control panel/audience output are never auto-reloaded. When an update is waiting, the control
panel shows **Apply update**. It is disabled while projection mode is active (stop projection
first); applying it checks authoritative persisted projection state, activates the waiting worker
and reloads the control panel once. The audience output stays visible and restores the latest
persisted content on its next reload. First installation activates normally with no prompt.

## OBS integration in one minute

You need exactly two OBS URLs:

1. **Control Panel:** `http://127.0.0.1:4173/` (local) or `https://shiloh-six.vercel.app/`
   (Vercel).
2. **Audience Output:** `http://127.0.0.1:4173/#/output` or
   `https://shiloh-six.vercel.app/#/output` (append `?relay=ws%3A%2F%2F127.0.0.1%3A4173` when
   using Vercel with the local relay — the Settings page generates this automatically).

Setup:

1. Run `npm run build && npm start` and open the Control Panel URL.
2. In OBS Studio add **one Browser Source** pointing at the Audience Output URL, sized to your
   display resolution.
3. Select content in ORIENS (it updates only the internal preview), then press **Project**. The
   OBS Browser Source displays it. Select other items while projection is active to update the
   same output. OBS Studio handles scenes and transitions; ORIENS never changes OBS scenes,
   allocates Preview scenes or triggers transitions.
4. **Stop projection** leaves the last output on screen; **Clear output** explicitly clears it.

OBS WebSocket is **not required** for publishing. Settings → OBS & output offers optional
read-only diagnostics (version, current scene names and whether a matching Browser Source
exists). Full details are in [docs/OBS_INTEGRATION.md](docs/OBS_INTEGRATION.md).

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

| Key              | Action                                                                       |
| ---------------- | ---------------------------------------------------------------------------- |
| `→` / `PageDown` | Next internal preview slide (also updates the audience output if projecting) |
| `←` / `PageUp`   | Previous internal preview slide                                              |
| `Space`          | Next internal preview slide (when not typing in a field)                     |
| `Enter`          | Project the selected content to the persistent audience output               |
| `F`              | Open full-screen audience output                                             |

`B` and `H` do not modify the audience output or OBS scenes. Inside the Bible reference input the
keys are handled by the reference workflow instead: `Space` advances from chapter to verse (and
from verse to ending verse), `Enter` first accepts a highlighted autocomplete suggestion (with no
second action), and once the reference is resolved and selected `Enter` opens it in the internal
preview; press Project to publish it.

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
    live/              Audience-output protocol, sync/relay/BroadcastChannel, IndexedDB persistence, media relay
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
  relay.mjs            Audience-output WebSocket relay + media cache middleware
  index.mjs            Production static server with relay
tests/                 Vitest tests (business logic, bundled translations, persistence, OBS, relay, rendering)
docs/                  Architecture, OBS guide, Bible translations and import format, user guide
```

## Testing and quality

- `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` and `npm run build`
  are all expected to pass locally and are enforced by GitHub Actions (`.github/workflows/ci.yml`).
- **Current automated suites:** **367 Vitest unit tests across 33 files** (`npm test`) and **8 Playwright browser integration tests** (`npm run test:e2e`).
- **Browser integration tests (Playwright):** `npm run test:e2e` builds the production app, starts
  the real local server/relay (`node server/index.mjs`) and runs `e2e/audience-output.spec.mjs` in
  Chromium using separate browser contexts. It verifies internal preview isolation, Project and
  automatic category updates, stop/clear behaviour, output/control-panel reload recovery,
  duplicate/stale rejection, real local WebSocket relay communication and relay restart recovery,
  and offline app-shell/output/translation/local-data operation. Playwright browsers must be
  installed (`npx playwright install chromium`) once. Use `npm run test:e2e:headed` to watch.
  These browser tests are separate from the Vitest unit suite; mocked unit tests are not reported
  as browser or OBS verification.
- The test suite covers slide generation and navigation/state transitions, ticker composition,
  Bible metadata/reference parsing, bundled translation catalogue/files/loading, KJV default and
  translation switching, verse retrieval, full-text search, translation-labelled slide projection,
  translation import/validation/lookup, persistence (IndexedDB + store reload), backup round-trips,
  hymn collection import/export, media validation and deduplication, optional OBS read-only
  diagnostics against a fake OBS socket, the audience-output relay protocol and media cache,
  the 32 projection/communication/architecture/offline requirements, Phase 2 workspace behaviour
  (Notes sections and styles, Prayer/Announcement/Hymn part numbers, urgent scrolling text, manual
  Choir Lyrics, .docx/.txt import parsing and validation), and slide rendering (including
  testimony privacy).

## Known limitations

- **OBS WebSocket** is optional diagnostics only and does not participate in publishing. It has
  not been exercised against a running OBS Studio instance in this environment; automated tests
  use a protocol-faithful fake socket. Ordinary publishing works without it.
- **Static hosting (Vercel):** there is no `/live` relay on Vercel. Operator and same-browser
  output windows sync automatically via BroadcastChannel/IndexedDB; an OBS Browser Source
  (separate browser storage) needs the existing local relay configured in Settings → OBS & output
  (see [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md)). From an HTTPS deployment,
  Chromium-based browsers allow loopback `ws://` connections (`127.0.0.1`/`localhost`).
- Projection state, last published output and the current selection survive operator reload via
  IndexedDB/localStorage persistence. ORIENS cannot and does not modify OBS scenes or sources.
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
- Offline support is provided by a service worker caching the app shell, built assets, fonts and
  bundled translations. It is not an installable PWA (no web app manifest/install prompt).
  External services are not available offline; the relay works locally without internet.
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
