import type { FeatureKey } from '../../types';
import { LOWER_THIRD_FEATURES, usePreviewStore } from '../../store/previewStore';
import {
  navigatePrepared,
  prepareContent,
  publishPreviewToObs,
  syncPreviewToChannel,
} from '../../lib/live/previewBridge';
import { Button, Segmented } from '../ui';

/**
 * Shared Quick Actions transport: Previous/Next slide (updates Live when the
 * prepared presentation is on air, otherwise Preview only), presentation
 * mode (Fullscreen / Lower Third), OBS Preview publish and Clear preview.
 */
export function PreviewQuickActions({
  feature,
  showFormat = true,
  showNavigation = true,
}: {
  feature?: FeatureKey | null;
  showFormat?: boolean;
  showNavigation?: boolean;
}) {
  const preview = usePreviewStore();
  const activeFeature = preview.feature ?? feature ?? null;
  const hasPreview = preview.slides.length > 0 || preview.speakerCard !== null;
  const supportsFormat = Boolean(activeFeature && LOWER_THIRD_FEATURES.includes(activeFeature));
  const total = preview.slides.length;

  const publish = () => {
    publishPreviewToObs();
  };

  const clear = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewToChannel();
  };

  return (
    <div className="qa-section">
      <div className="qa-section-title">Presentation</div>
      <div className="qa-info">
        {hasPreview
          ? preview.speakerCard
            ? `Lower third · ${preview.speakerCard.name}`
            : `${preview.title || 'Preview'} · ${preview.index + 1}/${total}`
          : 'Nothing prepared'}
      </div>
      {showNavigation && hasPreview && total > 1 && (
        <div className="qa-actions">
          <Button
            size="sm"
            icon="chevronLeft"
            disabled={preview.index <= 0}
            onClick={() => navigatePrepared(-1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            icon="chevronRight"
            disabled={preview.index >= total - 1}
            onClick={() => navigatePrepared(1)}
          >
            Next
          </Button>
        </div>
      )}
      {showFormat && supportsFormat && activeFeature && (
        <Segmented<'fullscreen' | 'lower-third'>
          value={preview.format === 'lower-third' ? 'lower-third' : 'fullscreen'}
          onChange={(format) => {
            usePreviewStore.getState().setFormat(format);
            const current = usePreviewStore.getState();
            if (current.slides.length > 0 && current.presentationKey) {
              // Re-route through the central rule for this presentation.
              prepareContent({
                slides: current.slides,
                title: current.title,
                feature: current.feature,
                format,
                index: current.index,
                sourceId: current.sourceId,
                presentationKey: current.presentationKey,
                deck: current.slides,
              });
              return;
            }
            syncPreviewToChannel();
          }}
          ariaLabel="Presentation mode"
          options={[
            { value: 'fullscreen', label: 'Fullscreen' },
            { value: 'lower-third', label: 'Lower Third' },
          ]}
        />
      )}
      <div className="qa-actions">
        <Button size="sm" variant="primary" icon="monitor" disabled={!hasPreview} onClick={publish}>
          OBS Preview
        </Button>
        <Button size="sm" icon="x" disabled={!hasPreview} onClick={clear}>
          Clear preview
        </Button>
      </div>
    </div>
  );
}
