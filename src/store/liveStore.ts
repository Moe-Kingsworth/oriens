import { create } from 'zustand';
import type {
  AnimationSettings,
  BibleLowerThirdSettings,
  FeatureStyleSettings,
  LiveState,
  Note,
  OutputMode,
  Presentation,
  PresentationMode,
  Slide,
  Speaker,
} from '../types';
import { defaultData } from '../lib/defaults';
import { buildLiveState, collectLiveMediaIds } from '../lib/live/buildLiveState';
import { resetMediaRelayState, syncMediaToRelay } from '../lib/live/mediaRelay';
import { getLiveSync, type SyncStatus } from '../lib/live/sync';
import {
  publishProgramLiveState,
  registerPresentationDeck,
  updatePreviewSafety,
} from '../lib/live/programChannels';
import { snapshotSlidesForLive } from '../lib/slides/features';
import { useAppStore } from './appStore';
import { useObsStore } from './obsStore';

export interface ActiveBibleLowerThird {
  /** Frozen slide snapshot (includes dual translation identities). */
  slide: Slide;
  /** Frozen Bible lower-third layout settings. */
  settings: BibleLowerThirdSettings;
  pageIndex: number;
  pageTotal: number;
}

export interface ActiveLowerThird {
  visible: boolean;
  kind?: 'speaker' | 'note' | 'bible' | 'feature';
  name: string;
  title: string;
  description: string;
  photoMediaId?: string;
  noteHeading?: string;
  noteText?: string;
  noteIndex?: number;
  noteTotal?: number;
  noteSlideNumber?: string;
  noteStyle?: FeatureStyleSettings;
  noteAnimation?: AnimationSettings;
  noteFormat?: 'lower-third' | 'fullscreen';
  noteReferences?: string[];
  featureSlide?: { slide: Slide; feature: import('../types').FeatureKey };
  bible?: ActiveBibleLowerThird;
}

export interface LiveStore {
  mode: OutputMode;
  /** Exactly two audience-facing presentation modes: Fullscreen or Lower Third. */
  presentationMode: PresentationMode;
  queue: Slide[];
  index: number;
  sourceTitle: string;
  /** Changes when a new content queue is sent live; unchanged during slide nav. */
  contentKey: string;
  lowerThird: ActiveLowerThird;
  liveState: LiveState;
  /** Id of the presentation currently loaded from the library, if any. */
  presentationId: string | null;
  /** Stable identity of the presentation currently on the Program/Live channel. */
  presentationKey: string | null;
  /** True while the operator is connected to the live relay (OBS Browser Source / other browsers). */
  relayConnected: boolean;

  presentSlides: (
    slides: Slide[],
    title: string,
    startIndex?: number,
    presentationId?: string | null,
    mode?: PresentationMode,
    presentationKey?: string | null,
  ) => void;
  presentPresentation: (presentation: Presentation, startIndex?: number) => void;
  /**
   * Update content/index within the presentation already on air without
   * changing presentation identity. This is a content update only; it never
   * changes OBS scenes or triggers a transition.
   */
  updatePresentationContent: (slides: Slide[], index: number, title?: string) => void;
  /** Update an on-air presentation that renders as a lower third (Notes, Bible, etc.). */
  updatePresentationLowerThird: (input: {
    slides: Slide[];
    index: number;
    title: string;
    lowerThird: ActiveLowerThird;
  }) => void;
  /**
   * Adopt the presentation currently displayed in OBS Program (after an
   * external Studio Mode transition) so later updates within that same
   * presentation can be applied to the on-air content. Never triggers a
   * transition or changes OBS scenes.
   */
  adoptProgramPresentation: (input: {
    slides: Slide[];
    title: string;
    index: number;
    presentationKey: string | null;
    presentationId?: string | null;
    mode?: OutputMode;
    presentationMode?: PresentationMode;
  }) => void;
  /** Present the current queue in the given audience-facing mode without clearing it. */
  setPresentationMode: (mode: PresentationMode) => void;
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
  first: () => void;
  last: () => void;
  blank: () => void;
  hide: () => void;
  show: () => void;
  toggleBlank: () => void;
  stop: () => void;
  setMode: (mode: OutputMode) => void;
  showLowerThird: (
    speaker: Pick<Speaker, 'name' | 'title' | 'description' | 'photoMediaId'>,
  ) => void;
  /** Show a pastor's note as a lower third (optionally over the current live slide). */
  showNote: (note: Pick<Note, 'heading' | 'text'>, index?: number, total?: number) => void;
  /** Show a Bible verse as a lower third (replaces any previous live slide/lower third). */
  showBibleLowerThird: (input: {
    slide: Slide;
    settings: BibleLowerThirdSettings;
    pageIndex?: number;
    pageTotal?: number;
  }) => void;
  hideLowerThird: () => void;
  clearLowerThird: () => void;
  refresh: () => void;
}

