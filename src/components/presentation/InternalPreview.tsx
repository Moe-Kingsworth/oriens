import type { LiveState } from '../../types';
import { hasPreviewContent, usePreviewStore } from '../../store/previewStore';
import {
  buildCurrentPreviewSnapshot,
  projectSelected,
  stopProjection,
} from '../../lib/live/previewBridge';
import { useAudienceOutputStore } from '../../store/audienceOutputStore';
import { PresentationStage } from './PresentationStage';
import { Button, Badge } from '../ui';

/**
 * Internal operator preview. This is the one and only preview inside the
 * ORIENS control panel. It renders the current selection with the same
 * renderer as the audience output, but it is completely independent of the
 * audience output: selections update only this preview until the operator
 * presses Project. While projection mode is active, further selections update
 * the persistent audience output automatically.
 */
export function InternalPreview({ compact = false }: { compact?: boolean }) {
  const preview = usePreviewStore();
  const previewing = hasPreviewContent(preview);
  const projectionActive = useAudienceOutputStore((s) => s.projectionActive);
  const publishedState = useAudienceOutputStore((s) => s.publishedState);
  const delivered = useAudienceOutputStore((s) => s.delivered);
  const outputCleared = useAudienceOutputStore((s) => s.outputCleared);
  const relayConnected = useAudienceOutputStore((s) => s.relayConnected);
  const lastAck = useAudienceOutputStore((s) => s.lastAck);
  const error = useAudienceOutputStore((s) => s.error);

  const state: LiveState | null = previewing ? buildCurrentPreviewSnapshot() : null;
  const current = state ?? buildCurrentPreviewSnapshot();

  const deliveryLabel = !projectionActive
    ? publishedState
      ? 'Last published output preserved'
      : 'No output published'
    : outputCleared
      ? 'Output cleared'
      : delivered
        ? 'Delivered to audience display'
        : relayConnected
          ? 'Published — waiting for audience display acknowledgement'
          : 'Published locally — audience display not yet acknowledged';

  const summary = !previewing
    ? 'Nothing selected'
    : preview.speakerCard
      ? `Lower third · ${preview.speakerCard.name}`
      : `${preview.title || 'Preview'} · ${preview.index + 1}/${preview.slides.length || 1}`;

  return (
    <section
      className={`internal-preview${compact ? ' internal-preview-compact' : ''}`}
      aria-label="Internal preview"
      data-preview-mode={previewing ? 'preview' : 'empty'}
      data-projection={projectionActive ? 'active' : 'inactive'}
      data-delivery={
        projectionActive
          ? delivered
            ? 'acknowledged'
            : 'published'
          : publishedState
            ? 'preserved'
            : 'idle'
      }
    >
      <div className="internal-preview-head">
        <span className="internal-preview-title">Internal Preview</span>
        <div className="internal-preview-badges">
          <Badge tone={projectionActive ? 'green' : 'neutral'}>
            {projectionActive ? 'Projection active' : 'Preview only'}
          </Badge>
          <Badge tone={projectionActive && delivered ? 'green' : 'gold'}>{deliveryLabel}</Badge>
        </div>
      </div>
      <div className="internal-preview-frame live-frame">
        {current ? (
          <PresentationStage state={current} variant="preview" />
        ) : (
          <div className="internal-preview-empty">
            <span>{summary}</span>
            <small>Select Bible verses, hymns, lyrics or another item to preview here.</small>
          </div>
        )}
      </div>
      <div className="internal-preview-foot">
        <span className="internal-preview-summary" title={summary}>
          {summary}
          {previewing && preview.format === 'lower-third' ? ' · Lower Third' : ''}
        </span>
        <div className="internal-preview-actions">
          <Button
            size="sm"
            variant="primary"
            icon="monitor"
            disabled={!previewing}
            onClick={() => projectSelected()}
            title="Publish the selected content to the persistent audience output"
          >
            Project
          </Button>
          {projectionActive ? (
            <Button
              size="sm"
              icon="x"
              onClick={() => stopProjection()}
              title="Stop automatic updates without clearing the audience output"
            >
              Stop projection
            </Button>
          ) : null}
        </div>
      </div>
      <div className="internal-preview-meta">
        <span className={`status-dot${relayConnected ? ' ready' : ''}`} />
        <span>
          {relayConnected ? 'Relay connected' : 'Local channel only (BroadcastChannel + IndexedDB)'}
          {lastAck?.displayId ? ` · Acknowledged by ${lastAck.displayId}` : ''}
        </span>
        {error && (
          <span className="internal-preview-error" role="alert">
            {error}
          </span>
        )}
      </div>
      {!compact && (
        <p className="internal-preview-note">
          Internal preview is not shown to the audience. Press <strong>Project</strong> to publish
          the selection to the audience output; while projection is active, selecting another item
          updates the same output automatically.
        </p>
      )}
    </section>
  );
}
