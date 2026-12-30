import type { FeatureKey } from '../../types';
import { LOWER_THIRD_FEATURES, usePreviewStore } from '../../store/previewStore';
import {
  clearAudienceOutput,
  navigatePrepared,
  prepareContent,
  projectSelected,
  stopProjection,
  syncPreviewOutput,
} from '../../lib/live/previewBridge';
import { useAudienceOutputStore } from '../../store/audienceOutputStore';
import { Button, Segmented, Badge } from '../ui';

/**
 * Shared contextual Quick Actions for presentation workspaces:
 *  - Previous/Next slide (updates the internal preview; while projection mode
 *    is active the same change updates the persistent audience output).
 *  - Fullscreen / Lower Third format.
 *  - Project (publish the selection and activate automatic projection updates),
 *    Stop projection (preserve last audience output), and explicit Clear
 *    output (separate from stopping projection).
 *  - Clear preview only clears the internal preview selection.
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
  const projectionActive = useAudienceOutputStore((s) => s.projectionActive);
  const publishedState = useAudienceOutputStore((s) => s.publishedState);
  const activeFeature = preview.feature ?? feature ?? null;
  const hasPreview = preview.slides.length > 0 || preview.speakerCard !== null;
  const supportsFormat = Boolean(activeFeature && LOWER_THIRD_FEATURES.includes(activeFeature));
  const total = preview.slides.length;

  const clearPreview = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewOutput();
  };

  return (
    <div className="qa-section">
      <div className="qa-section-title">Presentation</div>
      <div className="qa-info">
        {hasPreview
          ? preview.speakerCard
            ? `Lower third · ${preview.speakerCard.name}`
            : `${preview.title || 'Preview'} · ${preview.index + 1}/${total}`
          : 'Nothing selected'}
      </div>
      <div className="qa-info">
        <Badge tone={projectionActive ? 'green' : 'neutral'}>
          {projectionActive ? 'Projection active' : 'Preview only'}
        </Badge>{' '}
        {!projectionActive && publishedState ? <span>Audience output preserved</span> : null}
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
            syncPreviewOutput();
          }}
          ariaLabel="Presentation mode"
          options={[
            { value: 'fullscreen', label: 'Fullscreen' },
            { value: 'lower-third', label: 'Lower Third' },
          ]}
        />
      )}
      <div className="qa-actions">
        <Button
          size="sm"
          variant="primary"
          icon="monitor"
          disabled={!hasPreview}
          onClick={() => projectSelected()}
          title="Publish the selected content to the persistent audience output and enable automatic projection updates"
        >
          Project
        </Button>
        {projectionActive && (
          <Button
            size="sm"
            icon="x"
            variant="secondary"
            onClick={() => stopProjection()}
            title="Stop automatic projection updates without clearing the audience output"
          >
            Stop projection
          </Button>
        )}
        <Button
          size="sm"
          icon="x"
          disabled={!hasPreview}
          onClick={clearPreview}
          title="Clear the internal preview selection only"
        >
          Clear preview
        </Button>
      </div>
      {publishedState ? (
        <div className="qa-actions">
          <Button
            size="sm"
            variant="ghost"
            icon="trash"
            onClick={() => clearAudienceOutput()}
            title="Explicitly clear the audience output (separate from stopping projection)"
          >
            Clear output
          </Button>
        </div>
      ) : null}
    </div>
  );
}
