import { buildPreviewPresentation, usePreviewStore } from '../../store/previewStore';
import { usePreviewChannelStore } from '../../store/previewChannelStore';
import { useAppStore } from '../../store/appStore';
import { getCurrentPath } from '../router';

const ROUTE_FEATURE: Record<string, string> = {
  '/bible': 'bible',
  '/prayer': 'prayers',
  '/announcements': 'announcements',
  '/hymns': 'hymns',
  '/notes': 'notes',
  '/testimonies': 'testimony',
};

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
export function syncPreviewToChannel(): void {
  const preview = usePreviewStore.getState();
  const channel = usePreviewChannelStore.getState();
  if (preview.slides.length === 0) {
    channel.clear();
    return;
  }
  const path = getCurrentPath().split('?')[0] || '/';
  const currentFeature = ROUTE_FEATURE[path] ?? null;
  // Do not overwrite the channel with another workspace's preview state.
  if (currentFeature && preview.feature && currentFeature !== preview.feature) return;
  const settings = useAppStore.getState().data.settings;
  const media = useAppStore.getState().data.media;
  const state = buildPreviewPresentation(preview, settings, media, null);
  channel.publish(state);
}

/** Wire Preview store changes to the audience-facing Preview channel. */
export function initPreviewChannelBridge(): () => void {
  let lastSnapshot = '';
  const update = () => {
    const preview = usePreviewStore.getState();
    const snapshot = JSON.stringify({
      feature: preview.feature,
      format: preview.format,
      slides: preview.slides.map((s) => s.id),
      index: preview.index,
      title: preview.title,
      contentKey: preview.contentKey,
      bibleLowerThird: preview.bibleLowerThird,
    });
    if (snapshot === lastSnapshot) return;
    lastSnapshot = snapshot;
    syncPreviewToChannel();
  };
  const unsubPreview = usePreviewStore.subscribe(update);
  const unsubApp = useAppStore.subscribe((state, prev) => {
    if (state.data.settings === prev.data.settings && state.data.media === prev.data.media) return;
    lastSnapshot = '';
    update();
  });
  const onHashChange = () => {
    const preview = usePreviewStore.getState();
    if (preview.slides.length === 0 && usePreviewChannelStore.getState().active) {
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
