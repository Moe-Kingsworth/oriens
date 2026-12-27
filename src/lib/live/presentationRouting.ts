import type { FeatureKey, PresentationMode, Slide } from '../../types';
import {
  buildPreviewPresentation,
  hasPreviewContent,
  usePreviewStore,
  type SetPreviewInput,
} from '../../store/previewStore';
import { usePreviewChannelStore } from '../../store/previewChannelStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore } from '../../store/obsStore';
import { useAppStore } from '../../store/appStore';
import {
  getPromotedProgramChannel,
  getPresentationDeck,
  previewChannelForSlot,
  registerPresentationDeck,
  setPromotedProgramChannel,
} from './programChannels';
import { getLatestPublishedState, type SyncChannel } from './sync';

/** Build a stable presentation identity for a single library record. */
export function presentationIdentity(
  scope: string,
  refId: string | null | undefined,
): string | null {
  if (!refId) return null;
  return `${scope}:${refId}`;
}

/**
 * Presentation identity currently displayed in OBS Program. Derived from the
 * OBS Program scene read-only inspection and the latest Preview snapshots,
 * falling back to ORIENS's own live presentation identity.
 */
export function getProgramPresentationIdentity(): string | null {
  const obs = useObsStore.getState();
  // When OBS is connected in Studio Mode, rely on the read-only Program
  // scene inspection. If the Program source cannot be reliably identified,
  // fail safe (no presentation considered on air → Preview only).
  if (obs.status === 'connected') {
    const programChannel = obs.programOutputChannel;
    if (!programChannel) return null;
    const state = getLatestPublishedState(programChannel as SyncChannel);
    return state?.presentationKey ?? null;
  }
  // Standalone browser mode (no OBS control): use the local Program identity.
  const live = useLiveStore.getState();
  return live.mode === 'live' ? live.presentationKey : null;
}

/**
 * Reconcile ORIENS's Live store with the OBS Program scene after an external
 * OBS Studio Mode transition. This only adopts content identity for content
 * updates; it never changes OBS scenes or triggers a transition.
 */
export function reconcileProgramPresentation(): void {
  const obs = useObsStore.getState();
  const programChannel = obs.programOutputChannel;
  setPromotedProgramChannel(
    programChannel && programChannel !== 'live' ? (programChannel as SyncChannel) : null,
  );
  if (!programChannel || programChannel === 'live') return;
  const state = getLatestPublishedState(programChannel as SyncChannel);
  if (!state?.presentationKey) return;
  const live = useLiveStore.getState();
  if (live.mode === 'live' && live.presentationKey === state.presentationKey) return;
  const deck = getPresentationDeck(state.presentationKey);
  const slides = deck && deck.length > 0 ? deck : state.slide ? [state.slide] : [];
  if (slides.length === 0) return;
  live.adoptProgramPresentation({
    slides,
    title: state.sourceTitle || 'Presentation',
    index: state.index ?? 0,
    presentationKey: state.presentationKey,
    mode: 'live',
    presentationMode: state.presentationMode ?? 'fullscreen',
  });
}

/** True when the given presentation identity is the one currently on air. */
export function isPresentationOnAir(presentationKey: string | null | undefined): boolean {
  if (!presentationKey) return false;
  const live = useLiveStore.getState();
  if (live.mode !== 'live' || live.queue.length === 0) return false;
  return getProgramPresentationIdentity() === presentationKey;
}

function nextFreePreviewSlot(): number {
  const current = usePreviewChannelStore.getState();
  const obs = useObsStore.getState();
  const blocked = new Set<string>();
  if (obs.programOutputChannel) blocked.add(obs.programOutputChannel);
  const keys = new Set<string>([...Object.keys(current.channels), ...obs.previewChannels]);
  for (let slot = 1; slot <= 10; slot += 1) {
    const key = previewChannelForSlot(slot);
    if (!blocked.has(key) && !keys.has(key)) return slot;
  }
  return Math.min(10, current.previewSlot + 1);
}

