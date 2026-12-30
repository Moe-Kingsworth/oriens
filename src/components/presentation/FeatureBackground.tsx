import type { CSSProperties } from 'react';
import type { FeatureStyleSettings } from '../../types';
import { MediaVisual } from './MediaVisual';

interface FeatureBackgroundProps {
  style: FeatureStyleSettings;
  mediaTypes: Record<string, string>;
  /**
   * 'slide' uses the slide's broadcast gradient class on the root; 'note-panel'
   * renders the reference lower-third gradient; 'band' renders a self-contained
   * opaque/translucent band background (choir liner / urgent lower third).
   */
  kind?: 'slide' | 'note-panel' | 'band';
}

/**
 * Customisable background layer shared by every production feature:
 * broadcast graphics, solid colour, gradient, uploaded image or video,
 * with opacity, blur, scaling, positioning, overlay and video controls.
 */
export function FeatureBackground({ style, mediaTypes, kind = 'slide' }: FeatureBackgroundProps) {
  const type = style.backgroundType;
  const hasMedia = (type === 'image' || type === 'video') && Boolean(style.backgroundMediaId);
  const mediaMime = style.backgroundMediaId ? (mediaTypes[style.backgroundMediaId] ?? '') : '';

  if (type === 'broadcast' && kind === 'slide') {
    // Broadcast gradient is applied by the root slide class; only add overlay here.
    return style.overlayOpacity > 0 ? (
      <div
        className="feature-bg feature-bg-overlay-only"
        aria-hidden="true"
        style={{ backgroundColor: style.overlayColor, opacity: style.overlayOpacity }}
      />
    ) : null;
  }

  const vars = {
    '--bg-fit': style.backgroundFit,
    '--bg-pos': `${style.backgroundPositionX}% ${style.backgroundPositionY}%`,
  } as CSSProperties;

  let baseStyle: CSSProperties = {};
  if (type === 'gradient') {
    baseStyle = {
      background: `linear-gradient(${style.gradientAngle}deg, ${style.gradientFrom}, ${style.gradientTo})`,
    };
  } else if (type === 'broadcast' && kind === 'note-panel') {
    baseStyle = {
      backgroundImage: 'linear-gradient(90deg, rgba(26, 5, 5, 0.95), rgba(70, 8, 14, 0.92))',
    };
  } else if (type === 'broadcast' && kind === 'band') {
    baseStyle = {
      backgroundImage:
        'radial-gradient(40% 60% at 80% 20%, rgba(200, 60, 120, 0.4), transparent 70%), linear-gradient(135deg, #2c1030, #12080e)',
    };
  } else {
    baseStyle = { backgroundColor: style.backgroundColor };
  }

  if (!hasMedia) {
    return (
      <>
        <div
          className="feature-bg feature-bg-plain"
          aria-hidden="true"
          style={{ ...baseStyle, ...vars, opacity: style.backgroundOpacity }}
        />
        {style.overlayOpacity > 0 && (
          <div
            className="feature-bg feature-bg-overlay-only"
            aria-hidden="true"
            style={{ backgroundColor: style.overlayColor, opacity: style.overlayOpacity }}
          />
        )}
      </>
    );
  }

  const blur = style.backgroundBlur > 0 ? style.backgroundBlur : 0;
  const scale = Math.max(style.backgroundScale, blur > 0 ? 1.08 : 1);
  return (
    <>
      <div
        className="feature-bg feature-bg-media-layer"
        aria-hidden="true"
        style={{ ...baseStyle, ...vars, opacity: style.backgroundOpacity }}
      >
        <div
          className="feature-bg-media-wrap"
          style={{
            filter: blur > 0 ? `blur(${blur}px)` : undefined,
            transform: `scale(${scale})`,
          }}
        >
          <MediaVisual
            mediaId={style.backgroundMediaId}
            mime={mediaMime}
            className="feature-bg-media"
            allowVideo
            playbackRate={style.videoPlaybackRate}
            loop={style.videoLoop}
            alt=""
          />
        </div>
      </div>
      {style.overlayOpacity > 0 && (
        <div
          className="feature-bg feature-bg-overlay-only"
          aria-hidden="true"
          style={{ backgroundColor: style.overlayColor, opacity: style.overlayOpacity }}
        />
      )}
    </>
  );
}
