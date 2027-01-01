# Original Presentation Template Integration

The Announcements, Prayers and Hymns audience presentations are rendered from the
original LFC HTML/CSS design references kept verbatim in `references/`:

- `references/lfc-announcement-display.html`
- `references/lfc-prayer-display.html`
- `references/lfc-hymn-display.html`

## How the templates are integrated

- The original `<style>` blocks are extracted verbatim into
  `src/templates/lfcAnnouncementCss.ts`, `lfcPrayerCss.ts` and `lfcHymnCss.ts`.
  `tests/lfcTemplateIntegration.test.tsx` asserts that each extracted string is
  byte-for-byte equal to the reference HTML style block.
- `src/lib/lfcTemplates.ts` maps ORIENS `Slide` data onto the reference render
  models and produces the original markup (`sd ct`, `lbl`, `h2`, `bd`, `its2`,
  `it2`, `sd lyr`, `ttl`, `auth`, `tg2`, `ly`, `ft`, `sd`, `tg`, `sp`, `sc3`,
  `rf`, `q`, `cnt`, `sa`, `dts`, `pr`).
- `src/components/presentation/LfcTemplateSlide.tsx` renders the template inside
  an isolated **open shadow root** (a controlled isolated rendering container).
  ORIENS supplies the dynamic slide data; the template has no publication or
  operator-store access. The reference `fitS()` shrink-to-fit loop and
  `ResizeObserver` are reproduced, including refitting after bundled fonts load.
- The reference template CSS is scoped by the shadow root; only the small
  `src/templates/lfcTemplateEmbedCss.ts` layer adapts the reference page stage
  to ORIENS's 16:9 canvas, adds bundled local `@font-face` definitions, and
  keeps the outlined slide number outside the fit measurement.

## Deliberate embedding adaptations

- Local bundled fonts replace the reference Google Fonts link so templates work
  offline (Anton, Plus Jakarta Sans, Space Mono).
- The reference `.stg` stage fills the ORIENS 16:9 canvas instead of the
  reference editor page wrapper.
- ORIENS's outlined slide number is rendered via `.sd[data-n]::after` where the
  feature's slide-number setting is enabled and the slide is not a multi-part
  slide; it is hidden only during the fit measurement.
- The reference navigation arrows, announcement dots and progress bar are
  rendered as part of the original stage composition. Navigation remains under
  ORIENS's Project / Stop / Clear and workspace controls; the templates never
  publish content themselves.
- Dynamic data is injected by `LfcTemplateSlide` directly into the template
  shadow DOM. No manual refresh is needed and reload/recovery uses the existing
  ORIENS audience-output state restoration.

## Feature notes

- **Announcements**: `label`, title emphasis (`*gold*` / `<em>`), description
  lines, two-column `label | description` rows, supporting line, parts/counter,
  alternate slide background, optional linked image background, and urgent
  announcements all map to the reference announcement model. The dedicated
  "Urgent lower third" action keeps the existing urgent lower-third design.
- **Prayers**: full-slide composition with service/prayer title (`.svl`),
  `Intercession N` tag, prayer text, reference badge and scripture block,
  multi-part counter and alternating background.
- **Hymns**: title frame (`.lbl` / `.ttl` / `.auth`), verse, chorus, refrain and
  bridge frames; chorus/refrain use the reference gradient tag and italic
  bordered lyric style; the refrain reminder note and counter are preserved.

## Choir and Bible

- Choir Lyrics are forced to bottom positioning in both `makeFeatureStyle` and
  `normalizeFeatureStyle` (migrating legacy saved centre alignment while
  preserving unrelated customizations), and the output canvas/document is
  transparent around the bottom lyric liner.
- Bible book selection only stages the book and waits for chapter/verse entry;
  no incomplete reference generates or publishes a passage.
