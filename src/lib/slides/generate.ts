import type {
  Announcement,
  BibleSlideMeta,
  BibleSlideVerse,
  Hymn,
  PrayerPoint,
  Sermon,
  SermonSection,
  Slide,
  SlideLayout,
  Testimony,
} from '../../types';
import { BOOKS_BY_ID } from '../bible/books';
import { formatVerseReferenceLabel } from '../bible/reference';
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
  /** Optional end chapter for cross-chapter passages. */
  chapterEnd?: number;
  reference: string;
  verses: VerseText[];
  /** Per-verse chapter numbers (cross-chapter passages). Defaults to `chapter`. */
  verseChapters?: number[];
  translationLabel?: string;
  /** Translation identity preserved in the slide snapshot. */
  translationId?: string;
  translationAbbreviation?: string;
  translationName?: string;
  /** Optional resolved secondary translation for side-by-side comparison. */
  dual?: BibleSlideDualInput;
  /** Maximum scripture lines (verses) per page. Clamped to 1–2. */
  linesPerPage?: number;
  /** Legacy character-based splitting limit (used only when linesPerPage is not provided). */
  maxChars?: number;
}

export interface BibleDualVerseInput extends VerseText {
  chapter: number;
}

export interface BibleSlideDualInput {
  translationId: string;
  translationAbbreviation: string;
  translationName: string;
  translationLabel: string;
  /** Verses matched by reference; missing verses are absent (never substituted). */
  verses: BibleDualVerseInput[];
  missing: { chapter: number; verse: number }[];
  /** Notice shown when a matching verse is unavailable in the secondary translation. */
  notice?: string | null;
}

/**
 * Group verses into readable presentation pages. Each page shows one or two
 * scripture lines (configurable, maximum two) and preserves the starting
 * verse, verse count, raw and rendered text, reference label and translation
 * identity. A single long verse is split across pages with the same verse
 * number. When a secondary translation is supplied, its verses are matched by
 * chapter and verse number — never by page position — and unavailable verses
 * are reported, never substituted.
 */
