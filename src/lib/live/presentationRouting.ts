import type { FeatureKey, PresentationMode, Slide } from '../../types';
import {
  announcementsToFeatureSlides,
  choirLyricsToSlides,
  hymnToFeatureSlides,
  notesToFullscreenSlides,
  prayerToFeatureSlides,
  testimonyToFeatureSlides,
} from '../slides/features';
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
  getPreviewPublicationBlockReason,
  getPresentationRoutingBlockReason,
  getPreviewSafety,
  getPromotedProgramChannel,
  getPresentationDeck,
  isProgramChannel,
  previewChannelForSlot,
  previewSlotForChannel,
  registerPresentationDeck,
  selectPreviewSlot,
  setPromotedProgramChannel,
  updatePreviewSafety,
} from './programChannels';
import {
  getLatestPublishedState,
  getLiveSync,
  onRecoveredLiveState,
  recoverableChannels,
  requestRecoverableChannelStates,
  type SyncChannel,
} from './sync';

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
    if (!obs.programChannelVerified) return null;
    const programChannel = obs.programOutputChannel;
    if (!programChannel) return null;
    const state = getLatestPublishedState(programChannel as SyncChannel);
    return state?.presentationKey ?? null;
  }
  // Standalone browser mode (no OBS control, never connected this session):
  // use the local Program identity.
  const safety = getPreviewSafety();
  if (safety.obsConnectionSeen) return null;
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
  const programChannel =
    obs.status === 'connected' && obs.programChannelVerified
      ? obs.programOutputChannel
      : getPreviewSafety().programChannel;
  setPromotedProgramChannel(
    programChannel && programChannel !== 'live' ? (programChannel as SyncChannel) : null,
  );
  if (!programChannel || programChannel === 'live') return;
  const state = getLatestPublishedState(programChannel as SyncChannel);
  if (!state?.presentationKey) return;
  const live = useLiveStore.getState();
  if (live.mode === 'live' && live.presentationKey === state.presentationKey) return;
  const deck = resolveDeckForState(state);
  if (deck.length === 0) return;
  live.adoptProgramPresentation({
    slides: deck,
    title: state.sourceTitle || 'Presentation',
    index: state.index ?? 0,
    presentationKey: state.presentationKey,
    mode: 'live',
    presentationMode: state.presentationMode ?? 'fullscreen',
  });
}

/**
 * Resolve the full slide deck for a recovered state: persisted/in-memory deck
 * first, then the current library record for known presentation identities,
 * then the single slide embedded in the state snapshot.
 */
function resolveDeckForState(state: ReturnType<typeof getLatestPublishedState>): Slide[] {
  if (!state) return [];
  const key = state.presentationKey ?? null;
  const storedDeck = getPresentationDeck(key);
  if (storedDeck && storedDeck.length > 0) return storedDeck;
  const libraryDeck = key ? deckFromLibrary(key) : null;
  if (libraryDeck && libraryDeck.length > 0) {
    registerPresentationDeck(key, libraryDeck);
    return libraryDeck;
  }
  return state.slide ? [state.slide] : [];
}

/** Rebuild a presentation deck from the current libraries for known identities. */
function deckFromLibrary(key: string): Slide[] | null {
  const separator = key.indexOf(':');
  if (separator < 0) return null;
  const scope = key.slice(0, separator);
  const id = key.slice(separator + 1);
  const data = useAppStore.getState().data;
  switch (scope) {
    case 'hymn': {
      const index = data.hymns.findIndex((h) => h.id === id);
      if (index < 0) return null;
      return hymnToFeatureSlides(data.hymns[index], { hymnNumber: index + 1 });
    }
    case 'choir': {
      const item = data.choirLyrics.find((entry) => entry.id === id);
      return item ? choirLyricsToSlides(item) : null;
    }
    case 'prayer': {
      const item = data.prayers.find((entry) => entry.id === id);
      return item ? prayerToFeatureSlides(item) : null;
    }
    case 'announcement': {
      const item = data.announcements.find((entry) => entry.id === id);
      return item ? announcementsToFeatureSlides([item]) : null;
    }
    case 'note': {
      const index = data.notes.findIndex((entry) => entry.id === id);
      if (index < 0) return null;
      return notesToFullscreenSlides(data.notes.slice(index, index + 1));
    }
    case 'testimony': {
      const item = data.testimonies.find((entry) => entry.id === id);
      return item ? testimonyToFeatureSlides(item) : null;
    }
    case 'presentation': {
      const item = data.presentations.find((entry) => entry.id === id);
      return item ? item.slides : null;
    }
    default:
      return null;
  }
}

