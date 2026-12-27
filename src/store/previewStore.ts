import { create } from 'zustand';
import type {
  BibleLowerThirdSettings,
  FeatureKey,
  FeatureStyleSettings,
  LiveState,
  MediaAsset,
  PresentationMode,
  Slide,
} from '../types';
import { numberSlides, padSlideNumber } from '../lib/slides/features';
import { buildLiveState } from '../lib/live/buildLiveState';
import { useAppStore } from './appStore';

export type PreviewFormat = PresentationMode;

/** Speaker (Pastor Card) previewed as a lower third on the shared Preview channel. */
export interface PreviewSpeakerCard {
  name: string;
  title?: string;
  description?: string;
  photoMediaId?: string;
}

export interface SetPreviewInput {
  slides: Slide[];
  title: string;
  feature?: FeatureKey | null;
  format?: PreviewFormat;
  /** Bible lower-third layout overrides (only used for Bible lower thirds). */
  bibleLowerThird?: Partial<BibleLowerThirdSettings>;
  index?: number;
  /** Renumber outlined slide numbers sequentially for the preview deck (default true). */
  renumber?: boolean;
  /** Optional library id used to keep an edit in sync with the prepared preview. */
  sourceId?: string | null;
  /**
   * Identity of the presentation being prepared. Used to decide whether an
   * update belongs to the presentation already on air (update Live) or a
   * different presentation (Preview only).
   */
  presentationKey?: string | null;
  /** Optional full deck for later content updates within the same on-air presentation. */
  deck?: Slide[];
}

export interface PreviewStore {
  slides: Slide[];
  index: number;
  title: string;
  feature: FeatureKey | null;
  format: PreviewFormat;
  /** Bible lower-third layout snapshot while previewing a Bible lower third. */
  bibleLowerThird: BibleLowerThirdSettings | null;
  /** Speaker lower-third preview (Pastor Card) — never sent to Live directly. */
  speakerCard: PreviewSpeakerCard | null;
  /** Optional owning library id (e.g. presentation or speaker). */
  sourceId: string | null;
  /** Identity of the prepared presentation (null when unknown — fail-safe Preview only). */
  presentationKey: string | null;
  contentKey: string;

  setPreview: (input: SetPreviewInput) => void;
  /** Prepare a speaker lower third (Pastor Card) in Preview. */
  setSpeakerPreview: (speaker: PreviewSpeakerCard, sourceId?: string | null) => void;
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
  first: () => void;
  last: () => void;
  setFormat: (format: PreviewFormat) => void;
  /** Refresh preview slide content (e.g. inline editing) without restarting animations. */
  updateSlides: (slides: Slide[], title?: string) => void;
  clearPreview: () => void;
}

let previewKeyCounter = 0;

const NUMBERED_FEATURES: FeatureKey[] = ['announcements', 'hymns', 'notes', 'testimony'];

/** Production features that support the Lower Third presentation mode. */
export const LOWER_THIRD_FEATURES: FeatureKey[] = [
  'testimony',
  'notes',
  'bible',
  'prayers',
  'announcements',
  'hymns',
  'choir',
];

function sameSlideIdentity(previous: Slide, next: Slide): boolean {
  if (previous.layout !== next.layout) return false;
  if ((previous.source?.kind ?? null) !== (next.source?.kind ?? null)) return false;
  if ((previous.source?.refId ?? null) !== (next.source?.refId ?? null)) return false;
  if ((previous.hymn?.frame ?? null) !== (next.hymn?.frame ?? null)) return false;
  if ((previous.hymn?.verseNumber ?? null) !== (next.hymn?.verseNumber ?? null)) return false;
  return true;
}

/** Preserve stable slide IDs across content refreshes where the slide identity matches. */
export function preserveSlideIds(next: Slide[], previous: Slide[]): Slide[] {
  return next.map((slide, index) => {
    const old = previous[index];
    if (old && sameSlideIdentity(old, slide)) return { ...slide, id: old.id };
    return slide;
  });
}

/** True when the shared Preview holds prepared content (slides or a lower third). */
export function hasPreviewContent(preview: Pick<PreviewStore, 'slides' | 'speakerCard'>): boolean {
  return preview.slides.length > 0 || preview.speakerCard !== null;
}

