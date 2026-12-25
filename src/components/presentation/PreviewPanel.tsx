import { useMemo, useRef, type TouchEvent as ReactTouchEvent } from 'react';
import type { FeatureKey } from '../../types';
import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore } from '../../store/obsStore';
import { publishPreviewToObs, syncPreviewToChannel } from '../../lib/live/previewBridge';
import {
  LOWER_THIRD_FEATURES,
  buildPreviewPresentation,
  hasPreviewContent,
  usePreviewStore,
  type PreviewFormat,
} from '../../store/previewStore';
import { toast } from '../../store/uiStore';
import { navigate } from '../../lib/router';
import { Button, Card, IconButton, Segmented } from '../ui';
import { PresentationStage } from './PresentationStage';

interface PreviewPanelProps {
  /** Feature page hosting the panel (used to show the Notes format switch). */
  feature?: FeatureKey;
  title?: string;
  compact?: boolean;
}

/**
 * Shared Preview transport. Everything selected in a production panel renders
 * here first and is published to the independent OBS Preview channel. OBS
 * Studio's own Studio Mode controls take Preview content to Program; ORIENS
 * never transitions or sends content directly to Live.
 */
export function PreviewPanel({ feature, title = 'Preview', compact = false }: PreviewPanelProps) {
  const preview = usePreviewStore();
  const settings = useAppStore((s) => s.data.settings);
  const media = useAppStore((s) => s.data.media);
  const liveState = useLiveStore((s) => s.liveState);
  const liveMode = useLiveStore((s) => s.mode);
  const obsStatus = useObsStore((s) => s.status);
  const studioModeEnabled = useObsStore((s) => s.studioModeEnabled);
  const previewSourceReady = useObsStore((s) => s.previewSourceReady);
  const shellRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const state = useMemo(
    () => buildPreviewPresentation(preview, settings, media, liveState),
    [preview, settings, media, liveState],
  );

  const hasPreview = hasPreviewContent(preview);
  const currentSlide = preview.slides[preview.index] ?? null;
  const activeFeature = preview.feature ?? feature ?? null;
  const showFormatSwitch = Boolean(activeFeature && LOWER_THIRD_FEATURES.includes(activeFeature));
  const formatLabel =
    preview.feature === 'bible'
      ? 'Bible presentation format'
      : preview.feature === 'prayers'
        ? 'Prayers presentation format'
        : preview.feature === 'announcements'
          ? 'Announcements presentation format'
          : preview.feature === 'hymns'
            ? 'Hymns presentation format'
            : preview.feature === 'choir'
              ? 'Choir Lyrics presentation format'
              : 'Notes presentation format';

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      toast('Full screen is not available in this browser.', 'error');
    }
  };

  const handleSendToObsPreview = () => {
    if (!hasPreview) return;
    if (obsStatus === 'connected') {
      publishPreviewToObs();
      void useObsStore
        .getState()
        .ensurePreviewSource()
        .then((ok) => {
          if (!ok) {
            const error = useObsStore.getState().error;
            toast(
              error && /Studio Mode/i.test(error)
                ? error
                : 'Could not update OBS Preview. Check the OBS connection.',
              'error',
            );
          } else toast('Sent to OBS Preview.', 'success');
        });
    } else {
      syncPreviewToChannel({ force: true });
      toast('Preview updated. Connect OBS to show it in OBS Preview.', 'info');
    }
  };

  const handleClearPreview = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewToChannel();
    toast('Preview cleared.');
  };

  const onTouchStart = (event: ReactTouchEvent) => {
    const touch = event.touches[0];
    touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const onTouchEnd = (event: ReactTouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || !hasPreview) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) usePreviewStore.getState().next();
    else usePreviewStore.getState().prev();
  };

  return (
    <Card
      title={title}
      className={compact ? 'preview-panel compact' : 'preview-panel'}
      actions={
        <div className="row-wrap" style={{ gap: 8 }}>
          {obsStatus === 'connected' && (
            <button
              type="button"
              className="preview-live-status"
              title="OBS Studio Mode Preview status — click to configure the OBS Preview source"
              onClick={() => navigate('/settings')}
            >
              <span
                className={`status-dot ${studioModeEnabled && previewSourceReady ? 'ready' : 'warn'}`}
              />
              {studioModeEnabled === false
                ? 'Enable Studio Mode in OBS'
                : previewSourceReady
                  ? 'OBS Preview ready'
                  : 'OBS Preview not set up'}
            </button>
          )}
          <span className="preview-live-status" title="Current OBS Program status (read-only)">
            <span
              className={`status-dot ${liveMode === 'live' ? 'ready' : liveMode === 'blank' ? 'warn' : ''}`}
            />
            Program:{' '}
            {liveMode === 'live'
              ? liveState.sourceTitle || 'Presentation'
              : liveMode === 'blank'
                ? 'Blank'
                : 'Off air'}
          </span>
        </div>
      }
    >
      <div
        ref={shellRef}
        className="preview-shell"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onDoubleClick={() => void toggleFullscreen()}
      >
        <div className="stage-frame preview-stage-frame">
          {hasPreview ? (
            <PresentationStage state={state} variant="preview" />
          ) : (
            <div className="preview-empty">
              <span>Select content and send it to Preview</span>
              <small>
                Select content to prepare it in Preview and publish it to OBS Preview. OBS Studio
                controls when it goes on air.
              </small>
            </div>
          )}
        </div>
        {hasPreview && (
          <div className="preview-slide-meta">
            <span className="preview-slide-title">
              {currentSlide?.title || currentSlide?.kicker || preview.title || 'Preview'}
            </span>
            <span className="mono dim">
              {preview.index + 1} / {preview.slides.length}
            </span>
          </div>
        )}
      </div>

      <div className="preview-transport">
        <div className="preview-nav">
          <IconButton
            icon="chevronLeft"
            label="Previous preview slide"
            variant="secondary"
            disabled={!hasPreview || preview.index === 0}
            onClick={() => usePreviewStore.getState().prev()}
          />
          <IconButton
            icon="chevronRight"
            label="Next preview slide"
            variant="secondary"
            disabled={!hasPreview || preview.index >= preview.slides.length - 1}
            onClick={() => usePreviewStore.getState().next()}
          />
        </div>
        {hasPreview && (
          <div className="preview-dots" role="tablist" aria-label="Preview slides">
            {preview.slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={index === preview.index}
                aria-label={`Preview slide ${index + 1}${slide.title ? `: ${slide.title}` : ''}`}
                className={`preview-dot${index === preview.index ? ' on' : ''}`}
                disabled={preview.index === index}
                onClick={() => usePreviewStore.getState().goTo(index)}
              >
                {index + 1}
              </button>
            ))}
          </div>
        )}
        <div className="preview-actions">
          {showFormatSwitch && (
            <Segmented<PreviewFormat>
              value={preview.format === 'lower-third' ? 'lower-third' : 'fullscreen'}
              onChange={(format) => usePreviewStore.getState().setFormat(format)}
              ariaLabel={formatLabel}
              options={[
                { value: 'lower-third', label: 'Lower third' },
                { value: 'fullscreen', label: 'Full screen' },
              ]}
            />
          )}
          <IconButton
            icon="maximize"
            label="Full screen preview"
            variant="secondary"
            disabled={!hasPreview}
            onClick={() => void toggleFullscreen()}
          />
          <Button
            size="sm"
            icon="monitor"
            disabled={!hasPreview}
            title="Publish the current Preview to the independent OBS Preview channel (never changes Live)"
            onClick={handleSendToObsPreview}
          >
            OBS Preview
          </Button>
          <Button size="sm" icon="x" disabled={!hasPreview} onClick={handleClearPreview}>
            Clear preview
          </Button>
        </div>
      </div>
    </Card>
  );
}
