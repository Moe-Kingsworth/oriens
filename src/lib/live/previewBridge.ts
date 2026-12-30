import type { LiveState } from '../../types';
import { computeTickerText } from './buildLiveState';
import { previewStateFingerprint } from './previewFingerprint';
void previewStateFingerprint;
import {
  buildPreviewPresentation,
  usePreviewStore,
  type SetPreviewInput,
} from '../../store/previewStore';
import { useAudienceOutputStore } from '../../store/audienceOutputStore';
import { useAppStore } from '../../store/appStore';
import {
  buildCurrentPreviewState,
  clearAudienceOutput,
  navigatePrepared,
  prepareContent,
  projectSelected,
  stopProjection,
  syncPreviewOutput,
  type PrepareResult,
} from './presentationRouting';

export {
  clearAudienceOutput,
  navigatePrepared,
  prepareContent,
  projectSelected,
  stopProjection,
  syncPreviewOutput,
};
export type { PrepareResult };

export { previewStateFingerprint } from './previewFingerprint';

/** Build the internal preview snapshot for the current operator selection. */
export function buildCurrentPreviewSnapshot(): LiveState | null {
  return buildCurrentPreviewState();
}

/**
 * Prepare content in the internal Preview. Selecting content before Project
 * updates only the internal preview. While projection mode is active, the same
 * selection is also published to the persistent audience output.
 */
export function preparePreview(input: SetPreviewInput): PrepareResult {
  return prepareContent(input);
}

/**
 * Prepare a Pastor Card / speaker lower third in the internal Preview (and
 * publish it automatically while projection mode is active).
 */
export function prepareSpeakerPreview(
  speaker: {
    name: string;
    title?: string;
    description?: string;
    photoMediaId?: string;
  },
  sourceId?: string | null,
): void {
  // The preview-store subscription in initPreviewChannelBridge() is the one
  // canonical automatic publication path; do not call updateProjected() here.
  usePreviewStore.getState().setSpeakerPreview(speaker, sourceId ?? null);
  if (!useAudienceOutputStore.getState().projectionActive) {
    useAudienceOutputStore.getState().setError(null);
  }
}

/**
 * Update the projected ticker on the current audience output when the internal
 * preview is empty (e.g. after navigating to another workspace cleared it).
 * The audience content itself stays untouched; only ticker fields are updated,
 * and only while projection mode is active.
 */
function syncPublishedTicker(): boolean {
  const output = useAudienceOutputStore.getState();
  if (!output.projectionActive || !output.publishedState) return false;
  const { settings, announcements } = useAppStore.getState().data;
  const ticker = {
    enabled: settings.ticker.enabled,
    text: computeTickerText(settings.ticker, announcements),
    appearance: settings.theme.ticker,
  };
  const current = output.publishedState.ticker;
  if (
    current.enabled === ticker.enabled &&
    current.text === ticker.text &&
    JSON.stringify(current.appearance) === JSON.stringify(ticker.appearance)
  ) {
    return false;
  }
  return output.updateProjected({ ...output.publishedState, ticker });
}

/**
 * Keep the audience output synchronized with the internal Preview only while
 * projection mode is active. Before Project or after stopping projection this
 * is a no-op, so the internal preview can never leak to the audience output.
 */
export function initPreviewChannelBridge(): () => void {
  const update = () => {
    syncPreviewOutput();
  };
  const unsubPreview = usePreviewStore.subscribe(update);
  const unsubApp = useAppStore.subscribe((state, prev) => {
    if (
      state.data.settings === prev.data.settings &&
      state.data.media === prev.data.media &&
      state.data.announcements === prev.data.announcements
    ) {
      return;
    }
    update();
    syncPublishedTicker();
  });
  return () => {
    unsubPreview();
    unsubApp();
  };
}

/** Backward-compatible alias for the shared presentation helper. */
export { buildPreviewPresentation };