export const usePreviewStore = create<PreviewStore>((set, get) => ({
  slides: [],
  index: 0,
  title: '',
  feature: null,
  format: 'fullscreen',
  bibleLowerThird: null,
  speakerCard: null,
  sourceId: null,
  presentationKey: null,
  contentKey: '',

  setPreview: (input) => {
    if (input.slides.length === 0) return;
    const firstFeature = input.slides[0]?.feature ?? null;
    const feature = input.feature ?? firstFeature;
    const requestedFormat = input.format ?? (feature === 'notes' ? 'lower-third' : 'fullscreen');
    // Lower-third output is supported for the Phase 2 production features and Bible.
    const supportsLowerThird = LOWER_THIRD_FEATURES.includes(feature as FeatureKey);
    const format: PreviewFormat =
      supportsLowerThird && requestedFormat === 'lower-third' ? 'lower-third' : 'fullscreen';
    const renumber = input.renumber ?? (feature ? NUMBERED_FEATURES.includes(feature) : false);
    const slides = renumber ? numberSlides(input.slides) : input.slides;
    previewKeyCounter += 1;
    const index = Math.max(0, Math.min(input.index ?? 0, slides.length - 1));
    const bibleSettings =
      feature === 'bible' && format === 'lower-third' && input.bibleLowerThird
        ? { ...useAppStore.getState().data.settings.bible.lowerThird, ...input.bibleLowerThird }
        : null;
    set({
      slides,
      index,
      title: input.title,
      feature,
      format,
      bibleLowerThird: bibleSettings,
      speakerCard: null,
      sourceId: input.sourceId ?? null,
      presentationKey: input.presentationKey ?? input.sourceId ?? null,
      contentKey: `preview-${Date.now()}-${previewKeyCounter}`,
    });
  },

  setSpeakerPreview: (speaker, sourceId = null) => {
    previewKeyCounter += 1;
    set({
      slides: [],
      index: 0,
      title: speaker.name || 'Lower third',
      feature: null,
      format: 'fullscreen',
      bibleLowerThird: null,
      speakerCard: {
        name: speaker.name,
        title: speaker.title ?? '',
        description: speaker.description ?? '',
        photoMediaId: speaker.photoMediaId,
      },
      sourceId,
      presentationKey: sourceId ? `speaker:${sourceId}` : null,
      contentKey: `preview-${Date.now()}-${previewKeyCounter}`,
    });
  },

  next: () => {
    const { slides, index } = get();
    if (slides.length === 0) return;
    set({ index: Math.min(index + 1, slides.length - 1) });
  },

  prev: () => {
    const { slides, index } = get();
    if (slides.length === 0) return;
    set({ index: Math.max(index - 1, 0) });
  },

  goTo: (index) => {
    const { slides } = get();
    if (slides.length === 0) return;
    set({ index: Math.max(0, Math.min(index, slides.length - 1)) });
  },

  first: () => get().goTo(0),
  last: () => get().goTo(get().slides.length - 1),

  setFormat: (format) => {
    const { feature } = get();
    if (format === 'lower-third' && (!feature || !LOWER_THIRD_FEATURES.includes(feature))) return;
    // Bible lower-third layout is read from current settings (Quick Actions and
    // Settings update it live); no stale snapshot is kept between format changes.
    set({ format, bibleLowerThird: null });
  },

  updateSlides: (slides, title) => {
    const state = get();
    if (state.slides.length === 0 || slides.length === 0) return;
    const renumber = state.feature ? NUMBERED_FEATURES.includes(state.feature) : false;
    const renumbered = renumber ? numberSlides(slides) : slides;
    const nextSlides = preserveSlideIds(renumbered, state.slides);
    set({
      slides: nextSlides,
      index: Math.min(state.index, nextSlides.length - 1),
      title: title ?? state.title,
    });
  },

  clearPreview: () =>
    set({
      slides: [],
      index: 0,
      title: '',
      feature: null,
      format: 'fullscreen',
      bibleLowerThird: null,
      speakerCard: null,
      sourceId: null,
      presentationKey: null,
      contentKey: '',
    }),
}));

/** Resolve preview slide style against current live settings (settings preview instantly). */
export function stylePreviewSlide(
  slide: Slide,
  styles: Record<FeatureKey, FeatureStyleSettings>,
): Slide {
  const feature = slide.feature;
  if (!feature) return slide;
  const style = styles[feature];
  return {
    ...slide,
    featureStyle: style,
    animation: style?.animation,
  };
}

/**
 * Build an accurate audience facing LiveState for the Preview panel. Preview
 * always renders through the same PresentationStage/SlideRenderer pipeline as
 * OBS output, using the current settings (not the frozen Live snapshot).
 */
