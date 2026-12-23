import { create } from 'zustand';
import type {
  AnimationSettings,
  FeatureStyleSettings,
  LiveState,
  Note,
  OutputMode,
  Presentation,
  Slide,
  Speaker,
} from '../types';
import { defaultData } from '../lib/defaults';
import { buildLiveState, collectLiveMediaIds } from '../lib/live/buildLiveState';
import { resetMediaRelayState, syncMediaToRelay } from '../lib/live/mediaRelay';
import { getLiveSync, type SyncStatus } from '../lib/live/sync';
import { snapshotSlidesForLive } from '../lib/slides/features';
import { useAppStore } from './appStore';

export interface ActiveLowerThird {
  visible: boolean;
  kind?: 'speaker' | 'note';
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
}

export interface LiveStore {
  mode: OutputMode;
  queue: Slide[];
  index: number;
  sourceTitle: string;
  /** Changes when a new content queue is sent live; unchanged during slide nav. */
  contentKey: string;
  lowerThird: ActiveLowerThird;
  liveState: LiveState;
  /** Id of the presentation currently loaded from the library, if any. */
  presentationId: string | null;
  /** True while the operator is connected to the live relay (OBS Browser Source / other browsers). */
  relayConnected: boolean;

  presentSlides: (
    slides: Slide[],
    title: string,
    startIndex?: number,
    presentationId?: string | null,
  ) => void;
  presentPresentation: (presentation: Presentation, startIndex?: number) => void;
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
  queue: Slide[];
  index: number;
  sourceTitle: string;
  contentKey: string;
  lowerThird: ActiveLowerThird;
}): LiveState {
  const appData = useAppStore.getState().data;
  revision += 1;
  return buildLiveState({
    revision,
    mode: partial.mode,
    slide: partial.queue[partial.index] ?? null,
    index: partial.index,
    total: partial.queue.length,
    sourceTitle: partial.sourceTitle,
    contentKey: partial.contentKey,
    lowerThird: partial.lowerThird,
    settings: appData.settings,
    announcements: appData.announcements,
    media: appData.media,
  });
}

function publishLiveState(state: LiveState): void {
  getLiveSync('operator').publish(state);
  void syncMediaToRelay(collectLiveMediaIds(state));
}

const initialLiveState: LiveState = buildLiveState({
  revision: 0,
  mode: 'hidden',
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
        'mode' | 'queue' | 'index' | 'sourceTitle' | 'contentKey' | 'lowerThird' | 'presentationId'
      >
    >,
  ) => {
    const current = get();
    const next = {
      mode: patch.mode ?? current.mode,
      queue: patch.queue ?? current.queue,
      index: patch.index ?? current.index,
      sourceTitle: patch.sourceTitle ?? current.sourceTitle,
      contentKey: patch.contentKey ?? current.contentKey,
      lowerThird: patch.lowerThird ?? current.lowerThird,
      presentationId:
        patch.presentationId !== undefined ? patch.presentationId : current.presentationId,
    };
    const liveState = computeState(next);
    set({ ...next, liveState });
    publishLiveState(liveState);
  };

  return {
    mode: 'hidden',
    queue: [],
    index: 0,
    sourceTitle: '',
    contentKey: '',
    lowerThird: { ...EMPTY_LOWER_THIRD },
    liveState: initialLiveState,
    presentationId: null,
    relayConnected: false,

    presentSlides: (slides, title, startIndex = 0, presentationId = null) => {
      if (slides.length === 0) return;
      const index = Math.max(0, Math.min(startIndex, slides.length - 1));
      const contentKey = `live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      // Freeze current feature styling so Live never changes when settings are edited later.
      const snapshot = snapshotSlidesForLive(
        slides,
        useAppStore.getState().data.settings.featureStyles,
      );
      commit({
        queue: snapshot,
        index,
        sourceTitle: title,
        contentKey,
        mode: 'live',
        presentationId,
      });
    },

    presentPresentation: (presentation, startIndex = 0) => {
      get().presentSlides(presentation.slides, presentation.title, startIndex, presentation.id);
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
        presentationId: null,
      }),
    setMode: (mode) => commit({ mode }),

    showLowerThird: (speaker) =>
      commit({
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

    hideLowerThird: () => commit({ lowerThird: { ...get().lowerThird, visible: false } }),

    clearLowerThird: () => commit({ lowerThird: { ...EMPTY_LOWER_THIRD } }),

    refresh: () => {
      const current = get();
      const liveState = computeState({
        mode: current.mode,
        queue: current.queue,
        index: current.index,
        sourceTitle: current.sourceTitle,
        contentKey: current.contentKey,
        lowerThird: current.lowerThird,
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
