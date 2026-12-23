import type {
  Announcement,
  Hymn,
  PrayerPoint,
  Sermon,
  SermonSection,
  Slide,
  SlideLayout,
  Testimony,
} from '../../types';
import { formatReference } from '../bible/books';
import type { VerseText } from '../bible/translations';
import { newId } from '../id';
import { chunkLines, chunkText } from '../text';

export interface GenerateOptions {
  maxChars?: number;
  maxLines?: number;
}

export const DEFAULT_SLIDE_CHARS = 380;
export const DEFAULT_HYMN_CHARS = 360;
export const DEFAULT_HYMN_LINES = 6;

export function createSlide(layout: SlideLayout, overrides: Partial<Slide> = {}): Slide {
  return {
    id: newId('slide'),
    layout,
    ...overrides,
  };
}

export function blankSlide(): Slide {
  return createSlide('blank');
}

/* --------------------------------- Hymns --------------------------------- */

export interface HymnSlideOptions extends GenerateOptions {
  /** Zero-based verse indices to include. Defaults to every verse. */
  verses?: number[];
  includeRefrain?: boolean;
  includeTitleSlide?: boolean;
}

export function hymnToSlides(hymn: Hymn, options: HymnSlideOptions = {}): Slide[] {
  const maxChars = options.maxChars ?? DEFAULT_HYMN_CHARS;
  const maxLines = options.maxLines ?? DEFAULT_HYMN_LINES;
  const includeRefrain = options.includeRefrain ?? true;
  const includeTitle = options.includeTitleSlide ?? true;
  const source = { kind: 'hymn', refId: hymn.id, label: hymn.title };
  const slides: Slide[] = [];

  if (includeTitle) {
    const credits = [
      hymn.author ? `Words: ${hymn.author}` : '',
      hymn.composer ? `Music: ${hymn.composer}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    slides.push(
      createSlide('title', {
        kicker: 'HYMN',
        title: hymn.title,
        body: credits || undefined,
        source,
      }),
    );
  }

  const verseIndices =
    options.verses !== undefined
      ? options.verses.filter((i) => i >= 0 && i < hymn.verses.length)
      : hymn.verses.map((_, i) => i);
  const refrainParts =
    includeRefrain && hymn.refrain.trim() ? chunkLines(hymn.refrain, maxChars, maxLines) : [];

  for (const verseIndex of verseIndices) {
    const parts = chunkLines(hymn.verses[verseIndex] ?? '', maxChars, maxLines);
    parts.forEach((part, partIndex) => {
      const label =
        parts.length > 1
          ? `Verse ${verseIndex + 1} (${partIndex + 1}/${parts.length})`
          : `Verse ${verseIndex + 1}`;
      slides.push(createSlide('hymn', { kicker: hymn.title, body: part, footer: label, source }));
    });
    refrainParts.forEach((part, partIndex) => {
      const label =
        refrainParts.length > 1 ? `Refrain (${partIndex + 1}/${refrainParts.length})` : 'Refrain';
      slides.push(createSlide('hymn', { kicker: hymn.title, body: part, footer: label, source }));
    });
  }

  if (slides.length === 0 && hymn.refrain.trim() && hymn.verses.length === 0) {
    // Hymn with a refrain and no verses at all.
    refrainParts.forEach((part, partIndex) => {
      slides.push(
        createSlide('hymn', {
          kicker: hymn.title,
          body: part,
          footer:
            refrainParts.length > 1
              ? `Refrain (${partIndex + 1}/${refrainParts.length})`
              : 'Refrain',
          source,
        }),
      );
    });
  }
  return slides;
}

/* ------------------------------ Prayer points ----------------------------- */

export function prayerPointToSlides(
  categoryName: string,
  point: PrayerPoint,
  options: GenerateOptions = {},
): Slide[] {
  const maxChars = options.maxChars ?? DEFAULT_SLIDE_CHARS;
  const source = { kind: 'prayer', refId: point.id, label: point.title || categoryName };
  const slides: Slide[] = [];

  const bodyChunks = chunkText(point.description, maxChars);
  if (bodyChunks.length === 0) {
    slides.push(
      createSlide('prayer', {
        kicker: categoryName,
        title: point.title || 'Prayer Point',
        source,
      }),
    );
  } else {
    bodyChunks.forEach((chunk, i) => {
      slides.push(
        createSlide('prayer', {
          kicker: categoryName,
          title: i === 0 ? point.title || undefined : undefined,
          body: chunk,
          footer:
            bodyChunks.length > 1
              ? `${point.title || 'Prayer Point'} (${i + 1}/${bodyChunks.length})`
              : undefined,
          source,
        }),
      );
    });
  }

  if (point.reference.trim() || point.scriptureText.trim()) {
    const scriptureChunks = chunkText(point.scriptureText, maxChars);
    if (scriptureChunks.length === 0) {
      slides.push(
        createSlide('scripture', {
          kicker: categoryName,
          reference: point.reference.trim() || undefined,
          footer: point.title || undefined,
          source,
        }),
      );
    } else {
      scriptureChunks.forEach((chunk, i) => {
        const suffix = scriptureChunks.length > 1 ? ` (${i + 1}/${scriptureChunks.length})` : '';
        slides.push(
          createSlide('scripture', {
            kicker: categoryName,
            reference: point.reference.trim() || undefined,
            body: chunk,
            footer: point.title ? `${point.title}${suffix}` : suffix.trim() || undefined,
            source,
          }),
        );
      });
    }
  }
  return slides;
}

/* --------------------------------- Bible --------------------------------- */

export interface BiblePassageSlidesInput {
  bookId?: string;
  chapter?: number;
  reference: string;
  verses: VerseText[];
  translationLabel?: string;
}

/**
 * Group verses into readable slides. Verse ranges are kept intact where
 * possible; a single long verse is split across multiple slides while keeping
 * the same verse reference. Each slide's reference reflects the verses shown.
 */
export function biblePassageToSlides(
  input: BiblePassageSlidesInput,
  options: GenerateOptions = {},
): Slide[] {
  const maxChars = options.maxChars ?? DEFAULT_SLIDE_CHARS;
  const { bookId, chapter, verses, translationLabel } = input;
  if (verses.length === 0) {
    if (!input.reference.trim()) return [];
    return [
      createSlide('scripture', {
        reference: input.reference.trim(),
        footer: translationLabel,
      }),
    ];
  }

  const refFor = (first: number, last: number): string => {
    if (bookId && chapter) return formatReference(bookId, chapter, first, last);
    return input.reference;
  };

  interface Unit {
    verseNumber: number;
    text: string;
    ref: string;
  }
  const units: Unit[] = [];
  for (const verse of verses) {
    const text = verse.text.trim();
    if (!text) continue;
    if (text.length > maxChars) {
      for (const part of chunkText(text, maxChars)) {
        units.push({
          verseNumber: verse.number,
          text: part,
          ref: refFor(verse.number, verse.number),
        });
      }
    } else {
      units.push({ verseNumber: verse.number, text, ref: refFor(verse.number, verse.number) });
    }
  }
  if (units.length === 0) return [];

  interface Group {
    units: Unit[];
    length: number;
  }
  const groups: Group[] = [];
  let current: Group | null = null;
  for (const unit of units) {
    const sameVerse = current && current.units[0].verseNumber === unit.verseNumber;
    const projected = current ? current.length + 1 + unit.text.length : unit.text.length;
    if (current && !sameVerse && projected <= maxChars) {
      current.units.push(unit);
      current.length = projected;
    } else if (current && sameVerse && current.units.length === 1 && projected <= maxChars) {
      // Two chunks of the same long verse can share a slide if small enough.
      current.units.push(unit);
      current.length = projected;
    } else {
      current = { units: [unit], length: unit.text.length };
      groups.push(current);
    }
  }

  return groups.map((group, groupIndex) => {
    const firstVerse = group.units[0].verseNumber;
    const lastVerse = group.units[group.units.length - 1].verseNumber;
    const reference = refFor(firstVerse, lastVerse);
    const body = group.units.map((u) => u.text).join(' ');
    const footerParts: string[] = [];
    if (translationLabel) footerParts.push(translationLabel);
    if (groups.length > 1) footerParts.push(`${groupIndex + 1}/${groups.length}`);
    return createSlide('scripture', {
      reference,
      body,
      footer: footerParts.join(' • ') || undefined,
      source: { kind: 'bible', label: reference },
    });
  });
}

/* ------------------------------ Announcements ----------------------------- */

export function announcementToSlides(
  announcement: Announcement,
  options: GenerateOptions = {},
): Slide[] {
  const maxChars = options.maxChars ?? DEFAULT_SLIDE_CHARS;
  const source = { kind: 'announcement', refId: announcement.id, label: announcement.title };
  const chunks = chunkText(announcement.description, maxChars);
  if (chunks.length === 0) {
    return [
      createSlide('announcement', {
        kicker: 'ANNOUNCEMENT',
        title: announcement.title,
        mediaId: announcement.imageMediaId,
        source,
      }),
    ];
  }
  return chunks.map((chunk, i) =>
    createSlide('announcement', {
      kicker: 'ANNOUNCEMENT',
      title: i === 0 ? announcement.title : undefined,
      body: chunk,
      footer: chunks.length > 1 ? `${announcement.title} (${i + 1}/${chunks.length})` : undefined,
      mediaId: i === 0 ? announcement.imageMediaId : undefined,
      source,
    }),
  );
}

/* ------------------------------- Sermon notes ----------------------------- */

export function sermonSectionToSlides(
  sermon: Pick<Sermon, 'id' | 'title'>,
  section: SermonSection,
  options: GenerateOptions = {},
): Slide[] {
  const maxChars = options.maxChars ?? 420;
  const source = { kind: 'sermon', refId: sermon.id, label: section.heading || sermon.title };
  const reference = section.references.filter((r) => r.trim()).join('; ') || undefined;
  const chunks = chunkText(section.body, maxChars);
  if (chunks.length === 0) {
    if (!section.heading && !reference) return [];
    return [
      createSlide('content', {
        kicker: sermon.title || 'SERMON',
        title: section.heading || undefined,
        reference,
        source,
      }),
    ];
  }
  return chunks.map((chunk, i) =>
    createSlide('content', {
      kicker: sermon.title || 'SERMON',
      title: i === 0 ? section.heading || undefined : undefined,
      body: chunk,
      reference,
      footer:
        chunks.length > 1 && section.heading
          ? `${section.heading} (${i + 1}/${chunks.length})`
          : undefined,
      source,
    }),
  );
}

export function sermonToSlides(sermon: Sermon, sectionIds?: string[]): Slide[] {
  const source = { kind: 'sermon', refId: sermon.id, label: sermon.title };
  const slides: Slide[] = [
    createSlide('title', {
      kicker: 'SERMON',
      title: sermon.title,
      body: [sermon.speaker, sermon.date].filter(Boolean).join(' • ') || undefined,
      source,
    }),
  ];
  const sections =
    sectionIds !== undefined
      ? sermon.sections.filter((s) => sectionIds.includes(s.id))
      : sermon.sections;
  for (const section of sections) {
    slides.push(...sermonSectionToSlides(sermon, section));
  }
  return slides;
}

/* -------------------------------- Testimony ------------------------------- */

/**
 * Ordinary testimony: the public slide shows ONLY "TESTIMONY" and the
 * testifier's name. The private `details` field is never included.
 */
export function ordinaryTestimonyToSlides(
  testimony: Pick<
    Testimony,
    'id' | 'testifierName' | 'title' | 'content' | 'scriptureReference' | 'imageMediaId'
  >,
  options: GenerateOptions = {},
): Slide[] {
  const maxChars = options.maxChars ?? DEFAULT_SLIDE_CHARS;
  const source = { kind: 'testimony', refId: testimony.id, label: 'Testimony' };
  const heading = testimony.title?.trim() || testimony.testifierName || 'Testimony';
  const reference = testimony.scriptureReference?.trim() || undefined;
  const slides: Slide[] = [
    createSlide('title', {
      kicker: 'TESTIMONY',
      title: heading,
      feature: 'testimony',
      reference,
      mediaId: testimony.imageMediaId,
      source,
    }),
  ];
  const content = testimony.content?.trim() ?? '';
  if (content) {
    const chunks = chunkText(content, maxChars);
    chunks.forEach((chunk, index) => {
      slides.push(
        createSlide('content', {
          kicker: 'TESTIMONY',
          title: index === 0 ? heading : undefined,
          body: chunk,
          feature: 'testimony',
          reference: index === 0 ? reference : undefined,
          footer: chunks.length > 1 ? `${index + 1}/${chunks.length}` : undefined,
          source,
        }),
      );
    });
  }
  return slides;
}

/**
 * Documented testimony: only slides the operator explicitly added are
 * projected. Private documents and details are never included automatically.
 */
export function documentedTestimonyToSlides(
  testimony: Pick<Testimony, 'id' | 'testifierName' | 'slides'> &
    Partial<Pick<Testimony, 'title' | 'content' | 'scriptureReference' | 'imageMediaId'>>,
  options: GenerateOptions = {},
): Slide[] {
  const maxChars = options.maxChars ?? DEFAULT_SLIDE_CHARS;
  const source = { kind: 'testimony', refId: testimony.id, label: 'Testimony' };
  const heading = testimony.title?.trim() || testimony.testifierName || 'Testimony';
  const slides: Slide[] = [];
  for (const item of testimony.slides) {
    if (item.kind === 'title') {
      slides.push(
        createSlide('title', {
          kicker: 'TESTIMONY',
          title: heading,
          feature: 'testimony',
          mediaId: testimony.imageMediaId,
          source,
        }),
      );
    } else if (item.kind === 'text') {
      const chunks = chunkText(item.text, maxChars);
      chunks.forEach((chunk, i) => {
        slides.push(
          createSlide('content', {
            kicker: 'TESTIMONY',
            title: i === 0 && heading ? heading : undefined,
            body: chunk,
            feature: 'testimony',
            footer: chunks.length > 1 ? `${i + 1}/${chunks.length}` : undefined,
            source,
          }),
        );
      });
    } else if (item.kind === 'image' && item.mediaId) {
      slides.push(
        createSlide('media', {
          kicker: 'TESTIMONY',
          title: testimony.testifierName || undefined,
          feature: 'testimony',
          mediaId: item.mediaId,
          source,
        }),
      );
    }
  }
  return slides;
}

export function testimonyToSlides(testimony: Testimony, options: GenerateOptions = {}): Slide[] {
  if (testimony.kind === 'ordinary') return ordinaryTestimonyToSlides(testimony, options);
  return documentedTestimonyToSlides(testimony, options);
}
