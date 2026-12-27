import type {
  Announcement,
  ChoirLyrics,
  FeatureKey,
  FeatureStyleSettings,
  Hymn,
  HymnSection,
  Note,
  Prayer,
  Slide,
  SlideStyle,
  Testimony,
} from '../../types';
import {
  createSlide,
  biblePassageToSlides,
  testimonyToSlides,
  type BiblePassageSlidesInput,
  type GenerateOptions,
} from './generate';
import { chunkText } from '../text';

export function padSlideNumber(index: number): string {
  return String(index + 1).padStart(2, '0');
}

function withNumber(slide: Slide, index: number): Slide {
  return { ...slide, slideNumber: padSlideNumber(index) };
}

/** Apply slide numbers (01, 02…) across a queue for the outlined number design. */
export function numberSlides(slides: Slide[]): Slide[] {
  return slides.map((slide, index) => withNumber(slide, index));
}

/** Assign part indicators (n/N) to multi-part content. Single-part content gets none. */
export function withPartIndicators(slides: Slide[]): Slide[] {
  if (slides.length <= 1) return slides.map((slide) => ({ ...slide, part: undefined }));
  return slides.map((slide, index) => ({
    ...slide,
    part: { index: index + 1, total: slides.length },
  }));
}

/** Normalised, ordered lyric sections for a hymn (structured sections or legacy verses/refrain). */
export function hymnSectionsFor(hymn: Hymn): HymnSection[] {
  if (Array.isArray(hymn.sections) && hymn.sections.length > 0) {
    return hymn.sections.filter((section) => section.text.trim() || section.label.trim());
  }
  const sections: HymnSection[] = [];
  const hasRefrain = Boolean(hymn.refrain.trim());
  hymn.verses.forEach((verse, index) => {
    if (verse.trim()) {
      sections.push({ id: `${hymn.id}-v${index + 1}`, label: `Verse ${index + 1}`, text: verse });
    }
    if (index === 0 && hasRefrain) {
      sections.push({ id: `${hymn.id}-r`, label: 'Refrain', text: hymn.refrain });
    }
  });
  if (sections.length === 0 && hasRefrain) {
    sections.push({ id: `${hymn.id}-r`, label: 'Refrain', text: hymn.refrain });
  }
  return sections;
}

/* --------------------------------- Hymns --------------------------------- */

export interface FeatureHymnOptions {
  verses?: number[];
  includeRefrain?: boolean;
  includeTitleSlide?: boolean;
  hymnNumber?: number;
}

/**
 * Reference congregational hymn order:
 * Hymn title → Verse 1 → Refrain → remaining verses.
 * Every verse/refrain is its own slide (never forced into one combined slide).
 */
