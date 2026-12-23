import type {
  Announcement,
  FeatureKey,
  FeatureStyleSettings,
  Hymn,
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
  const hasRefrain = includeRefrain && Boolean(hymn.refrain.trim());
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
          hasRefrain,
        },
      }),
    );
    // The refrain follows Verse 1 (reference presentation order).
    if (position === 0 && hasRefrain) {
      slides.push(
        createSlide('hymn', {
          feature: 'hymns',
          kicker: hymn.title,
          body: hymn.refrain,
          footer: 'Refrain',
          source,
          hymn: { frame: 'refrain', hymnNumber, hasRefrain },
        }),
      );
    }
  });

  if (slides.length === 0 && hasRefrain) {
    slides.push(
      createSlide('hymn', {
        feature: 'hymns',
        kicker: hymn.title,
        body: hymn.refrain,
        footer: 'Refrain',
        source,
        hymn: { frame: 'refrain', hymnNumber, hasRefrain },
      }),
    );
  }

  return numberSlides(slides);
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
 * Split long prayer text into readable presentation slides. Short prayers
 * stay on a single slide; long ones continue across slides with the title
 * repeated for context.
 */
export function prayerToFeatureSlides(prayer: Prayer, maxChars = 380): Slide[] {
  const chunks = chunkText(prayer.text, maxChars);
  if (chunks.length <= 1) return [prayerToSlide(prayer)];
  return chunks.map((chunk, index) =>
    createSlide('prayer', {
      feature: 'prayers',
      title: prayer.title,
      body: chunk,
      reference: index === chunks.length - 1 ? prayer.reference : undefined,
      scripture: index === chunks.length - 1 ? prayer.scriptureText : undefined,
      footer: `${index + 1}/${chunks.length}`,
      source: { kind: 'prayer', refId: prayer.id, label: prayer.title },
    }),
  );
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
    slideNumber: padSlideNumber(index),
    source: { kind: 'announcement', refId: announcement.id, label: announcement.title },
  });
}

export function announcementsToFeatureSlides(announcements: Announcement[]): Slide[] {
  return announcements.map((ann, index) => announcementToFeatureSlide(ann, index));
}

/* ---------------------------------- Notes --------------------------------- */

export function noteToFullscreenSlide(note: Note, index = 0, total = 0): Slide {
  return createSlide('content', {
    id: `slide-note-${note.id}`,
    feature: 'notes',
    kicker: 'Notes',
    title: note.heading,
    body: note.text,
    slideNumber: padSlideNumber(index),
    source: { kind: 'notes', refId: note.id, label: note.heading || 'Notes' },
    notes: total > 0 ? `${index + 1}/${total}` : undefined,
  });
}

export function notesToFullscreenSlides(notes: Note[]): Slide[] {
  return notes.map((note, index) => noteToFullscreenSlide(note, index, notes.length));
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
      return undefined;
  }
}

/** Legacy-style override helper kept for the Bible production panel manual overrides. */
export function withSlideStyle(slide: Slide, style: SlideStyle): Slide {
  return { ...slide, style: { ...(slide.style ?? {}), ...style } };
}
