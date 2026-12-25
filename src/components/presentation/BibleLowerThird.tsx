import type { CSSProperties } from 'react';
import type { BibleSlideMeta, LiveBibleLowerThird } from '../../types';
import { bibleLowerThirdBackgroundStyle } from '../../lib/bible/settings';
import { cx } from '../../lib/cx';
import { canvasHeightPx, canvasWidthPct } from '../../lib/lowerThird';
import { FeatureBackground } from './FeatureBackground';

function splitReference(meta: BibleSlideMeta): {
  bookPart: string;
  referencePart: string;
} {
  const reference = meta.reference || '';
  const bookPrefix = `${meta.bookName} `;
  if (meta.bookName && reference.startsWith(bookPrefix)) {
    return {
      bookPart: meta.bookName,
      referencePart: reference.slice(bookPrefix.length),
    };
  }
  if (meta.bookName && reference === meta.bookName) {
    return { bookPart: meta.bookName, referencePart: '' };
  }
  return { bookPart: '', referencePart: reference };
}

/**
 * Scripture lower third. Prioritises scripture readability: the panel grows
 * with wrapped text (no fixed height, no automatic font shrinking), the
 * scripture and reference are typeset independently, and width, anchoring,
 * alignment, corner radius and background are all configurable.
 */
export function BibleLowerThird({
  bible,
  mediaTypes = {},
}: {
  bible: LiveBibleLowerThird;
  mediaTypes?: Record<string, string>;
}) {
  const { slide, settings, pageIndex, pageTotal } = bible;
  const meta = slide.bible;
  if (!slide.body && !slide.reference) return null;
  const style = slide.featureStyle;
  const showBookName = style?.bibleShowBookName ?? true;
  const showReference = style?.bibleShowReference ?? true;
  const showTranslation = style?.bibleShowTranslation ?? true;
  const { bookPart, referencePart } = meta
    ? splitReference(meta)
    : { bookPart: '', referencePart: slide.reference ?? '' };
  const referenceText = [showBookName ? bookPart : '', showReference ? referencePart : '']
    .filter(Boolean)
    .join(' ');
  const dual = meta?.dual;
  const animation = settings.animation;
  const animationAttr = animation.type === 'none' ? 'none' : animation.type;
  const isTop = settings.anchor === 'top';
  const backgroundStyle = bibleLowerThirdBackgroundStyle(settings);
  const showReferenceRow = Boolean(referenceText || (showTranslation && slide.footer));
  const referenceBlock = showReferenceRow ? (
    <div className="bible-lt-reference-row">
      {referenceText && <span className="bible-lt-reference">{referenceText}</span>}
      {showTranslation && slide.footer && (
        <span className="bible-lt-translation">{slide.footer}</span>
      )}
    </div>
  ) : null;
  const referenceAbove = settings.referencePosition === 'top';

  const vars = {
    '--blt-width': canvasWidthPct(settings.width),
    '--blt-radius': canvasHeightPx(settings.radius),
    '--blt-padding': canvasHeightPx(settings.padding),
    '--blt-font': settings.fontFamily,
    '--blt-ref-font': settings.referenceFontFamily,
    '--blt-scripture-size': canvasHeightPx(settings.scriptureFontSize),
    '--blt-reference-size': canvasHeightPx(settings.referenceFontSize),
    '--blt-line-height': String(settings.lineHeight),
    '--blt-color': settings.textColor,
    '--blt-ref-color': settings.referenceTextColor,
    '--blt-align': settings.align,
    '--anim-duration': `${animation.durationMs}ms`,
    '--anim-easing': animation.easing,
  } as CSSProperties;

  return (
    <div
      className={cx(
        'lower-third',
        'bible-lower-third',
        `bible-lt-anchor-${settings.anchor}`,
        `bible-lt-align-${settings.align}`,
      )}
      style={{
        top: isTop ? `${settings.edgeOffset}%` : undefined,
        bottom: isTop ? undefined : `${settings.edgeOffset}%`,
      }}
      role="presentation"
      aria-label={`Scripture: ${slide.reference ?? ''}`}
    >
      <div
        className="bible-lt-panel"
        style={vars}
        data-animation={animationAttr}
        data-page={pageTotal > 1 ? `${pageIndex + 1}/${pageTotal}` : undefined}
      >
        <FeatureBackground style={backgroundStyle} mediaTypes={mediaTypes} kind="note-panel" />
        <div className="bible-lt-content">
          {referenceAbove && referenceBlock}
          {slide.body && <div className="bible-lt-scripture">{slide.body}</div>}
          {!referenceAbove && referenceBlock}
          {dual && (
            <div className="bible-lt-dual">
              <div className="bible-lt-dual-head">
                <span className="bible-lt-dual-label">{dual.translationLabel}</span>
              </div>
              {dual.verses.length > 0 ? (
                <div className="bible-lt-dual-text">
                  {dual.verses.map((verse) => (
                    <span key={`${verse.chapter}:${verse.verse}`}>{verse.text}</span>
                  ))}
                </div>
              ) : (
                <div className="bible-lt-dual-missing">{dual.notice}</div>
              )}
              {dual.verses.length > 0 && dual.missing.length > 0 && dual.notice && (
                <div className="bible-lt-dual-missing bible-lt-dual-partial">{dual.notice}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