export function buildPreviewPresentation(
  preview: Pick<PreviewStore, 'slides' | 'index' | 'title' | 'feature' | 'format' | 'contentKey'> &
    Partial<Pick<PreviewStore, 'bibleLowerThird' | 'speakerCard' | 'presentationKey'>>,
  settings: ReturnType<typeof useAppStore.getState>['data']['settings'],
  media: MediaAsset[],
  liveState?: LiveState | null,
  now = 0,
): LiveState {
  const slide = preview.slides[preview.index] ?? null;

  // Pastor Card / speaker lower third preview on the independent Preview channel.
  if (preview.speakerCard && preview.slides.length === 0) {
    const card = preview.speakerCard;
    return buildLiveState({
      revision: 0,
      mode: 'live',
      presentationMode: 'lower-third',
      slide: liveState?.mode === 'live' ? liveState.slide : null,
      index: 0,
      total: 0,
      sourceTitle: preview.title || card.name || 'Lower third',
      contentKey: preview.contentKey,
      presentationKey: preview.presentationKey ?? null,
      lowerThird: {
        visible: true,
        kind: 'speaker',
        name: card.name ?? '',
        title: card.title ?? '',
        description: card.description ?? '',
        photoMediaId: card.photoMediaId,
      },
      settings,
      announcements: useAppStore.getState().data.announcements,
      media,
      now,
    });
  }

  if (preview.feature === 'notes' && preview.format === 'lower-third' && slide) {
    const noteStyle = settings.featureStyles.notes;
    const noteAnimation = noteStyle.animation;
    const number = slide.slideNumber ?? padSlideNumber(preview.index);
    return buildLiveState({
      revision: 0,
      mode: 'live',
      presentationMode: 'lower-third',
      slide: liveState?.mode === 'live' ? liveState.slide : null,
      index: preview.index,
      total: preview.slides.length,
      sourceTitle: preview.title,
      contentKey: preview.contentKey,
      presentationKey: preview.presentationKey ?? null,
      lowerThird: {
        visible: true,
        kind: 'note',
        name: '',
        title: '',
        description: '',
        noteHeading: slide.title ?? '',
        noteText: slide.body ?? '',
        noteReferences: slide.references ?? [],
        noteIndex: preview.index,
        noteTotal: preview.slides.length,
        noteSlideNumber: number,
        noteStyle,
        noteAnimation,
        noteFormat: 'lower-third',
      },
      settings,
      announcements: useAppStore.getState().data.announcements,
      media,
      now,
    });
  }

  if (preview.feature === 'bible' && preview.format === 'lower-third' && slide) {
    const lowerThirdSettings = preview.bibleLowerThird ?? settings.bible.lowerThird;
    const styledSlide = stylePreviewSlide(slide, settings.featureStyles);
    return buildLiveState({
      revision: 0,
      mode: 'live',
      presentationMode: 'lower-third',
      slide: null,
      index: preview.index,
      total: preview.slides.length,
      sourceTitle: preview.title,
      contentKey: preview.contentKey,
      presentationKey: preview.presentationKey ?? null,
      lowerThird: {
        visible: true,
        kind: 'bible',
        name: styledSlide.reference ?? '',
        title: '',
        description: '',
        bible: {
          slide: styledSlide,
          settings: lowerThirdSettings,
          pageIndex: preview.index,
          pageTotal: preview.slides.length,
        },
      },
      settings,
      announcements: useAppStore.getState().data.announcements,
      media,
      now,
    });
  }

  if (
    slide &&
    preview.format === 'lower-third' &&
    preview.feature &&
    LOWER_THIRD_FEATURES.includes(preview.feature) &&
    preview.feature !== 'notes' &&
    preview.feature !== 'bible'
  ) {
    const styledSlide = stylePreviewSlide(slide, settings.featureStyles);
    return buildLiveState({
      revision: 0,
      mode: 'live',
      presentationMode: 'lower-third',
      slide: null,
      index: preview.index,
      total: preview.slides.length,
      sourceTitle: preview.title,
      contentKey: preview.contentKey,
      presentationKey: preview.presentationKey ?? null,
      lowerThird: {
        visible: true,
        kind: 'feature',
        name: preview.title,
        title: '',
        description: '',
        featureSlide: { slide: styledSlide, feature: preview.feature },
      },
      settings,
      announcements: useAppStore.getState().data.announcements,
      media,
      now,
    });
  }

  const styled = slide ? stylePreviewSlide(slide, settings.featureStyles) : null;
  return buildLiveState({
    revision: 0,
    mode: styled ? 'live' : 'hidden',
    presentationMode: 'fullscreen',
    slide: styled,
    index: preview.index,
    total: preview.slides.length,
    sourceTitle: preview.title,
    contentKey: preview.contentKey,
    presentationKey: preview.presentationKey ?? null,
    lowerThird: {
      visible: false,
      name: '',
      title: '',
      description: '',
    },
    settings,
    announcements: useAppStore.getState().data.announcements,
    media,
    now,
  });
}