/** True when the given presentation identity is the one currently on air. */
export function isPresentationOnAir(presentationKey: string | null | undefined): boolean {
  if (!presentationKey) return false;
  const live = useLiveStore.getState();
  if (live.mode !== 'live' || live.queue.length === 0) return false;
  return getProgramPresentationIdentity() === presentationKey;
}

/**
 * Shared authoritative slot selector input derived from OBS read-only
 * inspection plus the routing safety state.
 */
function slotSelectionContext(): {
  programChannel: string | null;
  programVerified: boolean;
  unavailableSlots: Set<number>;
} {
  const obs = useObsStore.getState();
  const safety = getPreviewSafety();
  const connected = obs.status === 'connected';
  const programChannel = connected
    ? obs.programChannelVerified
      ? obs.programOutputChannel
      : null
    : safety.programChannel;
  const unavailableSlots = new Set<number>();
  if (connected && obs.programChannelVerified && obs.programOutputChannel) {
    const blockedSlot = previewSlotForChannel(obs.programOutputChannel);
    if (blockedSlot !== null) unavailableSlots.add(blockedSlot);
  }
  if (!connected || obs.programChannelVerified) {
    for (const slot of obs.previewUnavailableSlots) unavailableSlots.add(slot);
  }
  for (const slot of safety.previewUnavailableSlots) unavailableSlots.add(slot);
  if (safety.programChannel) {
    const blockedSlot = previewSlotForChannel(safety.programChannel);
    if (blockedSlot !== null) unavailableSlots.add(blockedSlot);
  }
  return {
    programChannel,
    programVerified: connected ? obs.programChannelVerified : true,
    unavailableSlots,
  };
}

/**
 * Select and apply the Preview slot that both routing and the OBS controller
 * agree on. Reuses previously promoted slots once OBS Program no longer
 * displays them; never selects the Program channel.
 */
export function ensureSafePreviewSlot(): boolean {
  const previewChannel = usePreviewChannelStore.getState();
  const chosen = ensureSafePreviewSlotChosen();
  if (chosen === null) return false;
  if (previewChannel.previewSlot === chosen) return false;
  previewChannel.setPreviewSlot(chosen);
  return true;
}

