import type { AppData, ProgrammeItem, Slide } from '../../types';
import { loadTranslationCached } from '../../store/bibleStore';
import { DEFAULT_TRANSLATION_ID } from '../bible/bundled';
import { parseReference } from '../bible/books';
import { formatTranslationLabel, getPassage } from '../bible/translations';
import {
  announcementsToFeatureSlides,
  biblePassageToFeatureSlides,
  hymnToFeatureSlides,
  prayerToFeatureSlides,
  testimonyToFeatureSlides,
} from './features';
import { createSlide, prayerPointToSlides, sermonToSlides } from './generate';

/**
 * Turn a service programme item into presentation slides using the latest
 * library data. Bible items use the active translation when one is loaded.
 */
export async function slidesForProgrammeItem(
  item: ProgrammeItem,
  data: AppData,
  translationId?: string | null,
): Promise<Slide[]> {
  switch (item.kind) {
    case 'section':
      return [
        createSlide('title', {
          kicker: 'SERVICE',
          title: item.title || 'Service Section',
          body: item.note || undefined,
        }),
      ];
    case 'custom':
      return [
        createSlide('content', {
          title: item.title || undefined,
          body: item.customText || item.note || item.title || '',
        }),
      ];
    case 'hymn': {
      const hymn = data.hymns.find((h) => h.id === item.refId);
      if (!hymn) return [];
      const number = data.hymns.findIndex((h) => h.id === hymn.id) + 1;
      return hymnToFeatureSlides(hymn, { hymnNumber: number > 0 ? number : undefined });
    }
    case 'bible': {
      const referenceText = item.reference?.trim() || item.title.trim();
      const parsed = parseReference(referenceText);
      if (parsed) {
        const translation = await loadTranslationCached(translationId || DEFAULT_TRANSLATION_ID);
        const passage = getPassage(
          translation,
          parsed.bookId,
          parsed.chapter,
          parsed.verseStart,
          parsed.verseEnd,
        );
        if (passage) {
          return biblePassageToFeatureSlides({
            bookId: parsed.bookId,
            chapter: parsed.chapter,
            reference: passage.reference,
            verses: passage.verses,
            translationLabel: translation ? formatTranslationLabel(translation.meta) : undefined,
          });
        }
        if (item.customText?.trim()) {
          return biblePassageToFeatureSlides({
            reference: referenceText,
            verses: [{ number: parsed.verseStart ?? 1, text: item.customText }],
            translationLabel: item.note || undefined,
          });
        }
        return biblePassageToFeatureSlides({ reference: referenceText, verses: [] });
      }
      if (item.customText?.trim()) {
        return [
          createSlide('scripture', {
            reference: item.title || undefined,
            body: item.customText,
          }),
        ];
      }
      return item.title ? [createSlide('title', { kicker: 'SCRIPTURE', title: item.title })] : [];
    }
    case 'prayer': {
      const prayer = data.prayers?.find((p) => p.id === item.refId);
      if (prayer) {
        return prayerToFeatureSlides(prayer);
      }
      // Backward compatibility for programmes created before flat prayers.
      for (const category of data.prayerCategories) {
        const point = category.points.find((p) => p.id === item.refId);
        if (point) return prayerPointToSlides(category.name, point);
      }
      return [];
    }
    case 'sermon': {
      const sermon = data.sermons.find((s) => s.id === item.refId);
      return sermon ? sermonToSlides(sermon) : [];
    }
    case 'announcement': {
      const announcement = data.announcements.find((a) => a.id === item.refId);
      if (!announcement) return [];
      const index = data.announcements.findIndex((a) => a.id === announcement.id);
      return announcementsToFeatureSlides([announcement], index >= 0 ? index : 0);
    }
    case 'testimony': {
      const testimony = data.testimonies.find((t) => t.id === item.refId);
      return testimony ? testimonyToFeatureSlides(testimony) : [];
    }
    case 'speaker': {
      const speaker = data.speakers.find((s) => s.id === item.refId);
      if (!speaker) return [];
      return [
        createSlide('title', {
          kicker: 'SPEAKER',
          title: speaker.name,
          body: [speaker.title, speaker.description].filter(Boolean).join('\n') || undefined,
        }),
      ];
    }
    case 'ticker':
      return [];
    default:
      return [];
  }
}
