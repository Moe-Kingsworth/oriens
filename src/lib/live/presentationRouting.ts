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
import { useAudienceOutputStore } from '../../store/audienceOutputStore';
import { useAppStore } from '../../store/appStore';
import { getPresentationDeck, registerPresentationDeck } from './presentationDecks';
import { previewStateFingerprint } from './previewFingerprint';
import { getLatestPublishedEnvelope, getLiveSync } from './sync';

/** Build a stable presentation identity for a single library record. */
export function presentationIdentity(
  scope: string,
  refId: string | null | undefined,
): string | null {
  if (!refId) return null;
  return `${scope}:${refId}`;
}

/**
 * Build the audience-facing snapshot for the current internal preview.
 * Returns null when nothing is prepared. The internal preview stays purely
 * local; it only reaches the audience output through an explicit Project or
 * an automatic update while projection mode is active.
 */
export function buildCurrentPreviewState(): ReturnType<typeof buildPreviewPresentation> | null {
  const preview = usePreviewStore.getState();
  if (!hasPreviewContent(preview)) return null;
  const { data } = useAppStore.getState();
  return buildPreviewPresentation(preview, data.settings, data.media, null);
}

/**
 * Refresh the audience output from the internal preview while projection mode
 * is active. Before Project or after projection is stopped this only keeps the
 * internal preview state and never touches the audience output.
 */
export function syncPreviewOutput(): boolean {
  const output = useAudienceOutputStore.getState();
  if (!output.projectionActive) return false;
  const state = buildCurrentPreviewState();
  if (!state) return false;
  // Deduplicate identical render content so settings/AI re-renders never publish
  // redundant updates (and never reset delivery acknowledgement needlessly).
  if (
    output.publishedState &&
    previewStateFingerprint(output.publishedState) === previewStateFingerprint(state)
  ) {
    return false;
  }
  return output.updateProjected(state);
}

export interface PrepareContentInput extends SetPreviewInput {
  /** Stable identity of the presentation being prepared. */
  presentationKey?: string | null;
  /** Optional full deck for later navigation within this presentation. */
  deck?: Slide[];
  feature?: FeatureKey | null;
  format?: PresentationMode;
}

export interface PrepareResult {
  /** Preview-only selection, or published to the audience output while projecting. */
  destination: 'preview' | 'audience';
  presentationKey: string | null;
  /** True when the selection was published to the audience output. */
  published: boolean;
  /** Operator-facing error when content could not be prepared/published. */
  error?: string;
}

/**
 * Selection workflow:
 *  - Before projection: update only the internal control-panel preview.
 *  - While projection mode is active: update the internal preview and publish
 *    the same selection to the persistent audience output automatically.
 */
export function prepareContent(input: PrepareContentInput): PrepareResult {
  const slides = input.slides.slice();
  if (slides.length === 0) {
    return { destination: 'preview', presentationKey: null, published: false };
  }
  const key = input.presentationKey ?? input.sourceId ?? null;
  usePreviewStore.getState().setPreview({ ...input, presentationKey: key });
  if (key) registerPresentationDeck(key, input.deck ?? usePreviewStore.getState().slides);
  // Automatic publication is performed solely by the preview-store
  // subscription in initPreviewChannelBridge() (syncPreviewOutput), never by
  // a second direct updateProjected() call here.
  const projecting = useAudienceOutputStore.getState().projectionActive;
  if (!projecting) {
    useAudienceOutputStore.getState().setError(null);
    return { destination: 'preview', presentationKey: key, published: false };
  }
  const state = buildCurrentPreviewState();
  if (!state) {
    return { destination: 'preview', presentationKey: key, published: false };
  }
  const output = useAudienceOutputStore.getState();
  const published = Boolean(
    output.publishedState &&
    !output.outputCleared &&
    previewStateFingerprint(output.publishedState) === previewStateFingerprint(state),
  );
  const error = !published ? (output.error ?? undefined) : undefined;
  return {
    destination: published ? 'audience' : 'preview',
    presentationKey: key,
    published,
    ...(error ? { error } : {}),
  };
}

/**
 * Explicit Project action: publish the currently selected preview content to
 * the persistent audience output and activate projection mode. ORIENS Project
 * is not an OBS scene transition — OBS Studio remains responsible for scene
 * selection and transitions.
 */
export function projectSelected(): boolean {
  const state = buildCurrentPreviewState();
  if (!state) {
    useAudienceOutputStore
      .getState()
      .setError('Select content to preview before projecting to the audience output.');
    return false;
  }
  const ok = useAudienceOutputStore.getState().project(state);
  if (!ok) {
    useAudienceOutputStore
      .getState()
      .setError('Could not publish the selected content to the audience output.');
  }
  return ok;
}

/** Stop projection mode while preserving the last published audience output. */
export function stopProjection(): void {
  useAudienceOutputStore.getState().stopProjection();
}

/** Explicitly clear the audience output without changing projection mode. */
export function clearAudienceOutput(): boolean {
  return useAudienceOutputStore.getState().clearOutput();
}

/**
 * Navigate the currently prepared content (previous/next slide, section, part
 * or lyric line). Navigation updates the internal preview and, while
 * projection mode is active, automatically updates the audience output.
 */
