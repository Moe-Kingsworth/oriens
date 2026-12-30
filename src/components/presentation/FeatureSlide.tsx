import { Fragment, type CSSProperties, type ReactNode } from 'react';
import type {
  AnnouncementItem,
  FeatureKey,
  FeatureStyleSettings,
  NoteSectionStyle,
  Slide,
} from '../../types';
import { defaultNoteSectionStyles } from '../../lib/features';
import { hexToRgba } from '../../lib/color';
import { cx } from '../../lib/cx';
import { FeatureBackground } from './FeatureBackground';
import { MediaVisual } from './MediaVisual';

const BASE_FONT_BY_FEATURE: Record<FeatureKey, number> = {
  bible: 62,
  prayers: 58,
  announcements: 62,
  hymns: 62,
  notes: 46,
  testimony: 60,
  choir: 64,
};

export interface FeatureSlideProps {
  slide: Slide;
  feature: FeatureKey;
  style: FeatureStyleSettings;
  mediaTypes: Record<string, string>;
  disableAnimation?: boolean;
}

function parseEmphasis(text: string): ReactNode[] {
  const parts = text.split(/(<em>[\s\S]*?<\/em>|\*[^*]+\*)/gi);
  return parts.filter(Boolean).map((part, index) => {
    const matched = part.match(/^<em>([\s\S]*?)<\/em>$/i) ?? part.match(/^\*([^*]+)\*$/);
    if (matched) {
      return (
        <em key={index} className="ref-em">
          {stripTags(matched[1])}
        </em>
      );
    }
    return <Fragment key={index}>{stripTags(part)}</Fragment>;
  });
}

function stripTags(text: string): string {
  return text.replace(/<\/?[a-z][^>]*>/gi, '');
}

