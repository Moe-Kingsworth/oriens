import { useMemo, useRef, type TouchEvent as ReactTouchEvent } from 'react';
import type { FeatureKey } from '../../types';
import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import {
  buildPreviewPresentation,
  usePreviewStore,
  type PreviewFormat,
} from '../../store/previewStore';
import { toast } from '../../store/uiStore';
import { Button, Card, IconButton, Segmented } from '../ui';
import { PresentationStage } from './PresentationStage';

interface PreviewPanelProps {
  /** Feature page hosting the panel (used to show the Notes format switch). */
  feature?: FeatureKey;
  title?: string;
  compact?: boolean;
}

/**
 * Shared Preview / Live transport. Everything selected in a production panel
 * renders here first; only the explicit "Send to Live" action transitions the
 * previewed content to OBS output. Preview and Live are completely separate —
 * clearing one never clears the other.
 */
export function PreviewPanel({ feature, title = 'Preview', compact = false }: PreviewPanelProps) {
  const preview = usePreviewStore();
  const settings = useAppStore((s) => s.data.settings);
  const media = useAppStore((s) => s.data.media);
  const liveState = useLiveStore((s) => s.liveState);
  const liveMode = useLiveStore((s) => s.mode);
  const shellRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const state = useMemo(
    () => buildPreviewPresentation(preview, settings, media, liveState),
    [preview, settings, media, liveState],
  );

  const hasPreview = preview.slides.length > 0;
  const currentSlide = preview.slides[preview.index] ?? null;
  const showNotesFormat = feature === 'notes' || preview.feature === 'notes';

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      toast('Full screen is not available in this browser.', 'error');
    }
  };

  const handleSendLive = () => {
    if (!hasPreview) return;
    const sent = usePreviewStore.getState().sendPreviewToLive();
    if (sent) {
      toast(
        preview.feature === 'notes' && preview.format === 'lower-third'
          ? 'Notes lower third sent to Live.'
          : 'Preview sent to Live.',
        'success',
      );
    }
  };

  const handleClearPreview = () => {
    usePreviewStore.getState().clearPreview();
    toast('Preview cleared.');
  };

  const handleClearLive = () => {
    const live = useLiveStore.getState();
    live.stop();
    live.clearLowerThird();
    toast('Live output cleared.');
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
        <span className="preview-live-status" title="Current live output status">
          <span
            className={`status-dot ${liveMode === 'live' ? 'ready' : liveMode === 'blank' ? 'warn' : ''}`}
          />
          Live:{' '}
          {liveMode === 'live'
            ? liveState.sourceTitle || 'Presentation'
            : liveMode === 'blank'
              ? 'Blank'
              : 'Off air'}
        </span>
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
                Preview is separate from Live. Nothing goes on air until you press Send to Live.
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
          {showNotesFormat && (
            <Segmented<PreviewFormat>
              value={preview.format === 'lower-third' ? 'lower-third' : 'fullscreen'}
              onChange={(format) => usePreviewStore.getState().setFormat(format)}
              ariaLabel="Notes presentation format"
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
          <Button size="sm" icon="x" disabled={!hasPreview} onClick={handleClearPreview}>
            Clear preview
          </Button>
          <Button size="sm" icon="stop" variant="danger" onClick={handleClearLive}>
            Clear live
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon="play"
            disabled={!hasPreview}
            onClick={handleSendLive}
          >
            Send to Live
          </Button>
        </div>
      </div>
    </Card>
  );
}
