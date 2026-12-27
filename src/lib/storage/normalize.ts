import type {
  Announcement,
  AppData,
  AppSettings,
  ChoirLyrics,
  Hymn,
  Note,
  Prayer,
  PresentationTheme,
  TranslationMeta,
} from '../../types';
import { bundledTranslationMetas, isBundledTranslationId } from '../bible/bundled';
import { normalizeBiblePresentationSettings } from '../bible/settings';
import { normalizeFeatureStyles, normalizePresets } from '../features';
import { normalizeLowerThirdAppearance } from '../lowerThird';
import {
  BRAND_BACKGROUND,
  LEGACY_BRAND_BACKGROUND,
  defaultData,
  defaultSettings,
  makeTheme,
} from '../defaults';

function normalizeImportedTranslation(raw: unknown): TranslationMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const meta = raw as Partial<TranslationMeta>;
  if (
    typeof meta.id !== 'string' ||
    typeof meta.name !== 'string' ||
    typeof meta.abbreviation !== 'string' ||
    isBundledTranslationId(meta.id) ||
    meta.availability === 'bundled'
  ) {
    return null;
  }
  return {
    id: meta.id,
    name: meta.name,
    abbreviation: meta.abbreviation,
    language: typeof meta.language === 'string' ? meta.language : 'Undetermined',
    licence: typeof meta.licence === 'string' ? meta.licence : 'Unspecified',
    sourceUrl: typeof meta.sourceUrl === 'string' ? meta.sourceUrl : '',
    verseCount: typeof meta.verseCount === 'number' ? meta.verseCount : 0,
    importedAt: typeof meta.importedAt === 'string' ? meta.importedAt : '',
    availability: 'imported',
    copyrightNotice: meta.copyrightNotice,
    territorialRestrictions: meta.territorialRestrictions,
    trademarkNotice: meta.trademarkNotice,
    licenceUrl: meta.licenceUrl,
    notes: meta.notes,
    sourceName: meta.sourceName,
  };
}

/**
 * Merge loaded data with defaults so older or partial local data always
 * yields a complete AppData object. Built-in bundled translations are always
 * present (and cannot be removed), followed by any user-imported translations.
 */