const EMPTY_LOWER_THIRD: ActiveLowerThird = {
  visible: false,
  name: '',
  title: '',
  description: '',
  photoMediaId: undefined,
};

let revision = 0;

function computeState(partial: {
  mode: OutputMode;
  presentationMode: PresentationMode;
  queue: Slide[];
  index: number;
  sourceTitle: string;
  contentKey: string;
  lowerThird: ActiveLowerThird;
  presentationKey?: string | null;
}): LiveState {
  const appData = useAppStore.getState().data;
  revision += 1;
  return buildLiveState({
    revision,
    mode: partial.mode,
    presentationMode: partial.presentationMode,
    slide: partial.queue[partial.index] ?? null,
    index: partial.index,
    total: partial.queue.length,
    sourceTitle: partial.sourceTitle,
    contentKey: partial.contentKey,
    presentationKey: partial.presentationKey ?? null,
    lowerThird: partial.lowerThird,
    settings: appData.settings,
    announcements: appData.announcements,
    media: appData.media,
  });
}

function publishLiveState(state: LiveState): void {
  publishProgramLiveState(state, useAppStore.getState().data.settings.relayUrl || null);
  void syncMediaToRelay(collectLiveMediaIds(state));
}

const initialLiveState: LiveState = buildLiveState({
  revision: 0,
  mode: 'hidden',
  presentationMode: 'fullscreen',
  slide: null,
  index: 0,
  total: 0,
  sourceTitle: '',
  contentKey: '',
  lowerThird: { ...EMPTY_LOWER_THIRD },
  settings: defaultData().settings,
  announcements: [],
  media: [],
  now: 0,
});

