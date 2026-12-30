# Architecture

ORIENS is a local-first, single-page web application with an optional local relay server for OBS
and cross-browser output sync. It keeps business logic out of React, separates operator controls
from the audience renderer, and avoids mandatory infrastructure.

## Technology choices

| Concern     | Choice                                             | Why                                                             |
| ----------- | -------------------------------------------------- | --------------------------------------------------------------- |
| UI          | React 18 + TypeScript (strict)                     | Mature, maintainable, typed component ecosystem                 |
| Build/dev   | Vite 6                                             | Fast dev server, static production build, easy test integration |
| State       | Zustand 5                                          | Tiny, predictable stores; plain serialisable state              |
| Persistence | IndexedDB (custom ~150-line wrapper)               | Large structured data + binary blobs, no dependency             |
| Sync        | Native WebSocket + BroadcastChannel + localStorage | No paid service; works with or without the relay                |
| OBS         | `obs-websocket-js` v5                              | Official protocol client (OBS 28+)                              |
| Relay       | `ws` + Node `http`                                 | Minimal dependency for `/live` WebSocket and media cache        |
| Tests       | Vitest + Testing Library + fake-indexeddb          | Fast unit/component tests in jsdom and node environments        |
| Styling     | Hand-written CSS with design tokens                | No UI framework; full control, small bundle                     |

## Top-level runtime shapes

```text
Operator page (hash routes /, /programme, /presentations, ...)
   │  reads/writes
   ├── AppStore (Zustand)  ──► IndexedDB repository (data, translations, media blobs)
   ├── LiveStore (Zustand) ──► builds LiveState → LiveSyncClient('operator')
   │                              ├── WebSocket  /live        (relay)
   │                              ├── BroadcastChannel        (same browser, no relay needed)
   │                              └── localStorage snapshot   (late-opening tabs)
   └── ObsStore  ──► ObsController ──► obs-websocket-js ──► OBS Studio

Audience output (#/output)
   └── LiveSyncClient('output') ──► PresentationStage(LiveState)   [pure renderer]
                                      ├── SlideRenderer (theme + slide overrides)
                                      ├── Ticker
                                      └── LowerThird
```

## Key decisions

### 1. Pure `LiveState` snapshot between operator and output

The operator computes a single serialisable `LiveState` containing everything the audience
screen needs: mode (`live` / `blank` / `hidden`), current slide (including per-slide style
overrides), resolved theme, display dimensions, media MIME map, resolved ticker (urgent
announcements + custom text), and lower-third snapshot. The output page subscribes to this snapshot
and renders it; it never reads library stores. This keeps operator and audience concerns separate
and makes output rendering testable as a pure component.

### 2. Three output sync transports

- **Local relay WebSocket (`/live`)**: the Vite dev/preview servers and the production
  `server/index.mjs` attach `server/relay.mjs`, a tiny WebSocket relay. It stores only the latest
  state in memory, forwards it to outputs, and sends it immediately to newly connected outputs.
  This bridges across browsers and into an OBS Browser Source (different browser storage).
- **BroadcastChannel + localStorage**: always active alongside the relay. When ORIENS is hosted
  statically with no relay (e.g. Vercel), an output window in the same browser still syncs live.
  On startup the sync client probes `/live/media/_ping` (204 = same-origin relay available); if
  the probe fails it disables the WebSocket path and media relay without retry noise.
- **Optional custom relay URL (static hosting)**: Settings → OBS Studio can store a `relayUrl`
  (e.g. `ws://127.0.0.1:4173` pointing at the existing local relay). The output URL then carries
  `#/output?relay=…`; the output page parses the parameter and creates its sync client against the
  same relay. Relay URLs are normalised by `lib/live/relayUrl.ts`.
