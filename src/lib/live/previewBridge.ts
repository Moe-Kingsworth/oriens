import type { LiveState } from '../../types';
import {
  buildPreviewPresentation,
  hasPreviewContent,
  usePreviewStore,
  type SetPreviewInput,
} from '../../store/previewStore';
import { usePreviewChannelStore } from '../../store/previewChannelStore';
import { useAppStore } from '../../store/appStore';
import { getCurrentPath } from '../router';
import { featureForPath } from '../navigation';
import {
  applyOnAirPreview,
  ensureObsPreviewSource,
  ensureSafePreviewSlot,
  isActivePreviewSlotSafe,
  navigatePrepared,
  prepareContent,
  presentationIdentity,
  reconcileProgramPresentation,
  syncPreviewChannel,
  type PrepareResult,
} from './presentationRouting';
import { getPresentationRoutingBlockReason } from './programChannels';

export { prepareContent, ensureObsPreviewSource, presentationIdentity, navigatePrepared };
export type { PrepareResult };

const EMPTY_FINGERPRINT = 'preview:empty';

/**
 * Stable fingerprint of everything that affects what OBS Preview renders.
 * Volatile transport fields (revision, updatedAt, contentKey) are excluded so
 * re-preparing identical content never causes a redundant republish, while
 * edits to text, headings, references, formatting, backgrounds, media,
 * layout and navigation always change the fingerprint — even when slide IDs
 * stay the same.
 */
export function previewStateFingerprint(state: LiveState | null | undefined): string {
  if (!state) return EMPTY_FINGERPRINT;
  const hasVisibleContent =
    state.mode !== 'hidden' ||
    Boolean(state.slide) ||
    Boolean(state.lowerThird?.visible) ||
    Boolean(state.contentKey) ||
    Boolean(state.sourceTitle);
  if (!hasVisibleContent) return EMPTY_FINGERPRINT;
  const {
    revision: _revision,
    updatedAt: _updatedAt,
    contentKey: _contentKey,
    ...meaningful
  } = state;
  return JSON.stringify(meaningful);
}

/** Build the shared Preview channel state for the current operator preview. */
export function buildCurrentPreviewState(): LiveState | null {
  const preview = usePreviewStore.getState();
  if (!hasPreviewContent(preview)) return null;
  const path = getCurrentPath().split('?')[0] || '/';
  const currentFeature = featureForPath(path);
  // Do not overwrite the channel with another workspace's preview state.
  if (currentFeature && preview.feature && currentFeature !== preview.feature) return null;
  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  return buildPreviewPresentation(preview, settings, media, null);
}

/**
 * Keep the independent Preview channel synchronized with the operator's
 * current Preview content. This only ever publishes on the separate preview
 * channel; it never calls any Live store action, so preparing or clearing
 * Preview cannot change what is on air.
 *
 * When the operator switches to another production workspace, Preview still
 * belongs to the previous feature until that workspace replaces it, so the
 * already-prepared preview channel content is left intact rather than being
 * cleared or replaced by another workspace's preview.
 */
export function syncPreviewToChannel(options: { force?: boolean } = {}): boolean {
  const channel = usePreviewChannelStore.getState();
  if (!hasPreviewContent(usePreviewStore.getState())) {
    // No prepared Preview content: clear the Preview channel only.
    if (!channel.active && previewStateFingerprint(channel.state) === EMPTY_FINGERPRINT) {
      return false;
    }
    channel.clear();
    return true;
  }
  const state = buildCurrentPreviewState();
  // Preview belongs to another workspace: leave the already-prepared channel
  // content intact rather than clearing or replacing it.
  if (!state) return false;
  const fingerprint = previewStateFingerprint(state);
  if (!options.force && channel.active && previewStateFingerprint(channel.state) === fingerprint) {
    return false;
  }
  syncPreviewChannel({ force: options.force });
  return true;
}

/**
 * Explicitly publish the currently prepared Preview to the shared Preview
 * channel (used by Enter and the OBS Preview action). It never touches Live
 * and never triggers an OBS Studio Mode transition; OBS Studio alone takes
 * content from Preview to Program.
 */
export function publishPreviewToObs(): boolean {
  const preview = usePreviewStore.getState();
  if (!hasPreviewContent(preview)) return false;
  const blockReason = getPresentationRoutingBlockReason();
  if (blockReason) {
    usePreviewChannelStore.getState().setError(blockReason);
    return false;
  }
  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  const state = buildPreviewPresentation(preview, settings, media, null);
  // Same rule as selection: an already-on-air presentation gets a content
  // update; every other presentation is published to OBS Preview only.
  if (applyOnAirPreview(preview, state)) {
    ensureObsPreviewSource();
    return true;
  }
  ensureSafePreviewSlot();
  if (!isActivePreviewSlotSafe()) {
    const reason = getPresentationRoutingBlockReason();
    if (reason) usePreviewChannelStore.getState().setError(reason);
    return false;
  }
  if (!syncPreviewChannel({ force: true })) return false;
  ensureObsPreviewSource();
  return true;
}

/**
 * Prepare content in the shared internal Preview. When `presentationKey`
 * identifies the presentation already on air, the live content is updated
 * immediately; otherwise content is prepared in OBS Preview only.
 */
export function preparePreview(input: SetPreviewInput): PrepareResult {
  return prepareContent(input);
}

/** Prepare a Pastor Card / speaker lower third in Preview only. */
export function prepareSpeakerPreview(
  speaker: {
    name: string;
    title?: string;
    description?: string;
    photoMediaId?: string;
  },
  sourceId?: string | null,
): void {
  usePreviewStore.getState().setSpeakerPreview(speaker, sourceId ?? null);
  const blockReason = getPresentationRoutingBlockReason();
  if (blockReason) {
    usePreviewChannelStore.getState().setError(blockReason);
    return;
  }
  ensureSafePreviewSlot();
  if (!isActivePreviewSlotSafe()) return;
  syncPreviewToChannel();
  ensureObsPreviewSource();
}

/** Wire Preview store changes to the audience-facing Preview channel. */
export function initPreviewChannelBridge(): () => void {
  const update = () => {
    syncPreviewToChannel();
  };
  const unsubPreview = usePreviewStore.subscribe(update);
  const unsubApp = useAppStore.subscribe((state, prev) => {
    if (state.data.settings === prev.data.settings && state.data.media === prev.data.media) return;
    update();
  });
  const onHashChange = () => {
    const preview = usePreviewStore.getState();
    if (!hasPreviewContent(preview) && usePreviewChannelStore.getState().active) {
      usePreviewChannelStore.getState().clear();
    }
  };
  window.addEventListener('hashchange', onHashChange);
  return () => {
    unsubPreview();
    unsubApp();
    window.removeEventListener('hashchange', onHashChange);
  };
}

export { reconcileProgramPresentation };