/** True when the currently selected Preview slot is safe to publish to. */
export function isActivePreviewSlotSafe(): boolean {
  const previewChannel = usePreviewChannelStore.getState();
  const key = previewChannelForSlot(previewChannel.previewSlot);
  const context = slotSelectionContext();
  if (!context.programVerified) return false;
  if (key === context.programChannel) return false;
  if (isProgramChannel(key)) return false;
  return getPreviewPublicationBlockReason(key) === null;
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
  /** True when publication was refused to protect OBS Program content. */
  blocked?: boolean;
  /** Operator-facing reason when publication was refused. */
  error?: string;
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

  // Routing safety: when OBS is connected but Program cannot be verified (or
  // OBS disconnected after a connection was established), refuse to publish
  // new content anywhere that could affect Program. Keep the operator's
  // Preview editor state updated so the operator does not lose their selection.
  const blockReason = getPresentationRoutingBlockReason();
  if (blockReason) {
    previewStore.setPreview({ ...input, presentationKey: key });
    if (key) registerPresentationDeck(key, input.deck ?? usePreviewStore.getState().slides);
    usePreviewChannelStore.getState().setError(blockReason);
    return { destination: 'preview', presentationKey: key, blocked: true, error: blockReason };
  }

  previewStore.setPreview({ ...input, presentationKey: key });
  const prepared = usePreviewStore.getState();
  if (key) registerPresentationDeck(key, input.deck ?? prepared.slides);

  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  const builtState = buildPreviewPresentation(prepared, settings, media, null);
  if (applyOnAirPreview(prepared, builtState)) {
    usePreviewChannelStore.getState().setError(null);
    return { destination: 'live', presentationKey: key };
  }

  // Different presentation: select a safe Preview slot, then publish Preview only.
  const changed = ensureSafePreviewSlot();
  if (changed) {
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
  const activeChannel = previewChannelForSlot(channelStore.previewSlot);
  const blockReason = getPreviewPublicationBlockReason(activeChannel);
  if (blockReason) {
    channelStore.setError(blockReason);
    return false;
  }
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
  const blockReason = getPresentationRoutingBlockReason();
  if (blockReason) {
    usePreviewChannelStore.getState().setError(blockReason);
    return;
  }
  if (applyOnAirPreview(current, state)) return;
  ensureSafePreviewSlot();
  usePreviewChannelStore.getState().publish(state);
  ensureObsPreviewSource();
}

/**
 * Recover the latest published presentation identity and content after an
 * operator-page reload or relay reconnection. Stored channel snapshots are
 * loaded immediately; relay snapshots are requested asynchronously. Identity
 * is then reconciled with read-only OBS Program inspection (fail closed).
 */
export function restorePublishedPresentationState(relayUrl?: string | null): void {
  syncPreviewSafetyFromObs();
  for (const channel of recoverableChannels()) {
    const stored = getLatestPublishedState(channel);
    if (!stored) continue;
    if (channel === 'live') {
      restoreLiveFromState(stored);
    } else {
      restorePreviewChannelFromState(channel, stored);
    }
  }
  // Restore the currently prepared Preview content for the safe active slot
  // when OBS Program channel verification allows it.
  const obs = useObsStore.getState();
  if (obs.status === 'connected' && obs.programChannelVerified && obs.previewTargetSlot > 0) {
    const slot = ensureSafePreviewSlotChosen();
    if (slot !== null) restorePreparedPreviewFromChannel(previewChannelForSlot(slot));
  }
  requestRecoverableChannelStates(relayUrl);
  reconcileProgramPresentation();
}

/** Choose the safe Preview slot without mutating store (shared selection logic). */
function ensureSafePreviewSlotChosen(): number | null {
  const context = slotSelectionContext();
  if (!context.programVerified) return null;
  const obs = useObsStore.getState();
  if (
    obs.status === 'connected' &&
    obs.previewTargetSlot > 0 &&
    !context.unavailableSlots.has(obs.previewTargetSlot) &&
    previewChannelForSlot(obs.previewTargetSlot) !== context.programChannel
  ) {
    return obs.previewTargetSlot;
  }
  try {
    return selectPreviewSlot({
      programChannel: context.programChannel,
      unavailableSlots: context.unavailableSlots,
    });
  } catch {
    return null;
  }
}

const restoredPreviewKeys = new Set<string>();

/** Restore prepared Preview editor/store state from a recovered channel snapshot. */
function restorePreparedPreviewFromChannel(channel: SyncChannel): void {
  if (restoredPreviewKeys.has(channel)) return;
  if (getPreviewPublicationBlockReason(channel)) return;
  const state = getLatestPublishedState(channel);
  if (!state) return;
  const preview = usePreviewStore.getState();
  if (hasPreviewContent(preview)) return;
  if (state.mode === 'hidden') return;
  const lowerThird = state.lowerThird;
  if (state.slide) {
    const key = state.presentationKey ?? null;
    const deck = resolveDeckForState(state);
    const slides = deck.length > 0 ? deck : [state.slide];
    const index = deck.length > 0 ? Math.max(0, Math.min(state.index ?? 0, slides.length - 1)) : 0;
    const channelStore = usePreviewChannelStore.getState();
    const slot = previewSlotForChannel(channel);
    if (
      slot !== null &&
      slot !== channelStore.previewSlot &&
      !getPreviewPublicationBlockReason(channel)
    ) {
      channelStore.setPreviewSlot(slot);
    }
    preview.setPreview({
      slides,
      title: state.sourceTitle || 'Preview',
      feature: state.slide.feature ?? null,
      format: state.presentationMode === 'lower-third' ? 'lower-third' : 'fullscreen',
      index,
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
    restoredPreviewKeys.add(channel);
    return;
  }
  if (lowerThird.visible && lowerThird.kind === 'note') {
    const key = state.presentationKey ?? null;
    const channelStore = usePreviewChannelStore.getState();
    const slot = previewSlotForChannel(channel);
    if (slot !== null && slot !== channelStore.previewSlot) channelStore.setPreviewSlot(slot);
    preview.setPreview({
      slides: [
        {
          id: `restored-note-${Date.now()}`,
          layout: 'content',
          feature: 'notes',
          title: lowerThird.noteHeading || '',
          body: lowerThird.noteText || '',
          references: lowerThird.noteReferences,
          source: { kind: 'notes', refId: key ?? '', label: lowerThird.noteHeading || '' },
        },
      ],
      title: state.sourceTitle || 'Notes',
      feature: 'notes',
      format: 'lower-third',
      index: 0,
      sourceId: key,
      presentationKey: key,
    });
    restoredPreviewKeys.add(channel);
  }
}

/** Clear recovered-preview tracking (tests / teardown). */
export function resetRecoveredPreviewTracking(): void {
  restoredPreviewKeys.clear();
}

/** Adopt stored/recovered Live state (including its presentation identity). */
export function restoreLiveFromState(state: ReturnType<typeof getLatestPublishedState>): void {
  if (!state || state.mode === 'hidden') return;
  const live = useLiveStore.getState();
  if (live.queue.length > 0 && live.presentationKey === (state.presentationKey ?? null)) return;
  const deck = resolveDeckForState(state);
  if (deck.length === 0) return;
  useLiveStore.getState().adoptProgramPresentation({
    slides: deck,
    title: state.sourceTitle || 'Presentation',
    index: state.index ?? 0,
    presentationKey: state.presentationKey ?? null,
    mode: state.mode === 'blank' ? 'blank' : 'live',
    presentationMode: state.presentationMode ?? 'fullscreen',
  });
}

function restorePreviewChannelFromState(
  channel: SyncChannel,
  state: ReturnType<typeof getLatestPublishedState>,
): void {
  if (!state) return;
  const slot = previewSlotForChannel(channel);
  if (slot === null) return;
  // Never republish a stored snapshot to a channel currently displayed in
  // OBS Program (it is historical content, not a Preview update).
  if (getPreviewPublicationBlockReason(channel)) return;
  const channelStore = usePreviewChannelStore.getState();
  if (channelStore.channels[channel]) return;
  channelStore.publishToChannel(channel, state);
}

let recoveryUnsubscribe: (() => void) | null = null;

/** Wire relay recovery into the routing layer (idempotent). */
export function initPresentationRecovery(relayUrl?: string | null): () => void {
  recoveryUnsubscribe?.();
  const unsubscribe = onRecoveredLiveState((channel, state) => {
    if (channel === 'live') restoreLiveFromState(state);
    else restorePreviewChannelFromState(channel, state);
    reconcileProgramPresentation();
  });
  // Request fresh channel snapshots whenever the relay (re)connects.
  const resolvedRelayUrl = relayUrl ?? (useAppStore.getState().data.settings.relayUrl || null);
  const statusUnsubscribe = getLiveSync('operator', resolvedRelayUrl).onStatus((status) => {
    if (status === 'connected') {
      requestRecoverableChannelStates(
        useAppStore.getState().data.settings.relayUrl || resolvedRelayUrl,
      );
    }
  });
  restorePublishedPresentationState(resolvedRelayUrl);
  recoveryUnsubscribe = () => {
    unsubscribe();
    statusUnsubscribe?.();
    recoveryUnsubscribe = null;
  };
  return recoveryUnsubscribe;
}

/** Sync routing safety state directly from the OBS store (for non-store callers/tests). */
export function syncPreviewSafetyFromObs(): void {
  const obs = useObsStore.getState();
  updatePreviewSafety({
    obsStatus: obs.status,
    programChannel: obs.programOutputChannel,
    programChannelVerified: obs.programChannelVerified,
    previewTargetSlot: obs.previewTargetSlot,
    previewUnavailableSlots: obs.previewUnavailableSlots ?? [],
  });
}

/** Current Preview routing block reason for UI diagnostics. */
export function previewRoutingError(): string | null {
  return getPresentationRoutingBlockReason();
}
