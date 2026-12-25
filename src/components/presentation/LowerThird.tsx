import type { CSSProperties } from 'react';
import type { FeatureStyleSettings, LiveLowerThird, LowerThirdAppearance } from '../../types';
import { hexToRgba } from '../../lib/color';
import { cx } from '../../lib/cx';
import { makeFeatureStyle } from '../../lib/features';
import { canvasHeightPct, canvasHeightPx, canvasWidthPct } from '../../lib/lowerThird';
import { FeatureBackground } from './FeatureBackground';
import { BibleLowerThird } from './BibleLowerThird';
import { MediaVisual } from './MediaVisual';
import { FeatureSlide } from './FeatureSlide';
import { defaultNoteSectionStyles } from '../../lib/features';

/** Initials shown in the round photo frame when no photograph is available. */
function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '—'
  );
}

interface LowerThirdProps {
  lowerThird: LiveLowerThird;
  mediaTypes?: Record<string, string>;
}

/**
 * Speaker lower-third overlay. Every element (photo, name, title, description)
 * can be shown or hidden independently through the configured options, and the
 * complete composition is sized from the Pastor Name, Title & Image settings.
 */
function NoteLowerThird({
  lowerThird,
  mediaTypes,
}: {
  lowerThird: LiveLowerThird;
  mediaTypes: Record<string, string>;
}) {
  const style: FeatureStyleSettings = lowerThird.noteStyle ?? makeFeatureStyle('notes');
  const heading = (lowerThird.noteHeading ?? '').trim();
  const text = (lowerThird.noteText ?? '').trim();
  if (!heading && !text) return null;
  const showNumber = style.slideNumberEnabled && Boolean(lowerThird.noteSlideNumber);
  const animation = lowerThird.noteAnimation ?? style.animation;
  const animationAttr = animation.type === 'none' ? 'none' : animation.type;
  const outline = hexToRgba(style.slideNumberOutlineColor, style.slideNumberOutlineOpacity);
  const lightOutline = hexToRgba(
    style.slideNumberLightOutlineColor,
    style.slideNumberLightOutlineOpacity,
  );
  const layout = style.lowerThirdLayout ?? 'bar';
  const horizontal = style.lowerThirdHorizontal ?? 'left';
  const sections = style.noteSections ?? defaultNoteSectionStyles();
  const references = lowerThird.noteReferences ?? [];

  const vars = {
    '--feature-body-font': style.fontFamily,
    '--feature-heading-font': style.headingFontFamily,
    '--feature-text-color': style.textColor,
    '--feature-weight': String(style.fontWeight),
    '--feature-line-height': String(style.lineHeight),
    '--feature-letter-spacing': `${style.letterSpacing}em`,
    '--feature-align': style.textAlign,
    '--feature-transform': style.textTransform,
    '--anim-duration': `${animation.durationMs}ms`,
    '--anim-easing': animation.easing,
    '--note-padding': `${style.lowerThirdPadding}px`,
    '--note-radius': `${style.lowerThirdRadius}px`,
    '--num-fill':
      style.slideNumberTextColor && style.slideNumberTextColor !== 'transparent'
        ? style.slideNumberTextColor
        : 'transparent',
    '--num-outline': outline,
    '--num-light-outline': lightOutline,
    '--num-outline-width': `${style.slideNumberOutlineWidth}px`,
    '--num-size': `${style.slideNumberSize}cqw`,
    '--num-right': `${style.slideNumberRight}%`,
    '--num-bottom': `${style.slideNumberBottom}%`,
  } as CSSProperties;

  return (
    <div
      className={cx(
        'lower-third',
        'note-lower-third',
        `note-lt-${layout}`,
        `note-lt-pos-${horizontal}`,
      )}
      style={{ bottom: `${style.lowerThirdBottom}%` }}
      role="presentation"
      aria-label="Notes lower third"
    >
      <div
        className={cx(
          'note-lt-panel',
          showNumber && 'show-slide-number',
          style.textAlign === 'center' && 'note-lt-center',
        )}
        style={{ ...vars, width: `${style.lowerThirdWidth}%`, fontSize: `${style.fontSize}px` }}
        data-n={lowerThird.noteSlideNumber}
        data-animation={animationAttr}
      >
        <FeatureBackground style={style} mediaTypes={mediaTypes} kind="note-panel" />
        <div className="note-lt-content">
          {heading && (
            <div
              className="note-lt-heading"
              style={{
                fontFamily: sections.heading.fontFamily,
                fontSize: `${sections.heading.fontSize}px`,
                fontWeight: sections.heading.fontWeight,
                lineHeight: sections.heading.lineHeight,
                letterSpacing: `${sections.heading.letterSpacing}em`,
                textAlign: sections.heading.textAlign,
                color: sections.heading.textColor,
                textTransform: sections.heading.textTransform,
              }}
            >
              {heading}
            </div>
          )}
          {text && (
            <div
              className="note-lt-text"
              style={{
                fontFamily: sections.notes.fontFamily,
                fontSize: `${sections.notes.fontSize}px`,
                fontWeight: sections.notes.fontWeight,
                lineHeight: sections.notes.lineHeight,
                letterSpacing: `${sections.notes.letterSpacing}em`,
                textAlign: sections.notes.textAlign,
                color: sections.notes.textColor,
                textTransform: sections.notes.textTransform,
              }}
            >
              {text}
            </div>
          )}
          {references.length > 0 && (
            <div
              className="note-lt-references"
              style={{
                fontFamily: sections.references.fontFamily,
                fontSize: `${sections.references.fontSize}px`,
                fontWeight: 700,
                lineHeight: sections.references.lineHeight,
                letterSpacing: `${sections.references.letterSpacing}em`,
                textAlign: sections.references.textAlign,
                color: sections.references.textColor,
                textTransform: sections.references.textTransform,
              }}
            >
              {references.join(' · ')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function imageShapeRadius(appearance: LowerThirdAppearance): string {
  if (appearance.imageShape === 'circle') return '50%';
  if (appearance.imageShape === 'square') return '0';
  return canvasHeightPx(appearance.imageRadius);
}

export function LowerThird({ lowerThird, mediaTypes = {} }: LowerThirdProps) {
  const { visible, options, appearance } = lowerThird;
  if (!visible) return null;
  if (lowerThird.kind === 'note') {
    return (
      <NoteLowerThird
        key={`${lowerThird.noteIndex ?? 0}-${lowerThird.noteSlideNumber ?? ''}-${lowerThird.noteHeading ?? ''}-${lowerThird.noteText ?? ''}`}
        lowerThird={lowerThird}
        mediaTypes={mediaTypes}
      />
    );
  }
  if (lowerThird.kind === 'bible' && lowerThird.bible) {
    return <BibleLowerThird bible={lowerThird.bible} mediaTypes={mediaTypes} />;
  }
  if (lowerThird.kind === 'feature' && lowerThird.featureSlide) {
    const { slide, feature } = lowerThird.featureSlide;
    const style = slide.featureStyle;
    if (!style) return null;
    return (
      <div className="lower-third feature-lower-third" role="presentation">
        <div className="feature-lt-panel">
          <FeatureSlide
            slide={slide}
            feature={feature}
            style={style}
            mediaTypes={mediaTypes}
            disableAnimation={false}
          />
        </div>
      </div>
    );
  }
  const hasPhoto = options.showPhoto && Boolean(lowerThird.photoMediaId);
  const showPhoto = options.showPhoto && Boolean(lowerThird.name.trim() || lowerThird.photoMediaId);
  const showName = options.showName && Boolean(lowerThird.name.trim());
  const showTitle = options.showTitle && Boolean(lowerThird.title.trim());
  const showDescription = options.showDescription && Boolean(lowerThird.description.trim());
  if (!showPhoto && !showName && !showTitle && !showDescription) return null;

  const cardWidthPct =
    appearance.cardWidth > 0 ? Math.min(appearance.cardWidth, appearance.cardMaxWidth) : undefined;
  const cardHeightPct =
    appearance.cardHeight > 0
      ? Math.min(appearance.cardHeight, appearance.cardMaxHeight)
      : undefined;
  const bodyAlign =
    appearance.textAlign === 'center'
      ? 'center'
      : appearance.textAlign === 'right'
        ? 'flex-end'
        : 'flex-start';
  const originX =
    appearance.position === 'left' ? 'left' : appearance.position === 'right' ? 'right' : 'center';
  const originY =
    appearance.verticalPosition === 'top'
      ? 'top'
      : appearance.verticalPosition === 'middle'
        ? 'center'
        : 'bottom';

  const style = {
    '--lt-bg': hexToRgba(appearance.backgroundColor, 0.92),
    '--lt-color': appearance.textColor,
    '--lt-title-color': appearance.titleColor,
    '--lt-accent': appearance.accentColor,
    '--lt-radius': canvasHeightPx(appearance.radius),
    '--lt-padding-x': canvasHeightPx(appearance.paddingX),
    '--lt-padding-y': canvasHeightPx(appearance.paddingY),
    '--lt-gap': canvasHeightPx(appearance.contentGap),
    '--lt-name-size': canvasHeightPx(appearance.fontSize),
    '--lt-name-weight': String(appearance.nameFontWeight),
    '--lt-title-size': canvasHeightPx(appearance.titleFontSize),
    '--lt-title-weight': String(appearance.titleFontWeight),
    '--lt-line-height': String(appearance.lineHeight),
    '--lt-text-align': appearance.textAlign,
    '--lt-body-align': bodyAlign,
    '--lt-image-w': canvasHeightPx(appearance.imageWidth),
    '--lt-image-h': canvasHeightPx(appearance.imageHeight),
    '--lt-image-fit': appearance.imageFit,
    '--lt-image-pos': `${appearance.imagePositionX}% ${appearance.imagePositionY}%`,
    '--lt-image-radius': imageShapeRadius(appearance),
    width: cardWidthPct !== undefined ? canvasWidthPct(cardWidthPct) : undefined,
    height: cardHeightPct !== undefined ? canvasHeightPct(cardHeightPct) : undefined,
    maxWidth: canvasWidthPct(appearance.cardMaxWidth),
    maxHeight: canvasHeightPct(appearance.cardMaxHeight),
  } as CSSProperties;

  const wrapperStyle: CSSProperties = {
    transform: `translate(${canvasWidthPct(appearance.offsetX)}, ${canvasHeightPct(appearance.offsetY)}) scale(${appearance.cardScale})`,
    transformOrigin: `${originX} ${originY}`,
  };

  const photoMime = lowerThird.photoMediaId ? (mediaTypes[lowerThird.photoMediaId] ?? '') : '';
  const hasText = showName || showTitle || showDescription;

  return (
    <div
      className={cx(
        'lower-third',
        `lt-${options.layout}`,
        `lt-pos-${appearance.position}`,
        `lt-v-${appearance.verticalPosition}`,
      )}
      role="presentation"
      aria-label={`Speaker: ${lowerThird.name}`}
    >
      <div className="lt-scale-wrap" style={wrapperStyle}>
        <div
          className="lt-panel"
          style={style}
          data-card-width={cardWidthPct ?? 'auto'}
          data-card-height={cardHeightPct ?? 'auto'}
          data-card-scale={appearance.cardScale}
        >
          {showPhoto && (
            <div className="lt-photo" data-shape={appearance.imageShape}>
              {hasPhoto ? (
                <MediaVisual
                  mediaId={lowerThird.photoMediaId}
                  mime={photoMime}
                  alt={lowerThird.name}
                  allowVideo={false}
                />
              ) : (
                <span aria-hidden="true">{initials(lowerThird.name)}</span>
              )}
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
    </div>
  );
}
