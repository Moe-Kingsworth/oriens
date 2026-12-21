import type { CSSProperties } from 'react';
import type { LiveLowerThird } from '../../types';
import { hexToRgba } from '../../lib/color';
import { MediaVisual } from './MediaVisual';

interface LowerThirdProps {
  lowerThird: LiveLowerThird;
  mediaTypes?: Record<string, string>;
}

/**
 * Speaker lower-third overlay. Every element (photo, name, title, description)
 * can be shown or hidden independently through the configured options.
 */
export function LowerThird({ lowerThird, mediaTypes = {} }: LowerThirdProps) {
  const { visible, options, appearance } = lowerThird;
  if (!visible) return null;
  const showPhoto = options.showPhoto && Boolean(lowerThird.photoMediaId);
  const showName = options.showName && Boolean(lowerThird.name.trim());
  const showTitle = options.showTitle && Boolean(lowerThird.title.trim());
  const showDescription = options.showDescription && Boolean(lowerThird.description.trim());
  if (!showPhoto && !showName && !showTitle && !showDescription) return null;

  const style = {
    '--lt-bg': hexToRgba(appearance.backgroundColor, 0.92),
    '--lt-color': appearance.textColor,
    '--lt-title-color': appearance.titleColor,
    '--lt-accent': appearance.accentColor,
    '--lt-font-size': `${appearance.fontSize}px`,
    '--lt-radius': `${appearance.radius}px`,
  } as CSSProperties;

  const photoMime = lowerThird.photoMediaId ? (mediaTypes[lowerThird.photoMediaId] ?? '') : '';
  const hasText = showName || showTitle || showDescription;

  return (
    <div
      className={`lower-third lt-${options.layout} lt-pos-${appearance.position}`}
      style={style}
      role="presentation"
      aria-label={`Speaker: ${lowerThird.name}`}
    >
      <div className="lt-panel">
        {showPhoto && (
          <div className="lt-photo">
            <MediaVisual
              mediaId={lowerThird.photoMediaId}
              mime={photoMime}
              alt={lowerThird.name}
              allowVideo={false}
            />
          </div>
        )}
        {hasText && (
          <div className="lt-body">
            {showName && <div className="lt-name">{lowerThird.name}</div>}
            {showTitle && <div className="lt-title">{lowerThird.title}</div>}
            {showDescription && <div className="lt-desc">{lowerThird.description}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