/**
 * Ensure Preview writes target a Preview source that is not currently the OBS
 * Program source. When OBS has promoted the active Preview source to Program
 * (native Studio Mode transition), move to the next Preview slot so Program
 * content is never overwritten by a different presentation.
 */
export function ensureSafePreviewSlot(): boolean {
  const previewChannel = usePreviewChannelStore.getState();
  const activeKey = previewChannelForSlot(previewChannel.previewSlot);
  const obs = useObsStore.getState();
  if (!obs.programOutputChannel || activeKey !== obs.programOutputChannel) return false;
  const next = nextFreePreviewSlot();
  if (next === previewChannel.previewSlot) return false;
  previewChannel.setPreviewSlot(next);
  return true;
}

export function applyOnAirPreview(
  prepared: ReturnType<typeof usePreviewStore.getState>,
  state: ReturnType<typeof buildPreviewPresentation>,
): boolean {
  const key = prepared.presentationKey;
  if (!isPresentationOnAir(key)) return false;
  if (prepared.format === 'fullscreen') {
    useLiveStore
      .getState()
      .updatePresentationContent(prepared.slides, prepared.index, prepared.title);
  } else if (prepared.feature === 'notes' || prepared.feature === 'bible') {
    const lt = state.lowerThird;
    useLiveStore.getState().updatePresentationLowerThird({
      slides: prepared.slides,
      index: prepared.index,
      title: prepared.title,
      lowerThird: {
        visible: true,
        kind: lt.kind === 'bible' ? 'bible' : 'note',
        name: lt.name,
        title: lt.title,
        description: lt.description,
        photoMediaId: lt.photoMediaId,
        noteHeading: lt.noteHeading,
        noteText: lt.noteText,
        noteReferences: lt.noteReferences,
        noteIndex: lt.noteIndex,
        noteTotal: lt.noteTotal,
        noteSlideNumber: lt.noteSlideNumber,
        noteStyle: lt.noteStyle,
        noteAnimation: lt.noteAnimation,
        noteFormat: lt.noteFormat,
        bible: lt.bible
          ? {
              slide: lt.bible.slide,
              settings: lt.bible.settings,
              pageIndex: prepared.index,
              pageTotal: prepared.slides.length,
            }
          : undefined,
      },
    });
  } else {
    const lt = state.lowerThird;
    if (!lt.featureSlide) return false;
    useLiveStore.getState().updatePresentationLowerThird({
      slides: prepared.slides,
      index: prepared.index,
      title: prepared.title,
      lowerThird: {
        visible: true,
        kind: 'feature',
        name: lt.name,
        title: lt.title,
        description: lt.description,
        photoMediaId: lt.photoMediaId,
        featureSlide: lt.featureSlide,
      },
    });
  }
  // Keep the Preview channel showing the same updated content (if the
  // Preview slot differs from Program) without changing Program identity.
  if (ensureSafePreviewSlot()) {
    syncPreviewChannel();
    ensureObsPreviewSource();
  } else {
    syncPreviewChannel();
  }
  return true;
}

export interface PrepareContentInput extends SetPreviewInput {
  /** Stable identity of the presentation being prepared. */
  presentationKey?: string | null;
  /** Optional full deck for later content updates within the same presentation. */
  deck?: Slide[];
  feature?: FeatureKey | null;
  format?: PresentationMode;
}

export interface PrepareResult {
  /** Where the selected content was routed. */
  destination: 'live' | 'preview';
  presentationKey: string | null;
}

/**
 * Central Preview/Program routing rule:
 *  - Selecting content belonging to the presentation already on air updates
 *    the live Program content immediately (no OBS transition).
 *  - Selecting any other presentation prepares OBS Preview only.
 *  - Unknown identities fail safe to Preview.
 */
