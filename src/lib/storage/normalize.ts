import type { AppData, AppSettings, PresentationTheme } from '../../types';
import { defaultData, defaultSettings, makeTheme } from '../defaults';

/**
 * Merge loaded data with defaults so older or partial local data always
 * yields a complete AppData object.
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
  };
  const theme: PresentationTheme = settings.theme;
  settings.theme = {
    ...theme,
    lowerThird: { ...defaults.theme.lowerThird, ...(theme.lowerThird ?? {}) },
    ticker: { ...defaults.theme.ticker, ...(theme.ticker ?? {}) },
  };

  const arrayOr = <T>(value: T[] | undefined, fallback: T[]): T[] =>
    Array.isArray(value) ? value : fallback;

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
    translations: arrayOr(input.translations, []),
    settings,
    activeProgrammeId: input.activeProgrammeId ?? null,
  };
}