export function hymnToFeatureSlides(hymn: Hymn, options: FeatureHymnOptions = {}): Slide[] {
  const includeTitle = options.includeTitleSlide ?? true;
  const includeRefrain = options.includeRefrain ?? true;
  const structured = Array.isArray(hymn.sections) && hymn.sections.length > 0;
  const hasRefrain = structured
    ? hymn.sections!.some((section) => /^(refrain|chorus)/i.test(section.label.trim()))
    : Boolean(hymn.refrain.trim());
  const hymnNumber = options.hymnNumber;
  const source = { kind: 'hymn', refId: hymn.id, label: hymn.title };
  const slides: Slide[] = [];

  if (includeTitle) {
    slides.push(
      createSlide('title', {
        feature: 'hymns',
        kicker: hymnNumber ? `Hymn ${hymnNumber}` : 'Hymn',
        title: hymn.title,
        body: [
          hymn.author ? `Words: ${hymn.author}` : '',
          hymn.composer ? `Music: ${hymn.composer}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        source,
        hymn: { frame: 'title', hymnNumber, hasRefrain },
      }),
    );
  }

  if (structured) {
    const sections = hymn.sections!;
    const selected =
      options.verses !== undefined
        ? options.verses
            .filter((i) => i >= 0 && i < sections.length)
            .map((i) => sections[i])
            .filter(Boolean)
        : sections;
    let verseCounter = 0;
    for (const section of selected) {
      const isRefrain = /^(refrain|chorus)/i.test(section.label.trim());
      if (isRefrain && !includeRefrain) continue;
      const verseMatch = section.label.match(/^verse\s*(\d+)/i);
      if (!isRefrain) verseCounter += 1;
      slides.push(
        createSlide('hymn', {
          feature: 'hymns',
          kicker: hymn.title,
          body: section.text,
          footer: section.label || (isRefrain ? 'Refrain' : `Verse ${verseCounter}`),
          source,
          hymn: {
            frame: isRefrain ? 'refrain' : 'verse',
            verseNumber: verseMatch ? Number(verseMatch[1]) : verseCounter,
            hymnNumber,
            hasRefrain,
          },
        }),
      );
    }
    return withPartIndicators(numberSlides(slides));
  }

  const refrain = includeRefrain && hymn.refrain.trim();
  const verseIndices =
    options.verses !== undefined
      ? options.verses.filter((i) => i >= 0 && i < hymn.verses.length)
      : hymn.verses.map((_, i) => i);

  verseIndices.forEach((verseIndex, position) => {
    slides.push(
      createSlide('hymn', {
        feature: 'hymns',
        kicker: hymn.title,
        body: hymn.verses[verseIndex] ?? '',
        footer: `Verse ${verseIndex + 1}`,
        source,
        hymn: {
          frame: 'verse',
          verseNumber: verseIndex + 1,
          hymnNumber,
          hasRefrain: Boolean(refrain),
        },
      }),
    );
    // The refrain follows Verse 1 (reference presentation order).
    if (position === 0 && refrain) {
      slides.push(
        createSlide('hymn', {
          feature: 'hymns',
          kicker: hymn.title,
          body: hymn.refrain,
          footer: 'Refrain',
          source,
          hymn: { frame: 'refrain', hymnNumber, hasRefrain: true },
        }),
      );
    }
  });

  if (slides.length === 0 && refrain) {
    slides.push(
      createSlide('hymn', {
        feature: 'hymns',
        kicker: hymn.title,
        body: hymn.refrain,
        footer: 'Refrain',
        source,
        hymn: { frame: 'refrain', hymnNumber, hasRefrain: true },
      }),
    );
  }

  return withPartIndicators(numberSlides(slides));
}

/* -------------------------------- Prayers -------------------------------- */

/** A prayer point is presented as one clean slide: title, prayer text, reference and Bible text. */
export function prayerToSlide(prayer: Prayer): Slide {
  return createSlide('prayer', {
    feature: 'prayers',
    title: prayer.title,
    body: prayer.text,
    reference: prayer.reference,
    scripture: prayer.scriptureText,
    source: { kind: 'prayer', refId: prayer.id, label: prayer.title },
  });
}

/**
 * Split a prayer into its presentation parts (explicit parts or natural chunks
 * of the prayer text). Short prayers stay on a single slide; multi-part
 * prayers receive part indicators (1/4, 2/4 …).
 */
export function prayerToFeatureSlides(prayer: Prayer, maxChars = 380): Slide[] {
  const explicitParts = (prayer.parts ?? []).map((part) => part.trim()).filter(Boolean);
  const chunks = explicitParts.length > 0 ? explicitParts : chunkText(prayer.text, maxChars);
  if (chunks.length <= 1) {
    const body = chunks[0] ?? prayer.text;
    return [prayerToSlide({ ...prayer, text: body, parts: undefined })].map((slide) => ({
      ...slide,
      part: undefined,
    }));
  }
  const slides = chunks.map((chunk, index) =>
    createSlide('prayer', {
      feature: 'prayers',
      title: prayer.title,
      body: chunk,
      reference: index === chunks.length - 1 ? prayer.reference : undefined,
      scripture: index === chunks.length - 1 ? prayer.scriptureText : undefined,
      source: { kind: 'prayer', refId: prayer.id, label: prayer.title },
    }),
  );
  return withPartIndicators(slides);
}

export function prayersToSlides(prayers: Prayer[]): Slide[] {
  return prayers.flatMap((prayer) => prayerToFeatureSlides(prayer));
}

/* --------------------------------- Bible --------------------------------- */

export function biblePassageToFeatureSlides(
  input: BiblePassageSlidesInput,
  options: Parameters<typeof biblePassageToSlides>[1] = {},
): Slide[] {
  return biblePassageToSlides(input, options).map((slide) => ({
    ...slide,
    feature: 'bible' as const,
  }));
}

/* ------------------------------ Announcements ----------------------------- */

function defaultBgVariant(ann: Announcement): 1 | 2 | 3 | 4 | 5 {
  if (ann.bgVariant) return ann.bgVariant;
  if (ann.slideType === 'title') return 1;
  if (ann.slideType === 'close') return 5;
  return 2;
}

/** Each announcement is presented as an individual slide in the reference bulletin style. */
export function announcementToFeatureSlide(announcement: Announcement, index = 0): Slide {
  const slideType = announcement.slideType ?? 'content';
  return createSlide('announcement', {
    id: `slide-ann-${announcement.id}`,
    feature: 'announcements',
    kicker: announcement.label?.trim() || 'Announcement',
    title: announcement.title,
    body: announcement.description,
    items: announcement.items?.map((item) => ({ ...item })),
    subtitle: announcement.subtitle,
    mediaId: announcement.imageMediaId,
    bgVariant: defaultBgVariant(announcement),
    slideType,
    urgent: announcement.urgent === true,
    slideNumber: padSlideNumber(index),
    source: { kind: 'announcement', refId: announcement.id, label: announcement.title },
  });
}

/** Expand one announcement into its parts/slides (single-part announcements produce one slide). */
export function announcementToFeatureSlides(announcement: Announcement, index = 0): Slide[] {
  const explicitParts = (announcement.parts ?? []).map((part) => part.trim()).filter(Boolean);
  if (explicitParts.length > 1) {
    const slides = explicitParts.map((part, partIndex) =>
      createSlide('announcement', {
        id: `slide-ann-${announcement.id}-${partIndex + 1}`,
        feature: 'announcements',
        kicker: announcement.label?.trim() || 'Announcement',
        title: partIndex === 0 ? announcement.title : undefined,
        body: part,
        items: partIndex === 0 ? announcement.items?.map((item) => ({ ...item })) : undefined,
        subtitle: partIndex === explicitParts.length - 1 ? announcement.subtitle : undefined,
        mediaId: partIndex === 0 ? announcement.imageMediaId : undefined,
        bgVariant: defaultBgVariant(announcement),
        slideType: partIndex === 0 ? (announcement.slideType ?? 'content') : 'content',
        urgent: announcement.urgent === true,
        slideNumber: padSlideNumber(index),
        source: { kind: 'announcement', refId: announcement.id, label: announcement.title },
      }),
    );
    return withPartIndicators(numberSlides(slides));
  }
  const single = announcementToFeatureSlide(
    explicitParts.length === 1 ? { ...announcement, description: explicitParts[0] } : announcement,
    index,
  );
  return [{ ...single, part: undefined }];
}

export function announcementsToFeatureSlides(
  announcements: Announcement[],
  baseIndex = 0,
): Slide[] {
  return announcements.flatMap((ann, index) => announcementToFeatureSlides(ann, baseIndex + index));
}

/* ---------------------------------- Notes --------------------------------- */

export function noteToFullscreenSlide(note: Note, index = 0, total = 0): Slide {
  return createSlide('content', {
    id: `slide-note-${note.id}`,
    feature: 'notes',
    title: note.heading.trim() || undefined,
    body: note.text,
    references: note.references ? [...note.references] : undefined,
    slideNumber: padSlideNumber(index),
    source: { kind: 'notes', refId: note.id, label: note.heading || 'Notes' },
    notes: total > 0 ? `${index + 1}/${total}` : undefined,
  });
}

export function notesToFullscreenSlides(notes: Note[]): Slide[] {
  return notes.map((note, index) => noteToFullscreenSlide(note, index, notes.length));
}

/* ------------------------------ Choir lyrics ------------------------------ */

/** Dedicated manual line-by-line choir lyrics: one slide per lyric line, no part numbering. */
export function choirLyricsToSlides(choir: ChoirLyrics): Slide[] {
  return choir.lines
    .filter((line) => line.trim().length > 0)
    .map((line, index) =>
      createSlide('content', {
        id: `slide-choir-${choir.id}-${index}`,
        feature: 'choir',
        body: line.trim(),
        source: { kind: 'choir', refId: choir.id, label: choir.title || 'Choir Lyrics' },
      }),
    );
}

/* ------------------------------- Testimony ------------------------------- */

/** Build numbered fullscreen testimony slides with the outlined slide number. */
export function testimonyToFeatureSlides(
  testimony: Testimony,
  options: GenerateOptions = {},
): Slide[] {
  return numberSlides(
    testimonyToSlides(testimony, options).map((slide) => ({
      ...slide,
      feature: 'testimony' as const,
    })),
  );
}

/* ------------------------- Style snapshots & resolution ------------------- */

/**
 * Resolve the effective style for a slide. Preview injects the live/current
 * feature style; live output uses the frozen snapshot attached at send time so
 * editing settings later never disturbs what is already on air.
 */
export function resolveSlideFeatureStyle(
  slide: Slide,
  current: Record<FeatureKey, FeatureStyleSettings>,
): FeatureStyleSettings | null {
  if (slide.featureStyle) return slide.featureStyle;
  if (slide.feature) return current[slide.feature] ?? null;
  switch (slide.layout) {
    case 'scripture':
      return current.bible;
    case 'prayer':
      return current.prayers;
    case 'announcement':
      return current.announcements;
    case 'hymn':
    case 'title':
      return null;
    default:
      return null;
  }
}

/** Freeze current feature settings and animation onto slides for live output. */
export function snapshotSlidesForLive(
  slides: Slide[],
  styles: Record<FeatureKey, FeatureStyleSettings>,
): Slide[] {
  return slides.map((slide) => {
    const feature = slide.feature ?? featureForLayout(slide);
    const style = feature ? (slide.featureStyle ?? styles[feature]) : slide.featureStyle;
    const animation = slide.animation ?? (feature ? styles[feature]?.animation : undefined);
    return {
      ...slide,
      ...(feature ? { feature } : {}),
      ...(style ? { featureStyle: JSON.parse(JSON.stringify(style)) as FeatureStyleSettings } : {}),
      ...(animation ? { animation: { ...animation } } : {}),
    };
  });
}

function featureForLayout(slide: Slide): FeatureKey | undefined {
  switch (slide.layout) {
    case 'scripture':
      return 'bible';
    case 'prayer':
      return 'prayers';
    case 'announcement':
      return 'announcements';
    case 'hymn':
      return 'hymns';
    default:
      if (slide.source?.kind === 'testimony') return 'testimony';
      if (slide.source?.kind === 'notes') return 'notes';
      if (slide.source?.kind === 'choir') return 'choir';
      return undefined;
  }
}

/** Legacy-style override helper kept for the Bible production panel manual overrides. */
export function withSlideStyle(slide: Slide, style: SlideStyle): Slide {
  return { ...slide, style: { ...(slide.style ?? {}), ...style } };
}