export function biblePassageToSlides(
  input: BiblePassageSlidesInput,
  options: GenerateOptions = {},
): Slide[] {
  const rawLines = Number(input.linesPerPage);
  const linesPerPage = Number.isFinite(rawLines)
    ? Math.max(1, Math.min(2, Math.floor(rawLines)))
    : null;
  const maxChars = options.maxChars ?? input.maxChars ?? DEFAULT_SLIDE_CHARS;
  const { bookId, chapter, verses, translationLabel } = input;
  const translationId = input.translationId ?? '';
  const translationAbbreviation = input.translationAbbreviation ?? '';
  const translationName = input.translationName ?? '';
  if (verses.length === 0) {
    if (!input.reference.trim()) return [];
    return [
      createSlide('scripture', {
        reference: input.reference.trim(),
        footer: translationLabel,
        bible: {
          bookId: bookId ?? '',
          bookName: bookId ? getBookName(bookId) : '',
          chapter: chapter ?? 0,
          chapterEnd: input.chapterEnd ?? chapter ?? 0,
          verses: [],
          startVerse: 0,
          verseCount: 0,
          rawText: '',
          renderedText: '',
          reference: input.reference.trim(),
          translationId,
          translationAbbreviation,
          translationName,
          translationLabel: translationLabel ?? '',
        },
      }),
    ];
  }

  interface Unit {
    chapter: number;
    verseNumber: number;
    text: string;
    raw: string;
    chunkIndex: number;
    chunkCount: number;
  }
  const units: Unit[] = [];
  verses.forEach((verse, index) => {
    const text = verse.text.trim();
    if (!text) return;
    const verseChapter = input.verseChapters?.[index] ?? chapter ?? 1;
    if (linesPerPage !== null) {
      if (text.length > (options.maxChars ?? DEFAULT_SLIDE_CHARS) * 3) {
        // Only split exceptionally long verses; ordinary verses never shrink text.
        const parts = chunkText(text, options.maxChars ?? DEFAULT_SLIDE_CHARS * 3);
        parts.forEach((part, partIndex) => {
          units.push({
            chapter: verseChapter,
            verseNumber: verse.number,
            text: part,
            raw: text,
            chunkIndex: partIndex,
            chunkCount: parts.length,
          });
        });
      } else {
        units.push({
          chapter: verseChapter,
          verseNumber: verse.number,
          text,
          raw: text,
          chunkIndex: 0,
          chunkCount: 1,
        });
      }
      return;
    }
    if (text.length > maxChars) {
      const parts = chunkText(text, maxChars);
      parts.forEach((part, partIndex) => {
        units.push({
          chapter: verseChapter,
          verseNumber: verse.number,
          text: part,
          raw: text,
          chunkIndex: partIndex,
          chunkCount: parts.length,
        });
      });
    } else {
      units.push({
        chapter: verseChapter,
        verseNumber: verse.number,
        text,
        raw: text,
        chunkIndex: 0,
        chunkCount: 1,
      });
    }
  });
  if (units.length === 0) return [];

  interface Group {
    units: Unit[];
    length: number;
  }
  const groups: Group[] = [];
  let current: Group | null = null;
  for (const unit of units) {
    if (linesPerPage !== null) {
      if (!current) {
        current = { units: [unit], length: unit.text.length };
        groups.push(current);
        continue;
      }
      const currentUnit = current.units[0];
      const continuingLongVerse =
        currentUnit.chunkCount > 1 &&
        currentUnit.chunkIndex + 1 < currentUnit.chunkCount &&
        unit.verseNumber === currentUnit.verseNumber &&
        unit.chapter === currentUnit.chapter &&
        unit.chunkIndex === currentUnit.chunkIndex + 1 &&
        current.units.length === 1;
      if (continuingLongVerse) {
        // A long verse split across several pages keeps the same verse number
        // and reference on each page.
        current = { units: [unit], length: unit.text.length };
        groups.push(current);
        continue;
      }
      if (current.units.length >= linesPerPage) {
        current = { units: [unit], length: unit.text.length };
        groups.push(current);
        continue;
      }
      current.units.push(unit);
      current.length += 1 + unit.text.length;
      continue;
    }
    const sameVerse =
      current &&
      current.units[0].verseNumber === unit.verseNumber &&
      current.units[0].chapter === unit.chapter;
    const projected = current ? current.length + 1 + unit.text.length : unit.text.length;
    if (current && !sameVerse && projected <= maxChars) {
      current.units.push(unit);
      current.length = projected;
    } else if (current && sameVerse && current.units.length === 1 && projected <= maxChars) {
      current.units.push(unit);
      current.length = projected;
    } else {
      current = { units: [unit], length: unit.text.length };
      groups.push(current);
    }
  }

  const dualLookup = new Map<string, string>();
  if (input.dual) {
    for (const verse of input.dual.verses) {
      const text = verse.text.trim();
      if (text) dualLookup.set(`${verse.chapter}:${verse.number}`, text);
    }
  }

  return groups.map((group, groupIndex) => {
    const first = group.units[0];
    const last = group.units[group.units.length - 1];
    const pageVerses: BibleSlideVerse[] = [];
    const seen = new Set<string>();
    for (const unit of group.units) {
      const key = `${unit.chapter}:${unit.verseNumber}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pageVerses.push({ chapter: unit.chapter, verse: unit.verseNumber, text: unit.raw });
    }
    const reference = bookId
      ? formatVerseReferenceLabel(
          bookId,
          pageVerses.map((v) => ({ chapter: v.chapter, verse: v.verse })),
        )
      : input.reference;
    const body = group.units.map((u) => u.text).join(' ');
    const footerParts: string[] = [];
    if (translationLabel) footerParts.push(translationLabel);
    if (groups.length > 1) footerParts.push(`${groupIndex + 1}/${groups.length}`);

    let dual: BibleSlideMeta['dual'];
    if (input.dual) {
      const dualVerses: BibleSlideVerse[] = [];
      const dualMissing: { chapter: number; verse: number }[] = [];
      const missingSet = new Set(
        input.dual.missing.map((entry) => `${entry.chapter}:${entry.verse}`),
      );
      const examined = new Set<string>();
      for (const unit of group.units) {
        const key = `${unit.chapter}:${unit.verseNumber}`;
        if (examined.has(key)) continue;
        examined.add(key);
        const text = dualLookup.get(key);
        if (text) {
          dualVerses.push({ chapter: unit.chapter, verse: unit.verseNumber, text });
        } else if (missingSet.has(key) || input.dual.verses.length > 0) {
          dualMissing.push({ chapter: unit.chapter, verse: unit.verseNumber });
        } else {
          // The secondary translation is loaded but has no verse with this
          // reference: report it rather than substituting a neighbouring verse.
          dualMissing.push({ chapter: unit.chapter, verse: unit.verseNumber });
        }
      }
      const missing = dualMissing.length > 0;
      dual = {
        translationId: input.dual.translationId,
        translationAbbreviation: input.dual.translationAbbreviation,
        translationName: input.dual.translationName,
        translationLabel: input.dual.translationLabel,
        verses: dualVerses,
        missing: dualMissing,
        notice: missing
          ? (input.dual.notice ??
            `This verse is not available in ${input.dual.translationAbbreviation}.`)
          : null,
      };
    }

    const bible: BibleSlideMeta = {
      bookId: bookId ?? '',
      bookName: bookId ? getBookName(bookId) : '',
      chapter: first.chapter,
      chapterEnd: last.chapter,
      verses: pageVerses,
      startVerse: first.verseNumber,
      verseCount: pageVerses.length,
      rawText: pageVerses.map((v) => v.text).join(' '),
      renderedText: body,
      reference,
      translationId,
      translationAbbreviation,
      translationName,
      translationLabel: translationLabel ?? '',
      dual,
    };

    return createSlide('scripture', {
      reference,
      body,
      footer: footerParts.join(' • ') || undefined,
      source: { kind: 'bible', label: reference },
      bible,
    });
  });
}

function getBookName(bookId: string): string {
  return BOOKS_BY_ID[bookId]?.name ?? bookId;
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