- **Media relay (`/live/media/:id`)**: an OBS Browser Source has its own browser storage and
  cannot read media blobs stored in the operator's IndexedDB. The operator pushes blobs referenced
  by the live state (slide media, background, lower third photo) to the relay's in-memory cache;
  output media resolution tries IndexedDB first and falls back to the relay (same-origin path or
  the configured relay's HTTP base). The relay's media middleware sends CORS headers so a deployed
  HTTPS page can use a loopback relay; the cache is pushed again after relay reconnects.

### 3. Local persistence boundary

`OriensRepository` abstracts storage: `IndexedDbRepository` in the browser and `MemoryRepository`
for tests. Core app data lives in one `kv` record; translations live in their own object store
(they are large, multi-megabyte payloads); media blobs live in a third store keyed by asset id.
Writes are debounced (250 ms) and flushed on `pagehide`/`visibilitychange`. On load,
`normalizeAppData` merges defaults so partial or older data remains usable. If IndexedDB is
unavailable, the app falls back to an in-memory repository and shows a clear notice.

### 4. Framework-free domain logic in `src/lib`

- `lib/slides/generate.ts`: deterministic slide generation and chunking for hymns, prayer points,
  Bible passages, announcements, sermon notes and testimonies. Auto-splitting uses blank-line,
  line, sentence and word boundaries; long Bible verses keep the same reference across slides.
- `lib/slides/fromProgramme.ts`: resolves programme items to slides (Bible items use the active
  translation, defaulting to KJV, and label slides with the translation name).
- `lib/bible/`: 66-book metadata (factual chapter/verse counts), quick search by prefix/alias,
  reference parsing (`John 3:16-18`), free-text reference detection, translation JSON/text import
  with validation and licence attribution. Bundled translations are data-driven:
  `bundledCatalog.ts` (generated metadata: licence, copyright, source, archive SHA-256,
  territorial/trademark notices, verse count, default flag) + `bundled.ts` (validation and lazy
  offline loading from local `translations/*.json` assets, with in-memory caching). `search.ts`
  provides a cached per-translation full-text index (case-insensitive AND plus quoted phrases).
  `bundledTranslationMetas()` is merged into app data by `normalizeAppData`; bundled metas are
  never written to IndexedDB and cannot be removed, while imported translations keep the existing
  IndexedDB path. Adding a bundled translation requires only data/catalogue updates via
  `scripts/build-bundled-translations.mjs` — no Bible module code changes.
- `lib/live/buildLiveState.ts`: pure snapshot builder and ticker composition from active urgent
  announcements (expired ones excluded).
- `lib/obs/controller.ts`: optional, read-only OBS WebSocket diagnostics (via `ObsSocketLike`):
  connect, timeout, reconnect/back-off, OBS version, current Program/Preview scene names and
  whether a Browser Source pointing at the Audience Output URL exists. It never creates or edits
  scenes/sources, never modifies Program/Preview and never triggers transitions; publishing does
  not depend on OBS WebSocket at all. `obsSocket.ts` is a thin adapter over `obs-websocket-js`.
- `lib/importExport.ts`: full backup (data + optional inline media ≤ 20 MB + translations),
  hymn collections and data-URL helpers.
- `lib/import/contentImport.ts`: Phase 2 document import (no dependencies). Reads `.docx`
  archives directly (ZIP central directory + `word/document.xml` via `DecompressionStream`) and
  `.txt` files, parses workspace-specific structure (Notes heading/notes/scriptural references;
  Prayers parts and scripture; Announcements parts, detail rows and urgent scrolling text; Hymns
  verses/choruses/section labels; Choir Lyrics one line per row), detects title conflicts and
  validates drafts before saving. Imported records always receive fresh IDs; existing data is
  never overwritten.
- `lib/slides/features.ts`: Phase 2 additions — `withPartIndicators()` assigns `part: {index,
total}` to multi-part Prayers/Announcements/Hymns/Songs (never Notes or Choir Lyrics);
  `hymnSectionsFor()` supports structured Hymn `sections`; `announcementToFeatureSlides()` expands
  multi-part announcements; `choirLyricsToSlides()` produces one slide per lyric line.
- `lib/mediaLibrary.ts`: validation, category inference, content hashing (SHA-256 with fallback),
  deduplication and stored-blob lifecycle.

### 5. Privacy by design for testimonies

Ordinary testimony slide generation ignores `details`, document ids and image ids, producing only
a title slide with kicker `TESTIMONY` and the testifier's name. Documented testimony generation
maps only `testimony.slides` (explicitly chosen title cards, text excerpts, supporting images);
uploaded documents are never referenced by any generator. Both behaviours are locked in by tests.

### 6. Presentation rendering

Slides are authored in a fixed design-resolution canvas (default 1920×1080, or 16:10 / 4:3
presets) and scaled with a CSS transform to fit the viewport while preserving aspect ratio
(`PresentationStage`). All type sizes are in `em` relative to the slide's base font size, and
theme values are in design-resolution pixels. This makes OBS Browser Sources pixel-perfect at the
configured size and keeps previews identical to output. Per-slide style overrides (`Slide.style`)
let the Bible page expose font/colour/alignment controls without mutating the global theme.

### 7. OBS output architecture: internal preview + single persistent audience output

ORIENS publishes ordinary content directly to one persistent audience output over the single
`oriens-live` BroadcastChannel / `/live` relay / IndexedDB (`oriens-output`) channel. The control
panel has one internal preview; pressing **Project** publishes it and activates projection mode,
during which selections automatically update the same output. Stopping projection preserves the
last output; Clear output explicitly clears it. The protocol uses session identity, monotonic
sequence numbers, timestamps, `DISPLAY_HELLO` → `STATE_SYNC` replay, duplicate/stale rejection
and `DELIVERY_ACK` correlation. OBS Studio uses one Browser Source for the Audience Output URL and
owns scene selection/transitions. There are no programmatic OBS scene/transition calls anywhere.

### 8. Offline service worker

`public/sw.js` (prepared by `scripts/build-service-worker.mjs` during build with a versioned
cache manifest `sw-assets.json`) precaches the app shell, built JS/CSS, local fonts and all 13
bundled translations. Navigations are network-first with cached shell/`offline.html` fallback;
fingerprinted assets are cache-first. Relay/API endpoints, non-GET and range requests are never
cached. Old versioned caches are removed on activation. Updates wait until an explicit
`SKIP_WAITING` message: `src/lib/offline/swRegistration.ts` never auto-activates or auto-reloads,
checks authoritative persisted projection state (IndexedDB + mirror + runtime) before an explicit
Apply update, reloads the control panel at most once, and never reloads audience output pages.

### 9. Relay subscriptions and session-aware ordering

`audienceOutputStore` owns one long-lived application-settings subscription; relay URL changes
recreate only the single operator relay client (closing the previous client and its listeners)
and preserve projection state/persisted output. Message ordering in `protocol.ts` is
session-aware: sequence numbers are comparable only within a session; a different session takes
authority only with a strictly newer timestamp. Duplicate message ids/sequences and stale
messages are rejected consistently by displays, the store recovery path, sync restore and the
relay. `restore()` establishes snapshot authority before mutating any state, so stale content
and its projection metadata are rejected together; persisted output/projection writes are
serialized, and service-worker update checks fail closed when either persisted source reports
projection active.

### 10. Themes and appearance

Six presets (Midnight Worship, Sanctuary Blue, Grace & Gold, Emerald Hope, Royal Purple,
Daylight Serif) define colours, fonts, lower-third and ticker appearance. Editing any value marks
the theme as `custom` while keeping the edited values. Settings changes are subscribed to by the
live store, so theme/ticker/lower-third edits appear on the output immediately.

## Source layout

- `src/types.ts` — domain model shared by stores, lib and UI.
- `src/store/` — `appStore` (data + persistence), `audienceOutputStore` (projection mode, single
  audience output, delivery acks), `previewStore` (internal preview), `liveStore` (legacy
  presentation state), `bibleStore` (active translation cache), `obsStore` (optional diagnostics),
  `uiStore` (toasts).
- `src/lib/live/` — `protocol.ts` (message envelopes/ordering), `sync.ts` (BroadcastChannel +
  relay client), `outputState.ts` (IndexedDB persistence), `presentationRouting.ts`
  (preview/projection workflow), `previewFingerprint.ts` (render deduplication),
  `presentationDecks.ts` (deck persistence).
- `src/lib/offline/swRegistration.ts` — production-only service worker registration and safe
  update handling.
- `public/sw.js`, `public/offline.html` — offline app-shell/translation service worker and
  offline fallback page.
- `src/components/presentation/` — `PresentationStage`, `SlideRenderer`, `LowerThird`, `Ticker`,
  `MediaVisual`, `SlidePreview`. `LowerThird` supports speaker cards, Notes (with independent
  section styles and Scriptural References), Bible scripture and a generic feature lower third
  (`featureSlide`) used by Prayers, Announcements, Hymns/Songs and Choir Lyrics.
- `src/components/notes/SermonNotesPanel.tsx` — Sermon Notes workflow embedded in the Notes
  workspace as the "Sermon notes" tab (the legacy `/sermon-notes` route opens that tab).
- `src/components/import/ImportDialog.tsx` — shared import preview/edit/validate/confirm dialog.
- `src/lib/navigation.ts` — single source of truth for grouped workspace navigation and route
  titles.
- `src/components/layout/AppShell.tsx` — compact OBS dock header (grouped pill navigation,
  output/OBS status chips), global keyboard shortcuts, skip link.
- `src/pages/` — one page per module plus `OutputPage`.
- `server/` — relay + production static server.

## Testing strategy

- **Pure logic** (`text`, `markdown`, `bible`, `generate`, `buildLiveState`) — direct unit tests.
- **Bundled translations** (`bundledTranslations.test.ts`) — catalogue integrity, every bundled
  JSON file (66 books, key verses, verse counts), KJV default on fresh start, translation
  switching/caching/error recovery, bundled removal protection, verse availability/omission,
  full-text search, translation-attributed slide projection (including programme items) and
  import/export round-trips.
- **Stores and navigation** (`live.test.ts`) — real Zustand stores with memory repository.
- **Persistence** (`persistence.test.ts`) — IndexedDB via `fake-indexeddb`, store save/reload,
  normalisation, programme reordering.
- **Import/export** — full backup round-trip including media blobs and translations.
- **OBS** (`obsController.test.ts`) — fake socket read-only diagnostics: connect/disconnect,
  output-source detection, Studio Mode optional, refusal-free read calls and no scene/source/
  transition methods.
- **Projection/communication/offline requirements** (`projectionArchitecture.test.ts`,
  `offlineSupport.test.ts`) — all 32 required behaviours including IndexedDB persistence/reload,
  reconnection, duplicate/stale rejection, delivery acks, single output across categories,
  offline assets/SW contract and zero-width service worker update flow.
- **Relay** (`relay.test.ts`) — real HTTP + WebSocket server and clients in Node exercising the
  audience-output envelope protocol (`PROJECT`/`UPDATE`/`CLEAR`/`DISPLAY_HELLO`/`STATE_SYNC`/
  `DELIVERY_ACK`, ordering, preview isolation).
- **Media** — validation, dedupe, hashing, blob deletion.
- **Rendering** — `SlideRenderer` output including reference colouring, formatting, overrides and
  ordinary testimony privacy.