export function normalizeAppData(raw: unknown): AppData {
  const base = defaultData();
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Partial<AppData>;
  const rawSettings = (input.settings ?? {}) as Partial<AppSettings>;
  const defaults = defaultSettings();
  const settings: AppSettings = {
    ...defaults,
    ...rawSettings,
    theme: { ...makeTheme(defaults.theme), ...(rawSettings.theme ?? {}) },
    display: { ...defaults.display, ...(rawSettings.display ?? {}) },
    obs: { ...defaults.obs, ...(rawSettings.obs ?? {}) },
    ticker: { ...defaults.ticker, ...(rawSettings.ticker ?? {}) },
    lowerThird: { ...defaults.lowerThird, ...(rawSettings.lowerThird ?? {}) },
    relayUrl: typeof rawSettings.relayUrl === 'string' ? rawSettings.relayUrl : defaults.relayUrl,
    previewShowSample:
      typeof rawSettings.previewShowSample === 'boolean'
        ? rawSettings.previewShowSample
        : defaults.previewShowSample,
    uiTheme: rawSettings.uiTheme === 'light' ? 'light' : 'dark',
    quickActionsOpen:
      typeof rawSettings.quickActionsOpen === 'boolean'
        ? rawSettings.quickActionsOpen
        : defaults.quickActionsOpen,
    featureStyles: normalizeFeatureStyles(rawSettings.featureStyles),
    presets: normalizePresets(rawSettings.presets),
    activePresetId:
      typeof rawSettings.activePresetId === 'string' ? rawSettings.activePresetId : null,
    bible: normalizeBiblePresentationSettings(rawSettings.bible),
  };
  // Backward-compatible migration: existing local data saved with the old
  // SHILOH default background/source name adopts the Oriens defaults without
  // discarding the user's content or custom values.
  if (rawSettings.theme?.backgroundColor === LEGACY_BRAND_BACKGROUND) {
    settings.theme = { ...settings.theme, backgroundColor: BRAND_BACKGROUND };
  }
  if (rawSettings.obs?.sourceName === 'SHILOH Presentation') {
    settings.obs = { ...settings.obs, sourceName: defaults.obs.sourceName };
  }
  const theme: PresentationTheme = settings.theme;
  settings.theme = {
    ...theme,
    lowerThird: normalizeLowerThirdAppearance(theme.lowerThird),
    ticker: { ...defaults.theme.ticker, ...(theme.ticker ?? {}) },
  };

  const arrayOr = <T>(value: T[] | undefined, fallback: T[]): T[] =>
    Array.isArray(value) ? value : fallback;

  const importedTranslations = arrayOr(input.translations, [])
    .map(normalizeImportedTranslation)
    .filter((meta): meta is TranslationMeta => meta !== null);

  const legacyCategories = arrayOr(input.prayerCategories, []);
  // Backward-compatible migration: existing category-based prayer points are
  // collected into the new flat prayer list (no forced categories).
  let prayers: Prayer[];
  if (Array.isArray(input.prayers)) {
    prayers = input.prayers.map((item) => ({
      id: item.id,
      title: item.title ?? '',
      text: item.text ?? '',
      parts: Array.isArray(item.parts)
        ? item.parts.filter((part) => typeof part === 'string')
        : undefined,
      reference: item.reference ?? '',
      scriptureText: item.scriptureText ?? '',
      createdAt: item.createdAt ?? '',
      updatedAt: item.updatedAt ?? '',
    }));
  } else {
    prayers = legacyCategories.flatMap((category) =>
      (category.points ?? []).map((point) => ({
        id: point.id,
        title: point.title ?? '',
        text: point.description ?? '',
        parts: undefined,
        reference: point.reference ?? '',
        scriptureText: point.scriptureText ?? '',
        createdAt: '',
        updatedAt: '',
      })),
    );
  }

  const notes: Note[] = arrayOr(input.notes, []).map((note) => ({
    id: note.id,
    heading: note.heading ?? '',
    text: note.text ?? '',
    references: Array.isArray(note.references)
      ? note.references.filter((ref) => typeof ref === 'string')
      : undefined,
    createdAt: note.createdAt ?? '',
    updatedAt: note.updatedAt ?? '',
  }));

  const announcements: Announcement[] = arrayOr(input.announcements, []).map((ann) => ({
    ...ann,
    label: ann.label ?? '',
    subtitle: ann.subtitle ?? '',
    slideType: ann.slideType ?? undefined,
    bgVariant: ann.bgVariant ?? undefined,
    items: Array.isArray(ann.items) ? ann.items : undefined,
    parts: Array.isArray(ann.parts)
      ? ann.parts.filter((part) => typeof part === 'string')
      : undefined,
    scrollText: typeof ann.scrollText === 'string' ? ann.scrollText : undefined,
  }));

  const hymns: Hymn[] = arrayOr(input.hymns, base.hymns).map((hymn) => ({
    ...hymn,
    sections: Array.isArray(hymn.sections)
      ? hymn.sections
          .filter(
            (section) =>
              section && typeof section === 'object' && typeof section.label === 'string',
          )
          .map((section, index) => ({
            id: section.id || `sec-${index}`,
            label: section.label ?? '',
            text: section.text ?? '',
          }))
      : undefined,
  }));

  const choirLyrics: ChoirLyrics[] = arrayOr(input.choirLyrics, []).map((item) => ({
    id: item.id,
    title: item.title ?? '',
    lines: Array.isArray(item.lines) ? item.lines.filter((line) => typeof line === 'string') : [],
    createdAt: item.createdAt ?? '',
    updatedAt: item.updatedAt ?? '',
  }));

  const testimonies = arrayOr(input.testimonies, []).map((testimony) => ({
    ...testimony,
    title: testimony.title ?? '',
    content: testimony.content ?? '',
    scriptureReference: testimony.scriptureReference ?? '',
  }));

  return {
    schemaVersion: 1,
    hymns,
    prayerCategories: legacyCategories,
    prayers,
    notes,
    choirLyrics,
    announcements,
    speakers: arrayOr(input.speakers, []),
    sermons: arrayOr(input.sermons, []),
    testimonies,
    media: arrayOr(input.media, []),
    programmes: arrayOr(input.programmes, []),
    presentations: arrayOr(input.presentations, []),
    manualPassages: arrayOr(input.manualPassages, []),
    translations: [...bundledTranslationMetas(), ...importedTranslations],
    settings,
    activeProgrammeId: input.activeProgrammeId ?? null,
  };
}
