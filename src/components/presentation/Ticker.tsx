import type { LiveTicker } from '../../types';
import { hexToRgba } from '../../lib/color';

/**
 * Independent scrolling announcement ticker. It is rendered above slides and
 * lower thirds and can be updated live without disturbing the current slide.
 */
export function Ticker({ ticker }: { ticker: LiveTicker }) {
  const text = ticker.text.trim();
  if (!ticker.enabled || !text) return null;
  const { appearance } = ticker;
  const textWidthEstimate = text.length * appearance.fontSize * 0.52 + appearance.fontSize * 8;
  const duration = Math.max(6, textWidthEstimate / Math.max(10, appearance.speed));
  return (
    <div
      className={`ticker ticker-${appearance.position}`}
      style={{
        backgroundColor: hexToRgba(appearance.backgroundColor, appearance.opacity),
        color: appearance.textColor,
        fontSize: `${appearance.fontSize}px`,
      }}
      role="marquee"
      aria-label={`Announcements: ${text}`}
    >
      <div className="ticker-track" style={{ animationDuration: `${duration}s` }}>
        <span className="ticker-item">{text}</span>
        <span className="ticker-item" aria-hidden="true">
          {text}
        </span>
      </div>
    </div>
  );
}