export function navigatePrepared(delta: -1 | 1, options: { absolute?: number } = {}): void {
  const preview = usePreviewStore.getState();
  if (!hasPreviewContent(preview)) return;
  if (preview.slides.length > 0) {
    if (options.absolute !== undefined) preview.goTo(options.absolute);
    else if (delta < 0) preview.prev();
    else preview.next();
  }
  syncPreviewOutput();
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

/** Resolve the full slide deck for a persisted state snapshot. */
export function resolveDeckForState(state: {
  presentationKey?: string | null;
  slide?: Slide | null;
}): Slide[] {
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

/**
 * Restore the internal preview selection from the latest published audience
 * output (e.g. after a control-panel reload while projection mode was active).
 */
export function restorePreviewFromPublishedState(): void {
  if (hasPreviewContent(usePreviewStore.getState())) return;
  const envelope = getLatestPublishedEnvelope()?.envelope;
  const state = envelope?.state ?? null;
  if (!state || state.mode === 'hidden') return;
  const key = state.presentationKey ?? null;
  if (state.slide) {
    const deck = resolveDeckForState(state);
    const slides = deck.length > 0 ? deck : [state.slide];
    const index = deck.length > 0 ? Math.max(0, Math.min(state.index ?? 0, slides.length - 1)) : 0;
    usePreviewStore.getState().setPreview({
      slides,
      title: state.sourceTitle || 'Preview',
      feature: state.slide.feature ?? null,
      format: state.presentationMode === 'lower-third' ? 'lower-third' : 'fullscreen',
      index,
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
    return;
  }
  const lower = state.lowerThird;
  if (lower.visible && lower.kind === 'speaker') {
    usePreviewStore.getState().setSpeakerPreview(
      {
        name: lower.name,
        title: lower.title,
        description: lower.description,
        photoMediaId: lower.photoMediaId,
      },
      key,
    );
    return;
  }
  if (lower.visible && lower.kind === 'note') {
    const noteSlide: Slide = {
      id: `restored-note-${Date.now()}`,
      layout: 'content',
      feature: 'notes',
      title: lower.noteHeading || '',
      body: lower.noteText || '',
      references: lower.noteReferences,
      source: { kind: 'notes', refId: key ?? '', label: lower.noteHeading || '' },
    };
    usePreviewStore.getState().setPreview({
      slides: [noteSlide],
      title: state.sourceTitle || 'Notes',
      feature: 'notes',
      format: 'lower-third',
      index: 0,
      sourceId: key,
      presentationKey: key,
      deck: [noteSlide],
    });
    return;
  }
  if (lower.visible && lower.featureSlide) {
    usePreviewStore.getState().setPreview({
      slides: [lower.featureSlide.slide],
      title: state.sourceTitle || 'Preview',
      feature: lower.featureSlide.feature,
      format: 'lower-third',
      index: 0,
      sourceId: key,
      presentationKey: key,
      deck: [lower.featureSlide.slide],
    });
    return;
  }
  if (lower.visible && lower.bible) {
    const slide = lower.bible.slide;
    usePreviewStore.getState().setPreview({
      slides: [slide],
      title: state.sourceTitle || 'Scripture',
      feature: 'bible',
      format: 'lower-third',
      index: 0,
      sourceId: key,
      presentationKey: key,
      deck: [slide],
    });
  }
}

let restorePromise: Promise<void> | null = null;

/**
 * Restore audience output, projection mode and internal preview state after a
 * control-panel reload. Reads the persisted IndexedDB state and asks connected
 * displays/relay for the latest valid state (never an older replay).
 */
export function restoreControlPanelState(): Promise<void> {
  if (restorePromise) return restorePromise;
  restorePromise = (async () => {
    await useAudienceOutputStore.getState().restore();
    const output = useAudienceOutputStore.getState();
    restorePreviewFromPublishedState();
    if (output.projectionActive) {
      // Re-sync the restored preview with current app settings only when the
      // restored published content still matches; do not publish stale state
      // over newer content.
      const published = getLatestPublishedEnvelope()?.envelope;
      const preview = usePreviewStore.getState();
      if (published && hasPreviewContent(preview)) {
        const state = buildCurrentPreviewState();
        if (!state) return;
        const isSameContent =
          state.presentationKey === (published.state?.presentationKey ?? null) &&
          state.contentKey === (published.state?.contentKey ?? undefined);
        if (!isSameContent) return;
        // Same presentation, possibly updated settings: publish only when
        // the rendered content actually differs from the persisted snapshot
        // (transport fields like revision/updatedAt/contentKey are ignored so
        // a reload never causes a redundant publish or resets delivery status).
        if (previewStateFingerprint(state) !== previewStateFingerprint(published.state)) {
          // syncPreviewOutput deduplicates against the current published state,
          // so a preview-store subscription triggered above cannot cause a
          // second publication here.
          syncPreviewOutput();
        }
      }
    }
    // Request latest valid state from any connected display/relay.
    const client = getLiveSync('operator');
    client.replayLatestState();
    client.requestState();
  })().catch(() => undefined);
  return restorePromise;
}

/** Reset restore memoization (tests/teardown). */
export function resetControlPanelRestore(): void {
  restorePromise = null;
}
