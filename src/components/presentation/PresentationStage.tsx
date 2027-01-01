import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { LiveState } from '../../types';
import { cx } from '../../lib/cx';
import { LowerThird } from './LowerThird';
import { SlideRenderer } from './SlideRenderer';
import { Ticker } from './Ticker';

function shouldDisableAnimation(state: LiveState, isNewContent: boolean): boolean {
  const animation = state.slide?.animation ?? state.slide?.featureStyle?.animation;
  if (!animation) return false;
  if (animation.applyMode === 'content-change' && !isNewContent) return true;
  return false;
}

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
  const contentKey = state.contentKey ?? '';
  const lastContentKeyRef = useRef<string | null>(null);
  const isNewContent = lastContentKeyRef.current !== contentKey;
  useLayoutEffect(() => {
    lastContentKeyRef.current = contentKey;
  }, [contentKey]);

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
          className={cx(
            'stage-canvas',
            `stage-mode-${state.mode}`,
            (state.presentationMode ?? 'fullscreen') === 'lower-third' &&
              !state.slide &&
              'stage-canvas-lower-third',
            (state.slide?.feature === 'choir' || state.slide?.source?.kind === 'choir') &&
              'stage-canvas-choir',
          )}
          data-presentation={state.presentationMode ?? 'fullscreen'}
          style={
            {
              width: display.width,
              height: display.height,
              transform: `scale(${effectiveScale})`,
              transformOrigin: 'top left',
              fontFamily: theme.fontFamily,
              visibility: showCanvas ? 'visible' : 'hidden',
              '--stage-w': `${display.width}px`,
              '--stage-h': `${display.height}px`,
            } as CSSProperties
          }
        >
          {state.mode === 'blank' && <div className="stage-blank" aria-hidden="true" />}
          {state.mode === 'live' && state.slide && (
            <SlideRenderer
              key={`${state.slide.id}-${contentKey}-${state.mode}`}
              slide={state.slide}
              theme={state.theme}
              mediaTypes={state.mediaTypes}
              disableAnimation={shouldDisableAnimation(state, isNewContent)}
              deckTotal={state.total}
            />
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
