import { useLayoutEffect, useRef, useState } from 'react';
import type { LiveState } from '../../types';
import { cx } from '../../lib/cx';
import { LowerThird } from './LowerThird';
import { SlideRenderer } from './SlideRenderer';
import { Ticker } from './Ticker';

interface PresentationStageProps {
  state: LiveState;
  /** 'output' has a transparent backdrop in hidden mode; 'preview' letterboxes on black. */
  variant?: 'output' | 'preview';
  className?: string;
}

/**
 * Scales the fixed design-resolution canvas (e.g. 1920×1080) to fit the
 * available viewport while preserving the configured aspect ratio.
 */
export function PresentationStage({
  state,
  variant = 'preview',
  className,
}: PresentationStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const { display, theme } = state;

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const next = Math.min(rect.width / display.width, rect.height / display.height);
      setScale(next);
    };
    measure();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [display.width, display.height]);

  const effectiveScale = scale > 0 ? scale : 1;
  const showCanvas = scale > 0 || typeof ResizeObserver === 'undefined';

  return (
    <div
      ref={containerRef}
      className={cx('stage-viewport', `stage-viewport-${variant}`, className)}
      data-mode={state.mode}
    >
      <div
        className="stage-fit"
        style={{
          width: display.width * effectiveScale,
          height: display.height * effectiveScale,
        }}
      >
        <div
          className={cx('stage-canvas', `stage-mode-${state.mode}`)}
          style={{
            width: display.width,
            height: display.height,
            transform: `scale(${effectiveScale})`,
            transformOrigin: 'top left',
            fontFamily: theme.fontFamily,
            visibility: showCanvas ? 'visible' : 'hidden',
          }}
        >
          {state.mode === 'blank' && <div className="stage-blank" aria-hidden="true" />}
          {state.mode === 'live' && state.slide && (
            <SlideRenderer slide={state.slide} theme={state.theme} mediaTypes={state.mediaTypes} />
          )}
          {state.mode !== 'blank' && <Ticker ticker={state.ticker} />}
          {state.mode !== 'blank' && (
            <LowerThird lowerThird={state.lowerThird} mediaTypes={state.mediaTypes} />
          )}
        </div>
      </div>
    </div>
  );
}
