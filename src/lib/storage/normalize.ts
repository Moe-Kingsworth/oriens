import type { AppData, AppSettings, PresentationTheme, TranslationMeta } from '../../types';
import { bundledTranslationMetas, isBundledTranslationId } from '../bible/bundled';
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
    lowerThird: { ...defaults.theme.lowerThird, ...(theme.lowerThird ?? {}) },
    ticker: { ...defaults.theme.ticker, ...(theme.ticker ?? {}) },
  };

  const arrayOr = <T>(value: T[] | undefined, fallback: T[]): T[] =>
    Array.isArray(value) ? value : fallback;

  const importedTranslations = arrayOr(input.translations, [])
    .map(normalizeImportedTranslation)
    .filter((meta): meta is TranslationMeta => meta !== null);

  return {
    schemaVersion: 1,
    hymns: arrayOr(input.hymns, base.hymns),
    prayerCategories: arrayOr(input.prayerCategories, base.prayerCategories),
    announcements: arrayOr(input.announcements, []),
    speakers: arrayOr(input.speakers, []),
    sermons: arrayOr(input.sermons, []),
    testimonies: arrayOr(input.testimonies, []),
    media: arrayOr(input.media, []),
    programmes: arrayOr(input.programmes, []),
    presentations: arrayOr(input.presentations, []),
    manualPassages: arrayOr(input.manualPassages, []),
    translations: [...bundledTranslationMetas(), ...importedTranslations],
    settings,
    activeProgrammeId: input.activeProgrammeId ?? null,
  };
}
