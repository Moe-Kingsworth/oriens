# SHILOH

**Proclaim His Word. Lead His Worship.**

SHILOH is an open-source church presentation and worship management system. It helps operators
run a live service from one clean control dashboard while projecting a separate, audience-facing
output in a browser window or an OBS Studio Browser Source.

![CI](https://github.com/Moe-Kingsworth/shiloh/actions/workflows/ci.yml/badge.svg)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Highlights

- **Live control dashboard** — sidebar navigation, live preview, next-slide preview, next/previous,
  blank screen, hide/show, full-screen output and one-click programme control.
- **OBS Studio integration (optional)** — OBS WebSocket v5 connection with status indicator,
  automatic reconnection, browser-source creation/update, show/hide and refresh. SHILOH also works
  fully independently in a normal browser.
- **Service programme** — Sunday, midweek, prayer meetings, special programmes, conferences,
  conventions and custom service types. Sections, hymns, Bible readings, prayer points, sermons,
  announcements, testimonies, speakers and the ticker can be reordered (drag-and-drop or arrows)
  and sent live.
- **Prayer points & intercessions** — exactly five default categories named _Intercession 1_ to
  _Intercession 5_ (fully renameable, no weekday assumptions), multiple prayer points per category
  with title, description, Bible reference and scripture text, individual projection and automatic
  multi-slide splitting for long points.
- **Bible & scripture** — all 66 books with accurate chapter/verse metadata, Old/New Testament
  navigation, quick search by the first three letters, reference jump (`John 3:16-18`), verse
  ranges, manual passage entry, separate scripture-reference styling, per-passage font size,
  alignment, colours, font family and layout controls. **No Bible text is bundled** — churches
  import translations they are licensed to use.
- **Hymns & choir ministration** — add/edit/delete/search hymns, multiple verses and optional
  refrain, verse selection, slide-by-slide lyrics, title slides with credits, collections/tags,
  import/export of hymn collections and worship/choir sets (present a set or save it as a
  presentation). Five clearly labelled public-domain hymns are included as a starter library.
- **Announcements & ticker** — create/edit/delete announcements with dates, expiry dates, images
  and an urgent flag; project announcements; add them to a programme; and run an independent
  scrolling ticker with custom text, urgent announcements, colours, speed, font size, opacity and
  position that updates live without interrupting the current slide.
- **Speakers & lower thirds** — speaker photos from upload or the media library, name, ministerial
  title, description, independent show/hide toggles for every element, presets (pastor name only,
  photograph only, name and title, photo/name/title), three layout styles (bar, card, minimal) and
  full colour/size/position/radius appearance controls.
- **Sermon notes** — formatted notes with lightweight markdown (`**bold**`, `*italic*`,
  `# heading`, `- bullet`), automatic Bible-reference detection coloured separately (configurable),
  per-section projection, and multi-slide splitting with formatting preserved.
- **Testimonies (two workflows)** — ordinary testimonies project **only** `TESTIMONY` and the
  testifier's name (private details are never projected). Documented testimonies support private
  document and image uploads, operator preview, and an explicit _Projected content_ list that is
  the only thing ever shown on screen.
- **Media library** — images, logos, backgrounds, videos, documents, speaker photos and assets;
  upload/drag-and-drop, search, category filters, preview, rename/tag, content-hash deduplication,
  file validation and a 250 MB per-file limit.
- **Presentations** — create presentations, add slides in eight layouts, edit, duplicate, delete and
  reorder slides (drag-and-drop or arrows), preview before projecting, and auto-generate slides
  from Bible passages, hymns, prayer points, announcements, sermon notes, testimonies and speakers.
- **Global appearance & themes** — background colour/image, font family/size/colour, scripture
  reference colour, accent colour, alignment, line spacing, vertical position, padding, lower-third
  and ticker appearance, six church-ready theme presets, default slide layout, and display
  resolution/aspect ratio (16:9, 16:10, 4:3).
- **Backups & import/export** — full JSON backup with optional inline media and translations,
  hymn collection import/export, translation import/export, announcement export.
- **Accessible, responsive, offline-friendly** — local-first storage, keyboard shortcuts, labelled
  controls, focus styles, skip link and a responsive layout for tablets.

## Quick start

Requirements: **Node.js 20 or newer** (Node 22 is used in CI) and npm.

```bash
git clone https://github.com/Moe-Kingsworth/shiloh.git
cd shiloh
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
> ticker, lower thirds and media. When the app is hosted as pure static files without the relay,
> SHILOH still works using BroadcastChannel + localStorage between tabs in the same browser.

## OBS integration in one minute

1. Run `npm run build && npm start` and open the operator dashboard.
2. In OBS Studio: **Tools → WebSocket Server Settings**, enable the server and note the port and
   password (OBS Studio 28+ / obs-websocket 5.x).
3. In SHILOH: **Settings → OBS Studio**, enter address/port/password and click **Connect to OBS**.
4. Click **Add / update browser source** — SHILOH creates or updates a Browser Source named
   `SHILOH Presentation` in the current OBS scene, sized to your configured display resolution,
   pointing at the output URL.
5. Present from the dashboard or any library. Use **Send to OBS**, **Show in OBS** and
   **Hide in OBS** to control the browser source visibility.

OBS is optional. Full details and troubleshooting are in [docs/OBS_INTEGRATION.md](docs/OBS_INTEGRATION.md).

## Live keyboard shortcuts

Shortcuts are ignored while typing in a field or when a dialog is open.

| Key              | Action                           |
| ---------------- | -------------------------------- |
| `→` / `PageDown` | Next slide                       |
| `←` / `PageUp`   | Previous slide                   |
| `B`              | Toggle blank screen (black)      |
| `H`              | Hide / show presentation         |
| `F`              | Open full-screen audience output |

Output window: double-click or press `F` to toggle full screen. **Blank** renders a solid black
screen (covering overlays). **Hidden** clears the slide and makes the canvas transparent so an OBS
scene underneath shows through; the ticker and lower third remain available independently.

## Bible and hymn licensing

- SHILOH **does not bundle or scrape Bible translations**. The 66-book metadata (names, chapter and
  verse counts) is factual reference data only. Churches import translations as JSON or plain text
  files they are legally permitted to use; every translation displays its name, abbreviation,
  language, licence and source URL. See [docs/BIBLE_IMPORT.md](docs/BIBLE_IMPORT.md).
- Hymn lyrics are not included except five clearly labelled public-domain hymns (Amazing Grace,
  Holy Holy Holy, Blessed Assurance, It Is Well with My Soul, To God Be the Glory). Add or import
  only lyrics you are licensed to use.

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
    bible/             66-book metadata, reference parsing, translation import/lookup
    slides/            Slide generation from every library + programme resolution
    live/              Live-state snapshot builder, relay/BroadcastChannel sync, media relay
    obs/               Testable OBS WebSocket controller + obs-websocket-js adapter
    storage/           IndexedDB repository, in-memory test repository, data normalisation
    markdown / text    Lightweight formatting and slide chunking
    importExport       Backup and hymn collection import/export
  store/               Zustand stores (app data, live state, Bible translation, OBS, UI toasts)
  components/          Reusable UI, app shell, presentation stage (slide/lower third/ticker)
  pages/               Dashboard, Programme, Presentations, Bible, Hymns, Prayer,
                       Announcements, Speakers, Sermon Notes, Testimonies, Media, Settings, Output
server/
  relay.mjs            Live WebSocket relay + media cache middleware
  index.mjs            Production static server with relay
tests/                 Vitest tests (business logic, persistence, OBS, relay, rendering)
docs/                  Architecture, OBS guide, Bible import format, user guide
```

## Testing and quality

- `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` and `npm run build`
  are all expected to pass locally and are enforced by GitHub Actions (`.github/workflows/ci.yml`).
- The test suite covers slide generation and navigation/state transitions, ticker composition,
  Bible metadata/search/reference parsing, translation import/validation/lookup, persistence
  (IndexedDB + store reload), backup round-trips, hymn collection import/export, media validation
  and deduplication, the OBS controller (connection, reconnect/back-off, source creation/update,
  visibility, refresh) against a fake OBS socket, the live relay WebSocket protocol and media
  cache, and slide rendering (including testimony privacy).

## Known limitations

- **OBS WebSocket** behaviour is verified against a protocol-faithful fake socket in unit tests and
  manual review; it was not exercised against a running OBS Studio instance in this environment.
  The manual Browser Source path (output URL) is verified end-to-end with an isolated browser
  context.
- The live queue is held in the operator tab's memory. Reloading the operator page clears the queue
  and hides the output (all library data, settings and media persist locally).
- The relay's media cache is in memory only and resets if the server process restarts. The operator
  re-pushes media referenced by the live state automatically after the relay reconnects.
- Theme background images, speaker photos and announcement images support images; videos can be
  shown on media slides and as background-category media, not as the global theme background.
- In-browser document preview supports PDF, plain text/markdown and images. Other office document
  types (`.docx`, `.pptx`, `.xlsx`) can be uploaded and downloaded for use in an external viewer,
  but are not rendered inline.
- Bible translations are stored as chapter verse arrays indexed from verse 1. Sparse text imports
  (e.g. importing only John 3:16) pad earlier verse positions with empty strings.
- No service worker / installable PWA; SHILOH is served locally or from any static host (relay
  features require the local server).
- Backup export inline media is capped at 20 MB per file; very large media files must be kept
  alongside the backup or re-uploaded.
- Accessibility follows good practice (semantic landmarks, labels, focus styles, keyboard shortcuts,
  skip link), but has not yet been audited with assistive technology or automated axe checks.

## Documentation

- [User guide](docs/USER_GUIDE.md)
- [Architecture decisions](docs/ARCHITECTURE.md)
- [OBS integration](docs/OBS_INTEGRATION.md)
- [Bible translation import format](docs/BIBLE_IMPORT.md)
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md)

## License

MIT — see [LICENSE](LICENSE).