export const useLiveStore = create<LiveStore>((set, get) => {
  const commit = (
    patch: Partial<
      Pick<
        LiveStore,
        | 'mode'
        | 'presentationMode'
        | 'queue'
        | 'index'
        | 'sourceTitle'
        | 'contentKey'
        | 'lowerThird'
        | 'presentationId'
        | 'presentationKey'
      >
    >,
  ) => {
    const current = get();
    const next = {
      mode: patch.mode ?? current.mode,
      presentationMode: patch.presentationMode ?? current.presentationMode,
      queue: patch.queue ?? current.queue,
      index: patch.index ?? current.index,
      sourceTitle: patch.sourceTitle ?? current.sourceTitle,
      contentKey: patch.contentKey ?? current.contentKey,
      lowerThird: patch.lowerThird ?? current.lowerThird,
      presentationId:
        patch.presentationId !== undefined ? patch.presentationId : current.presentationId,
      presentationKey:
        patch.presentationKey !== undefined ? patch.presentationKey : current.presentationKey,
    };
    const liveState = computeState(next);
    set({ ...next, liveState });
    publishLiveState(liveState);
  };

  return {
    mode: 'hidden',
    presentationMode: 'fullscreen',
    queue: [],
    index: 0,
    sourceTitle: '',
    contentKey: '',
    lowerThird: { ...EMPTY_LOWER_THIRD },
    liveState: initialLiveState,
    presentationId: null,
    presentationKey: null,
    relayConnected: false,

    presentSlides: (
      slides,
      title,
      startIndex = 0,
      presentationId = null,
      mode,
      presentationKey,
    ) => {
      if (slides.length === 0) return;
      const index = Math.max(0, Math.min(startIndex, slides.length - 1));
      const contentKey = `live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      // Freeze current feature styling so Live never changes when settings are edited later.
      const snapshot = snapshotSlidesForLive(
        slides,
        useAppStore.getState().data.settings.featureStyles,
      );
      const key = presentationKey ?? (presentationId ? `presentation:${presentationId}` : null);
      registerPresentationDeck(key, snapshot);
      commit({
        queue: snapshot,
        index,
        sourceTitle: title,
        contentKey,
        mode: 'live',
        presentationMode: mode ?? 'fullscreen',
        // Replacing Live content cleanly removes an active Bible/Note lower third
        // from another feature so old and new content never stack unintentionally.
        lowerThird:
          get().lowerThird.visible && get().lowerThird.kind !== 'speaker'
            ? { ...EMPTY_LOWER_THIRD }
            : get().lowerThird,
        presentationId,
        presentationKey: key,
      });
    },

    presentPresentation: (presentation, startIndex = 0) => {
      get().presentSlides(
        presentation.slides,
        presentation.title,
        startIndex,
        presentation.id,
        'fullscreen',
        `presentation:${presentation.id}`,
      );
    },

    updatePresentationContent: (slides, index, title) => {
      const current = get();
      if (slides.length === 0) return;
      const safeIndex = Math.max(0, Math.min(index, slides.length - 1));
      const snapshot = snapshotSlidesForLive(
        slides,
        useAppStore.getState().data.settings.featureStyles,
      );
      // Same presentation, same contentKey: this is a content update inside
      // the presentation already on air, not a new presentation.
      commit({
        queue: snapshot,
        index: safeIndex,
        sourceTitle: title ?? current.sourceTitle,
        mode: 'live',
      });
    },

    updatePresentationLowerThird: ({ slides, index, title, lowerThird }) => {
      if (slides.length === 0) return;
      const safeIndex = Math.max(0, Math.min(index, slides.length - 1));
      const snapshot = snapshotSlidesForLive(
        slides,
        useAppStore.getState().data.settings.featureStyles,
      );
      commit({
        queue: snapshot,
        index: safeIndex,
        sourceTitle: title,
        mode: 'live',
        presentationMode: 'lower-third',
        lowerThird: JSON.parse(JSON.stringify(lowerThird)) as ActiveLowerThird,
      });
    },

    adoptProgramPresentation: (input) => {
      if (input.slides.length === 0) return;
      const snapshot = snapshotSlidesForLive(
        input.slides,
        useAppStore.getState().data.settings.featureStyles,
      );
      const safeIndex = Math.max(0, Math.min(input.index, snapshot.length - 1));
      registerPresentationDeck(input.presentationKey, snapshot);
      commit({
        queue: snapshot,
        index: safeIndex,
        sourceTitle: input.title,
        contentKey: `live-adopt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        mode: input.mode ?? 'live',
        presentationMode: input.presentationMode ?? 'fullscreen',
        presentationId: input.presentationId ?? null,
        presentationKey: input.presentationKey,
      });
    },

    setPresentationMode: (mode) => {
      commit({ presentationMode: mode });
    },

    next: () => {
      const { queue, index } = get();
      if (queue.length === 0) return;
      const nextIndex = Math.min(index + 1, queue.length - 1);
      commit({ index: nextIndex, mode: 'live' });
    },

    prev: () => {
      const { queue, index } = get();
      if (queue.length === 0) return;
      const prevIndex = Math.max(index - 1, 0);
      commit({ index: prevIndex, mode: 'live' });
    },

    goTo: (index) => {
      const { queue } = get();
      if (queue.length === 0) return;
      commit({ index: Math.max(0, Math.min(index, queue.length - 1)), mode: 'live' });
    },

    first: () => get().goTo(0),
    last: () => get().goTo(get().queue.length - 1),

    blank: () => commit({ mode: 'blank' }),
    hide: () => commit({ mode: 'hidden' }),
    show: () => {
      const { queue } = get();
      commit({ mode: queue.length > 0 ? 'live' : 'hidden' });
    },
    toggleBlank: () => {
      const { mode, queue } = get();
      if (mode === 'blank') commit({ mode: queue.length > 0 ? 'live' : 'hidden' });
      else commit({ mode: 'blank' });
    },
    stop: () =>
      commit({
        queue: [],
        index: 0,
        sourceTitle: '',
        contentKey: '',
        mode: 'hidden',
        presentationMode: 'fullscreen',
        presentationId: null,
        presentationKey: null,
      }),
    setMode: (mode) => commit({ mode }),

    showLowerThird: (speaker) =>
      commit({
        presentationMode: 'lower-third',
        lowerThird: {
          visible: true,
          kind: 'speaker',
          name: speaker.name,
          title: speaker.title ?? '',
          description: speaker.description ?? '',
          photoMediaId: speaker.photoMediaId,
        },
      }),

    showNote: (note, index = 0, total = 1) => {
      const settings = useAppStore.getState().data.settings;
      const style = settings.featureStyles.notes;
      const noteStyle = JSON.parse(JSON.stringify(style)) as FeatureStyleSettings;
      const slideNumber = String(index + 1).padStart(2, '0');
      commit({
        presentationMode: 'lower-third',
        lowerThird: {
          visible: true,
          kind: 'note',
          name: '',
          title: '',
          description: '',
          noteHeading: note.heading,
          noteText: note.text,
          noteIndex: index,
          noteTotal: total,
          noteSlideNumber: slideNumber,
          noteStyle,
          noteAnimation: { ...style.animation },
          noteFormat: 'lower-third',
        },
      });
    },

    showBibleLowerThird: ({ slide, settings, pageIndex = 0, pageTotal = 1 }) => {
      if (!slide) return;
      const snapshotStyle = snapshotSlidesForLive(
        [slide],
        useAppStore.getState().data.settings.featureStyles,
      );
      const frozenSlide = snapshotStyle[0] ?? slide;
      const frozenSettings = JSON.parse(JSON.stringify(settings)) as BibleLowerThirdSettings;
      // A Bible lower third replaces the previous fullscreen presentation content
      // cleanly, so old slides never linger behind the overlay.
      commit({
        mode: 'live',
        presentationMode: 'lower-third',
        queue: [],
        index: 0,
        sourceTitle: frozenSlide.reference ?? frozenSlide.title ?? 'Scripture',
        contentKey: `live-lt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        presentationId: null,
        presentationKey: null,
        lowerThird: {
          visible: true,
          kind: 'bible',
          name: frozenSlide.reference ?? '',
          title: '',
          description: '',
          bible: {
            slide: frozenSlide,
            settings: frozenSettings,
            pageIndex,
            pageTotal,
          },
        },
      });
    },

    hideLowerThird: () => commit({ lowerThird: { ...get().lowerThird, visible: false } }),

    clearLowerThird: () => commit({ lowerThird: { ...EMPTY_LOWER_THIRD } }),

    refresh: () => {
      const current = get();
      const liveState = computeState({
        mode: current.mode,
        presentationMode: current.presentationMode,
        queue: current.queue,
        index: current.index,
        sourceTitle: current.sourceTitle,
        contentKey: current.contentKey,
        lowerThird: current.lowerThird,
        presentationKey: current.presentationKey,
      });
      set({ liveState });
      publishLiveState(liveState);
    },
  };
});

let unsubscribed: (() => void) | null = null;
let statusUnsubscribed: (() => void) | null = null;
let relayUrlApplied: string | null = null;

function attachOperatorSync(): void {
  const relayUrl = useAppStore.getState().data.settings.relayUrl || null;
  relayUrlApplied = relayUrl;
  if (statusUnsubscribed) statusUnsubscribed();
  const client = getLiveSync('operator', relayUrl);
  statusUnsubscribed = client.onStatus((status: SyncStatus) => {
    useLiveStore.setState({ relayConnected: status === 'connected' });
    updatePreviewSafety({ relayConnected: status === 'connected' });
    if (status === 'connected') {
      // The relay may have restarted (clearing its media cache); push the
      // media referenced by the current live state again.
      resetMediaRelayState();
      useLiveStore.getState().refresh();
    }
  });
}

/**
 * Wire the live store to application settings so theme, ticker, lower-third,
 * urgent announcement and live relay changes propagate to output immediately.
 */
export function initLive(): void {
  // Initialise routing safety from persisted OBS state (standalone mode by
  // default; once OBS connects, verification updates it via OBS store).
  const obs = useObsStore.getState();
  updatePreviewSafety({
    obsStatus: obs.status,
    programChannel: obs.programOutputChannel,
    programChannelVerified: obs.programChannelVerified,
    previewTargetSlot: obs.previewTargetSlot,
    previewUnavailableSlots: obs.previewUnavailableSlots ?? [],
  });
  attachOperatorSync();
  useLiveStore.getState().refresh();
  if (unsubscribed) unsubscribed();
  unsubscribed = useAppStore.subscribe((state, prev) => {
    if (
      state.data.settings !== prev.data.settings ||
      state.data.announcements !== prev.data.announcements
    ) {
      const nextRelay = state.data.settings.relayUrl || null;
      if (nextRelay !== relayUrlApplied) attachOperatorSync();
      useLiveStore.getState().refresh();
    }
  });
}

export function teardownLive(): void {
  if (unsubscribed) unsubscribed();
  unsubscribed = null;
  if (statusUnsubscribed) statusUnsubscribed();
  statusUnsubscribed = null;
  relayUrlApplied = null;
  useLiveStore.setState({ relayConnected: false });
}
