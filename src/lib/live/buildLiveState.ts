import type {
  Announcement,
  AppSettings,
  LiveLowerThird,
  LiveState,
  MediaAsset,
  OutputMode,
  PresentationMode,
  Slide,
  TickerSettings,
} from '../../types';
import { todayIso } from '../id';

export interface LiveComputationInput {
  revision: number;
  mode: OutputMode;
  /** Audience-facing presentation mode: Fullscreen or Lower Third. */
  presentationMode?: PresentationMode;
  slide: Slide | null;
  index: number;
  total: number;
  sourceTitle: string;
  contentKey?: string;
  presentationKey?: string | null;
  lowerThird: Omit<LiveLowerThird, 'options' | 'appearance'>;
  settings: AppSettings;
  announcements: Announcement[];
  media?: MediaAsset[];
  now?: number;
}

/**
 * Build the ticker text from optional urgent announcements (not expired) and
 * the operator's custom ticker text.
 */
export function computeTickerText(
  ticker: TickerSettings,
  announcements: Announcement[],
  today: string = todayIso(),
): string {
  const parts: string[] = [];
  if (ticker.includeUrgent) {
    for (const ann of announcements) {
      if (!ann.urgent) continue;
      if (ann.expiryDate && ann.expiryDate < today) continue;
      const scrollText = (ann.scrollText ?? '').trim();
      if (scrollText) {
        parts.push(scrollText);
        continue;
      }
      const title = ann.title.trim();
      const description = ann.description.trim();
      if (!title && !description) continue;
      parts.push(description ? `${title} — ${description}` : title);
    }
  }
  if (ticker.text.trim()) parts.push(ticker.text.trim());
  return parts.join('     •     ');
}

export function isAnnouncementActive(
  announcement: Announcement,
  today: string = todayIso(),
): boolean {
  if (announcement.expiryDate && announcement.expiryDate < today) return false;
  if (announcement.date && announcement.date > today) return false;
  return true;
}

/**
 * Produce the complete audience-facing snapshot. Output pages are pure
 * renderers of this object — they need no access to application state.
 */
export function buildLiveState(input: LiveComputationInput): LiveState {
  const { settings, lowerThird } = input;
  const mediaTypes: Record<string, string> = {};
  if (input.media) {
    const wanted = new Set<string>();
    if (settings.theme.backgroundImageId) wanted.add(settings.theme.backgroundImageId);
    if (input.slide?.mediaId) wanted.add(input.slide.mediaId);
    if (input.slide?.backgroundMediaId) wanted.add(input.slide.backgroundMediaId);
    const bgId = input.slide?.featureStyle?.backgroundMediaId;
    if (bgId) wanted.add(bgId);
    if (lowerThird.visible && lowerThird.photoMediaId) wanted.add(lowerThird.photoMediaId);
    const featureSlide = lowerThird.featureSlide?.slide;
    if (lowerThird.visible && featureSlide) {
      if (featureSlide.mediaId) wanted.add(featureSlide.mediaId);
      if (featureSlide.backgroundMediaId) wanted.add(featureSlide.backgroundMediaId);
      const fsBg = featureSlide.featureStyle?.backgroundMediaId;
      if (fsBg) wanted.add(fsBg);
    }
    const noteBg = lowerThird.noteStyle?.backgroundMediaId;
    if (lowerThird.visible && noteBg) wanted.add(noteBg);
    const bibleBg = lowerThird.bible?.settings.backgroundMediaId;
    if (lowerThird.visible && bibleBg) wanted.add(bibleBg);
    for (const asset of input.media) {
      if (wanted.has(asset.id)) mediaTypes[asset.id] = asset.mime;
    }
  }
  return {
    revision: input.revision,
    updatedAt: input.now ?? Date.now(),
    mode: input.mode,
    presentationMode: input.presentationMode ?? 'fullscreen',
    slide: input.slide,
    index: input.index,
    total: input.total,
    sourceTitle: input.sourceTitle,
    contentKey: input.contentKey,
    presentationKey: input.presentationKey ?? null,
    theme: settings.theme,
    display: { ...settings.display },
    mediaTypes,
    ticker: {
      enabled: settings.ticker.enabled,
      text: computeTickerText(settings.ticker, input.announcements),
      appearance: settings.theme.ticker,
    },
    lowerThird: {
      ...lowerThird,
      options: { ...settings.lowerThird },
      appearance: { ...settings.theme.lowerThird },
    },
  };
}

/** Media ids referenced by a live state (used to sync blobs to the relay). */
export function collectLiveMediaIds(state: LiveState): string[] {
  const ids = new Set<string>();
  if (state.theme.backgroundImageId) ids.add(state.theme.backgroundImageId);
  if (state.slide?.mediaId) ids.add(state.slide.mediaId);
  if (state.slide?.backgroundMediaId) ids.add(state.slide.backgroundMediaId);
  if (state.slide?.featureStyle?.backgroundMediaId)
    ids.add(state.slide.featureStyle.backgroundMediaId);
  if (state.lowerThird.visible && state.lowerThird.photoMediaId)
    ids.add(state.lowerThird.photoMediaId);
  const featureSlide = state.lowerThird.featureSlide?.slide;
  if (state.lowerThird.visible && featureSlide) {
    if (featureSlide.mediaId) ids.add(featureSlide.mediaId);
    if (featureSlide.backgroundMediaId) ids.add(featureSlide.backgroundMediaId);
    if (featureSlide.featureStyle?.backgroundMediaId)
      ids.add(featureSlide.featureStyle.backgroundMediaId);
  }
  if (state.lowerThird.visible && state.lowerThird.noteStyle?.backgroundMediaId)
    ids.add(state.lowerThird.noteStyle.backgroundMediaId);
  if (state.lowerThird.visible && state.lowerThird.bible?.settings.backgroundMediaId)
    ids.add(state.lowerThird.bible.settings.backgroundMediaId);
  return [...ids];
}