function hexLuminance(hex: string): number | null {
  const match = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  let h = match[1];
  if (h.length === 3)
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isLightBackground(slide: Slide, style: FeatureStyleSettings): boolean {
  if (style.backgroundType === 'broadcast') {
    return slide.bgVariant === 1 || slide.bgVariant === 5;
  }
  if (style.backgroundType === 'solid') {
    const lum = hexLuminance(style.backgroundColor);
    return lum !== null && lum > 0.62;
  }
  if (style.backgroundType === 'gradient') {
    const a = hexLuminance(style.gradientFrom);
    const b = hexLuminance(style.gradientTo);
    return a !== null && b !== null && (a + b) / 2 > 0.62;
  }
  return false;
}

function broadcastVariantFor(slide: Slide, feature: FeatureKey): number {
  if (feature === 'announcements') return slide.bgVariant ?? 2;
  if (feature === 'hymns') return 2;
  if (feature === 'prayers') return 3;
  if (feature === 'bible') return 4;
  if (feature === 'notes') return 2;
  if (feature === 'testimony') return 3;
  if (feature === 'choir') return 4;
  return 2;
}

function ReferenceBadge({
  text,
  style,
  className,
}: {
  text: string;
  style: FeatureStyleSettings;
  className?: string;
}) {
  const variant = style.referenceHighlightEnabled ? style.referenceHighlightStyle : 'none';
  return (
    <span
      className={cx('feature-reference', `ref-hl-${variant}`, className)}
      style={{
        color: style.referenceTextColor,
        fontSize: `${style.referenceFontSize}px`,
        fontWeight: 700,
      }}
    >
      {text}
    </span>
  );
}

function AnnouncementBody({ slide, style }: { slide: Slide; style: FeatureStyleSettings }) {
  const centered = slide.slideType === 'title' || slide.slideType === 'close';
  const items: AnnouncementItem[] = slide.items ?? [];
  return (
    <div className={cx('ref-sd', centered && style.textAlign === 'left' && 'ref-sd-center')}>
      {slide.kicker && <span className="ref-lb">{slide.kicker}</span>}
      {slide.title && <h2 className="ref-h2">{parseEmphasis(slide.title)}</h2>}
      {slide.body && <p className="ref-p">{slide.body}</p>}
      {items.length > 0 && (
        <div className="ref-its2">
          {items.map((item, index) => (
            <div className="ref-it2" key={index}>
              <b>{item.label}</b>
              <span>{item.description}</span>
            </div>
          ))}
        </div>
      )}
      {slide.subtitle && <p className="ref-p ref-sb2">{slide.subtitle}</p>}
    </div>
  );
}

function HymnBody({ slide, style }: { slide: Slide; style: FeatureStyleSettings }) {
  const frame =
    slide.hymn?.frame ??
    (slide.layout === 'title'
      ? 'title'
      : slide.footer?.toLowerCase().startsWith('refrain')
        ? 'refrain'
        : 'verse');
  if (frame === 'title') {
    const creditLines = (slide.body ?? '').split('\n').filter(Boolean);
    return (
      <div className="ref-hf">
        <span className="ref-lb">{slide.kicker || 'Hymn'}</span>
        <h2 className="ref-hf-title">{slide.title}</h2>
        {creditLines.length > 0 && (
          <div className="ref-hf-credits">
            {creditLines.map((line, index) => (
              <span key={index}>{line}</span>
            ))}
          </div>
        )}
      </div>
    );
  }
  const isRefrain = frame === 'refrain';
  const showRefrainNote =
    !isRefrain &&
    Boolean(slide.hymn?.hasRefrain) &&
    (slide.hymn?.verseNumber ?? 1) > 1 &&
    style.textAlign !== 'right';
  return (
    <>
      <div className="ref-hymn-frame">
        <span className={cx('ref-tag', isRefrain && 'ref-tag-rt')}>
          {slide.footer || (isRefrain ? 'Refrain' : 'Verse')}
        </span>
        <div className={cx('ref-ly', isRefrain && 'ref-ly-rf')}>{slide.body}</div>
      </div>
      {showRefrainNote && <div className="ref-ft2">↻ Then sing the refrain</div>}
    </>
  );
}

function PrayerBody({ slide, style }: { slide: Slide; style: FeatureStyleSettings }) {
  const referenceBlock =
    slide.reference || slide.scripture ? (
      <div className="ref-sv">
        {slide.reference && <ReferenceBadge text={slide.reference} style={style} />}
        {slide.scripture && <blockquote className="ref-q">{slide.scripture}</blockquote>}
      </div>
    ) : null;
  const referenceAbove = style.referencePosition === 'top';
  return (
    <div className="ref-prayer">
      {slide.title && <div className="ref-prayer-title">{slide.title}</div>}
      {referenceAbove && referenceBlock}
      {slide.body && <p className="ref-prayer-text">{slide.body}</p>}
      {!referenceAbove && referenceBlock}
    </div>
  );
}

function BibleBody({ slide, style }: { slide: Slide; style: FeatureStyleSettings }) {
  const meta = slide.bible;
  const showBookName = style.bibleShowBookName ?? true;
  const showReference = style.bibleShowReference ?? true;
  const showTranslation = style.bibleShowTranslation ?? true;
  let referenceText = '';
  if (meta) {
    const bookPrefix = `${meta.bookName} `;
    let remainder = slide.reference ?? '';
    if (meta.bookName && remainder.startsWith(bookPrefix)) {
      remainder = remainder.slice(bookPrefix.length);
    }
    const parts: string[] = [];
    if (showBookName && meta.bookName) parts.push(meta.bookName);
    if (showReference) parts.push(remainder);
    referenceText = parts.filter(Boolean).join(' ');
  } else if (showReference) {
    referenceText = slide.reference ?? '';
  }
  const footerParts = (slide.footer ?? '').split(' • ').filter(Boolean);
  const footerText =
    footerParts.length > 0
      ? (showTranslation ? footerParts : footerParts.slice(1)).join(' • ')
      : '';
  const reference = referenceText ? (
    <ReferenceBadge text={referenceText} style={style} className="ref-bible-reference" />
  ) : null;
  const above = style.referencePosition === 'top';
  const dual = meta?.dual;
  return (
    <div className="ref-bible">
      {slide.kicker && <span className="ref-lb">{slide.kicker}</span>}
      {above && reference}
      {slide.body && (
        <div className={cx('ref-bible-body', `ref-align-${style.textAlign}`)}>{slide.body}</div>
      )}
      {!above && reference}
      {dual && (
        <div className="ref-bible-dual">
          <div className="ref-bible-dual-head">
            <span className="ref-bible-dual-label">{dual.translationLabel}</span>
          </div>
          {dual.verses.length > 0 ? (
            <div className="ref-bible-dual-text">
              {dual.verses.map((verse) => (
                <span key={`${verse.chapter}:${verse.verse}`}>{verse.text}</span>
              ))}
            </div>
          ) : (
            <div className="ref-bible-dual-missing">{dual.notice}</div>
          )}
          {dual.verses.length > 0 && dual.missing.length > 0 && dual.notice && (
            <div className="ref-bible-dual-missing ref-bible-dual-partial">{dual.notice}</div>
          )}
        </div>
      )}
      {footerText && <div className="ref-bible-footer">{footerText}</div>}
    </div>
  );
}

function noteSectionCss(style: NoteSectionStyle, multiplier = 1): CSSProperties {
  return {
    fontFamily: style.fontFamily,
    fontSize: `${style.fontSize * multiplier}px`,
    fontWeight: style.fontWeight,
    lineHeight: style.lineHeight,
    letterSpacing: `${style.letterSpacing}em`,
    textAlign: style.textAlign,
    color: style.textColor,
    textTransform: style.textTransform,
  };
}

export function NotesBody({ slide, style }: { slide: Slide; style: FeatureStyleSettings }) {
  const sections = style.noteSections ?? defaultNoteSectionStyles();
  const references = slide.references ?? [];
  return (
    <div className="ref-note">
      {slide.kicker && <span className="ref-lb">{slide.kicker}</span>}
      {slide.title && (
        <h2 className="ref-h2 ref-note-heading" style={noteSectionCss(sections.heading)}>
          {parseEmphasis(slide.title)}
        </h2>
      )}
      {slide.body && (
        <p className="ref-p ref-note-text" style={noteSectionCss(sections.notes)}>
          {slide.body}
        </p>
      )}
      {references.length > 0 && (
        <div className="ref-note-references" style={noteSectionCss(sections.references)}>
          {references.map((reference, index) => (
            <span key={index} className="ref-note-reference" style={{ fontWeight: 700 }}>
              {reference}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function TestimonyBody({ slide, style }: { slide: Slide; style: FeatureStyleSettings }) {
  const hasMedia = Boolean(slide.mediaId);
  const layout = hasMedia && slide.layout === 'media' ? 'media' : 'text';
  if (layout === 'media') {
    return (
      <div className="ref-testimony ref-testimony-media">
        {slide.kicker && <span className="ref-lb">{slide.kicker}</span>}
        {slide.title && <h2 className="ref-h2">{parseEmphasis(slide.title)}</h2>}
      </div>
    );
  }
  return (
    <div className="ref-testimony">
      {slide.kicker && <span className="ref-lb">{slide.kicker}</span>}
      {slide.title && <h2 className="ref-h2 ref-testimony-title">{parseEmphasis(slide.title)}</h2>}
      {slide.body && <p className="ref-p ref-testimony-text">{slide.body}</p>}
      {slide.reference && (
        <ReferenceBadge text={slide.reference} style={style} className="ref-testimony-reference" />
      )}
      {slide.footer && <div className="ref-bible-footer">{slide.footer}</div>}
    </div>
  );
}

function ChoirBody({ slide }: { slide: Slide }) {
  return (
    <div className="ref-choir">
      {slide.title && <h2 className="ref-choir-title">{parseEmphasis(slide.title)}</h2>}
      {slide.body && <p className="ref-choir-line">{slide.body}</p>}
    </div>
  );
}

/**
 * Urgent announcement broadcast lower third: urgent/breaking indicator,
 * headline, main announcement text and optional image holder. Without an
 * image the layout remains complete and balanced.
 */
function UrgentAnnouncementBody({
  slide,
  style,
  mediaTypes,
}: {
  slide: Slide;
  style: FeatureStyleSettings;
  mediaTypes: Record<string, string>;
}) {
  const showIndicator = style.urgentIndicatorEnabled !== false;
  const imageMime = slide.mediaId ? (mediaTypes[slide.mediaId] ?? '') : '';
  const hasImage = Boolean(slide.mediaId);
  const indicatorText =
    slide.kicker && /^(urgent|breaking)$/i.test(slide.kicker.trim())
      ? slide.kicker.trim()
      : 'URGENT';
  const heightStyle = (style.urgentBarHeight ?? 0) > 0 ? `${style.urgentBarHeight}%` : undefined;
  return (
    <div className="urgent-lt">
      <div className="urgent-lt-panel" style={{ minHeight: heightStyle }}>
        <FeatureBackground style={style} mediaTypes={mediaTypes} kind="band" />
        <div className="urgent-lt-content">
          {showIndicator && (
            <span className="urgent-lt-indicator">
              <span className="urgent-lt-dot" aria-hidden="true" />
              {indicatorText}
            </span>
          )}
          <div className="urgent-lt-body">
            <div className="urgent-lt-text">
              {slide.title && <h2 className="urgent-lt-headline">{parseEmphasis(slide.title)}</h2>}
              {slide.body && <p className="urgent-lt-message">{slide.body}</p>}
            </div>
            {hasImage && (
              <div className="urgent-lt-image" aria-hidden="true">
                <MediaVisual mediaId={slide.mediaId} mime={imageMime} allowVideo={false} alt="" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Reference-accurate feature slide renderer with full per-feature
 * customization. Uses the same output for Preview, Live and OBS.
 */
export function FeatureSlide({
  slide,
  feature,
  style,
  mediaTypes,
  disableAnimation = false,
}: FeatureSlideProps) {
  const light = isLightBackground(slide, style);
  const broadcast = style.backgroundType === 'broadcast';
  const bgVariant = broadcastVariantFor(slide, feature);
  const broadcastClass = broadcast ? ` slide-bg-b${bgVariant}` : '';

  let textColor = style.textColor;
  if (light && (style.textColor === '#ffffff' || style.textColor === '#fff')) {
    textColor = '#2a0c0a';
  }

  const alignment =
    feature === 'announcements' &&
    (slide.slideType === 'title' || slide.slideType === 'close') &&
    style.textAlign === 'left'
      ? 'center'
      : style.textAlign;
  const horizontal = style.contentHorizontal;
  const vertical = feature === 'announcements' && slide.urgent ? 'bottom' : style.contentVertical;
  const baseFont = BASE_FONT_BY_FEATURE[feature] ?? 62;
  const scale = style.fontSize / baseFont;
  const showPartIndicator =
    Boolean(slide.part) &&
    (feature === 'prayers' || feature === 'announcements' || feature === 'hymns');
  const showNumber = style.slideNumberEnabled && Boolean(slide.slideNumber) && !showPartIndicator;
  const animation = slide.animation ?? style.animation;
  const animationAttr = disableAnimation || animation.type === 'none' ? 'none' : animation.type;

  const outline = hexToRgba(style.slideNumberOutlineColor, style.slideNumberOutlineOpacity);
  const lightOutline = hexToRgba(
    style.slideNumberLightOutlineColor,
    style.slideNumberLightOutlineOpacity,
  );

  const isUrgentAnnouncement = feature === 'announcements' && slide.urgent === true;
  const isChoir = feature === 'choir';
  const vars = {
    '--urgent-bar-width': `${style.urgentBarWidth ?? 86}%`,
    '--urgent-bar-bottom': `${style.urgentBarBottom ?? 5}%`,
    '--urgent-bar-position': style.urgentBarPosition ?? 'bottom',
    '--feature-body-font': style.fontFamily,
    '--feature-heading-font': style.headingFontFamily,
    '--feature-text-color': textColor,
    '--feature-weight': String(style.fontWeight),
    '--feature-line-height': String(style.lineHeight),
    '--feature-letter-spacing': `${style.letterSpacing}em`,
    '--feature-align': alignment,
    '--feature-transform': style.textTransform,
    '--fg-scale': String(scale),
    '--anim-duration': `${animation.durationMs}ms`,
    '--anim-easing': animation.easing,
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

  const rootClassName = cx(
    'slide',
    'feature-slide',
    (isChoir || isUrgentAnnouncement) && 'feature-transparent-host',
    `feature-${feature}`,
    `slide-layout-${slide.layout}`,
    broadcastClass,
    light && 'slide-light',
    showNumber && 'show-slide-number',
    isUrgentAnnouncement && 'feature-urgent-announcement',
    isChoir && 'feature-choir-liner',
    alignment === 'center' && 'slide-align-center',
    alignment === 'right' && 'slide-align-right',
  );

  const contentStyle: CSSProperties = {
    justifyContent:
      vertical === 'top' ? 'flex-start' : vertical === 'bottom' ? 'flex-end' : 'center',
    alignItems:
      horizontal === 'left' ? 'flex-start' : horizontal === 'center' ? 'center' : 'flex-end',
    textAlign: alignment,
    transform:
      style.contentOffsetX || style.contentOffsetY
        ? `translate(${style.contentOffsetX}%, ${style.contentOffsetY}%)`
        : undefined,
  };

  const innerStyle: CSSProperties = {
    width: `${style.contentWidth}%`,
    padding: style.contentPadding ? `${style.contentPadding}px` : undefined,
    marginLeft: horizontal === 'left' ? 0 : 'auto',
    marginRight: horizontal === 'right' ? 0 : 'auto',
  };

  return (
    <div
      className={rootClassName}
      style={{ ...vars, color: textColor }}
      data-n={slide.slideNumber}
      data-animation={animationAttr}
      data-feature={feature}
      data-urgent-position={
        isUrgentAnnouncement ? (style.urgentBarPosition ?? 'bottom') : undefined
      }
    >
      {!isChoir && !isUrgentAnnouncement && (
        <FeatureBackground style={style} mediaTypes={mediaTypes} kind="slide" />
      )}

      {slide.mediaId && feature === 'announcements' && !slide.urgent && (
        <div className="ref-sd-image" aria-hidden="true">
          <MediaVisual
            mediaId={slide.mediaId}
            mime={mediaTypes[slide.mediaId] ?? ''}
            allowVideo={false}
            alt=""
          />
        </div>
      )}

      {slide.mediaId && feature === 'testimony' && (
        <div
          className={
            slide.layout === 'media'
              ? 'ref-testimony-image ref-testimony-image-full'
              : 'ref-testimony-image'
          }
          aria-hidden="true"
        >
          <MediaVisual
            mediaId={slide.mediaId}
            mime={mediaTypes[slide.mediaId] ?? ''}
            allowVideo={false}
            alt=""
          />
        </div>
      )}

      {showPartIndicator && slide.part && (
        <span
          className="part-indicator"
          aria-label={`Part ${slide.part.index} of ${slide.part.total}`}
        >
          {slide.part.index}/{slide.part.total}
        </span>
      )}

      <div className="feature-content" style={contentStyle}>
        <div className="feature-inner" style={innerStyle}>
          {feature === 'announcements' &&
            (slide.urgent ? (
              <UrgentAnnouncementBody slide={slide} style={style} mediaTypes={mediaTypes} />
            ) : (
              <AnnouncementBody slide={slide} style={style} />
            ))}
          {feature === 'hymns' && <HymnBody slide={slide} style={style} />}
          {feature === 'prayers' && <PrayerBody slide={slide} style={style} />}
          {feature === 'bible' && <BibleBody slide={slide} style={style} />}
          {feature === 'notes' && <NotesBody slide={slide} style={style} />}
          {feature === 'testimony' && <TestimonyBody slide={slide} style={style} />}
          {feature === 'choir' && (
            <div className="choir-liner">
              <FeatureBackground style={style} mediaTypes={mediaTypes} kind="band" />
              <div className="choir-liner-content">
                <ChoirBody slide={slide} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