export function prepareContent(input: PrepareContentInput): PrepareResult {
  const slides = input.slides.slice();
  if (slides.length === 0) return { destination: 'preview', presentationKey: null };
  const key = input.presentationKey ?? input.sourceId ?? null;
  const previewStore = usePreviewStore.getState();

  // Always keep the operator Preview store in sync with the selection (tests
  // and workspace editors rely on it). Editing outside Preview does not clear
  // state until a selection is prepared.
  previewStore.setPreview({ ...input, presentationKey: key });
  const prepared = usePreviewStore.getState();
  if (key) registerPresentationDeck(key, input.deck ?? prepared.slides);

  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  const builtState = buildPreviewPresentation(prepared, settings, media, null);
  if (applyOnAirPreview(prepared, builtState)) {
    return { destination: 'live', presentationKey: key };
  }

  // Different presentation: make sure the Preview target is not the Program
  // source, then publish Preview only.
  if (ensureSafePreviewSlot()) {
    void useObsStore
      .getState()
      .refreshProgramState()
      .then(() => reconcileProgramPresentation());
  }
  syncPreviewChannel();
  ensureObsPreviewSource();
  return { destination: 'preview', presentationKey: key };
}

/** Publish the current preview store to the active Preview channel (no live mutation). */
export function syncPreviewChannel(options: { force?: boolean } = {}): boolean {
  const preview = usePreviewStore.getState();
  const channelStore = usePreviewChannelStore.getState();
  if (!hasPreviewContent(preview)) {
    if (!channelStore.active) return false;
    channelStore.clear();
    return true;
  }
  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  const state = buildPreviewPresentation(preview, settings, media, null);
  if (!options.force && channelStore.active) {
    const bump = (value: typeof state) => ({ ...value, revision: 0, updatedAt: 0 });
    if (JSON.stringify(bump(channelStore.state)) === JSON.stringify(bump(state))) return false;
  }
  channelStore.publish(state);
  return true;
}

export function ensureObsPreviewSource(): void {
  const obs = useObsStore.getState();
  if (obs.status === 'connected') void obs.ensurePreviewSource();
}

/** Identity helpers for workspaces. */
export const presentationKey = {
  bible: (bookId: string, chapter: number) => `bible:${bookId}:${chapter}`,
  hymn: (id: string) => presentationIdentity('hymn', id),
  choir: (id: string) => presentationIdentity('choir', id),
  prayer: (id: string) => presentationIdentity('prayer', id),
  announcement: (id: string) => presentationIdentity('announcement', id),
  note: (id: string) => presentationIdentity('note', id),
  testimony: (id: string) => presentationIdentity('testimony', id),
  sermon: (id: string) => presentationIdentity('sermon', id),
  presentation: (id: string) => presentationIdentity('presentation', id),
  programmeItem: (id: string) => presentationIdentity('programme', id),
  speaker: (id: string) => `speaker:${id}`,
};

/** Expose promoted channel for diagnostics. */
export function promotedProgramChannel(): SyncChannel | null {
  return getPromotedProgramChannel();
}

/**
 * Navigate the currently prepared content (previous/next slide, section, part
 * or lyric line). If that presentation is on air in OBS Program, the live
 * content updates immediately; otherwise Preview is updated only.
 */
export function navigatePrepared(delta: -1 | 1, options: { absolute?: number } = {}): void {
  const preview = usePreviewStore.getState();
  if (!hasPreviewContent(preview)) return;
  if (preview.slides.length > 0) {
    if (options.absolute !== undefined) preview.goTo(options.absolute);
    else if (delta < 0) preview.prev();
    else preview.next();
  }
  const current = usePreviewStore.getState();
  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  const state = buildPreviewPresentation(current, settings, media, null);
  if (applyOnAirPreview(current, state)) return;
  ensureSafePreviewSlot();
  usePreviewChannelStore.getState().publish(state);
  ensureObsPreviewSource();
}
