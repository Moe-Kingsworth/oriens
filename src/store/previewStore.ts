import { create } from 'zustand';
import type { FeatureKey, FeatureStyleSettings, LiveState, MediaAsset, Slide } from '../types';
import { numberSlides, padSlideNumber, snapshotSlidesForLive } from '../lib/slides/features';
import { buildLiveState } from '../lib/live/buildLiveState';
import { useAppStore } from './appStore';
import { useLiveStore } from './liveStore';

export type PreviewFormat = 'fullscreen' | 'lower-third';

export interface SetPreviewInput {
  slides: Slide[];
  title: string;
  feature?: FeatureKey | null;
  format?: PreviewFormat;
  index?: number;
  /** Renumber outlined slide numbers sequentially for the preview deck (default true). */
  renumber?: boolean;
}

export interface PreviewStore {
  slides: Slide[];
  index: number;
  title: string;
  feature: FeatureKey | null;
  format: PreviewFormat;
  contentKey: string;

  setPreview: (input: SetPreviewInput) => void;
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
  first: () => void;
  last: () => void;
  setFormat: (format: PreviewFormat) => void;
  /** Refresh preview slide content (e.g. inline editing) without restarting animations. */
  updateSlides: (slides: Slide[], title?: string) => void;
  clearPreview: () => void;
  /** Explicitly transition the previewed content to Live. Never called implicitly. */
  sendPreviewToLive: () => boolean;
}

let previewKeyCounter = 0;

const NUMBERED_FEATURES: FeatureKey[] = ['announcements', 'hymns', 'notes', 'testimony'];

export const usePreviewStore = create<PreviewStore>((set, get) => ({
  slides: [],
  index: 0,
  title: '',
  feature: null,
  format: 'fullscreen',
  contentKey: '',

  setPreview: (input) => {
    if (input.slides.length === 0) return;
    const firstFeature = input.slides[0]?.feature ?? null;
    const feature = input.feature ?? firstFeature;
    const requestedFormat = input.format ?? (feature === 'notes' ? 'lower-third' : 'fullscreen');
    // Lower-third output is supported for Notes; other features are fullscreen.
    const format: PreviewFormat =
      feature === 'notes' && requestedFormat === 'lower-third' ? 'lower-third' : 'fullscreen';
    const renumber = input.renumber ?? (feature ? NUMBERED_FEATURES.includes(feature) : false);
    const slides = renumber ? numberSlides(input.slides) : input.slides;
    previewKeyCounter += 1;
    const index = Math.max(0, Math.min(input.index ?? 0, slides.length - 1));
    set({
      slides,
      index,
      title: input.title,
      feature,
      format,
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
    if (format === 'lower-third' && feature !== 'notes') return;
    set({ format });
  },

  updateSlides: (slides, title) => {
    const state = get();
    if (state.slides.length === 0 || slides.length === 0) return;
    const renumber = state.feature ? NUMBERED_FEATURES.includes(state.feature) : false;
    const nextSlides = renumber ? numberSlides(slides) : slides;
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
      contentKey: '',
    }),

  sendPreviewToLive: () => {
    const preview = get();
    const slide = preview.slides[preview.index];
    if (!slide || preview.slides.length === 0) return false;
    const settings = useAppStore.getState().data.settings;
    const live = useLiveStore.getState();

    if (preview.feature === 'notes' && preview.format === 'lower-third') {
      // Notes are a lower-third layer: keep the current live slide, overlay the note.
      live.showNote(
        { heading: slide.title ?? '', text: slide.body ?? '' },
        preview.index,
        preview.slides.length,
      );
      return true;
    }

    // A new fullscreen feature replaces previous presentation content; remove a
    // note lower third from another feature to prevent stacked layers.
    if (live.lowerThird.kind === 'note' && live.lowerThird.visible) {
      live.clearLowerThird();
    }
    const snapshot = snapshotSlidesForLive(preview.slides, settings.featureStyles);
    useLiveStore.getState().presentSlides(snapshot, preview.title, preview.index);
    return true;
  },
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
  preview: Pick<PreviewStore, 'slides' | 'index' | 'title' | 'feature' | 'format' | 'contentKey'>,
  settings: ReturnType<typeof useAppStore.getState>['data']['settings'],
  media: MediaAsset[],
  liveState?: LiveState | null,
  now = 0,
): LiveState {
  const slide = preview.slides[preview.index] ?? null;
  if (preview.feature === 'notes' && preview.format === 'lower-third' && slide) {
    const noteStyle = settings.featureStyles.notes;
    const noteAnimation = noteStyle.animation;
    const number = slide.slideNumber ?? padSlideNumber(preview.index);
    return buildLiveState({
      revision: 0,
      mode: 'live',
      slide: liveState?.mode === 'live' ? liveState.slide : null,
      index: preview.index,
      total: preview.slides.length,
      sourceTitle: preview.title,
      contentKey: preview.contentKey,
      lowerThird: {
        visible: true,
        kind: 'note',
        name: '',
        title: '',
        description: '',
        noteHeading: slide.title ?? '',
        noteText: slide.body ?? '',
        noteIndex: preview.index,
        noteTotal: preview.slides.length,
        noteSlideNumber: number,
        noteStyle,
        noteAnimation,
        noteFormat: 'lower-third',
      },
      settings,
      announcements: [],
      media,
      now,
    });
  }

  const styled = slide ? stylePreviewSlide(slide, settings.featureStyles) : null;
  return buildLiveState({
    revision: 0,
    mode: styled ? 'live' : 'hidden',
    slide: styled,
    index: preview.index,
    total: preview.slides.length,
    sourceTitle: preview.title,
    contentKey: preview.contentKey,
    lowerThird: {
      visible: false,
      name: '',
      title: '',
      description: '',
    },
    settings,
    announcements: [],
    media,
    now,
  });
}
